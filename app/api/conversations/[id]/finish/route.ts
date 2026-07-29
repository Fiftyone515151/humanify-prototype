import { assertConversationAccess, requireUser } from "../../../../../lib/auth";
import { deepseekReflect } from "../../../../../lib/deepseek";
import { id as makeId, nowIso, runtimeEnv } from "../../../../../lib/runtime";

export async function POST(_: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const conversation = await assertConversationAccess(id, user);
    if (conversation.status !== "active" && conversation.status !== "review_pending") {
      return Response.json({ error: "Only an active task can be finished." }, { status: 409 });
    }
    const { DB, FILES } = runtimeEnv();
    await DB.prepare("UPDATE conversations SET status = 'finishing', updated_at = ? WHERE id = ?").bind(nowIso(), id).run();

    const [messageRows, sourceRows, memoryRows] = await Promise.all([
      DB.prepare("SELECT id, role, content, created_at FROM messages WHERE conversation_id = ? ORDER BY created_at").bind(id).all(),
      DB.prepare("SELECT id, filename, extraction_key FROM sources WHERE conversation_id = ? AND status = 'ready'").bind(id).all(),
      DB.prepare(
        `SELECT id, scope, category, statement FROM memories
         WHERE organization_id = ? AND status = 'confirmed'
           AND (scope = 'company' OR client_id = ? OR project_id = ?)
         ORDER BY updated_at DESC LIMIT 100`,
      ).bind(user.organizationId, conversation.client_id || "", conversation.project_id || "").all(),
    ]);

    const sourceContext: string[] = [];
    for (const source of sourceRows.results as any[]) {
      const object = await FILES.get(source.extraction_key);
      if (object) {
        const extracted = await object.json<{ text: string; evidence: unknown }>();
        sourceContext.push(`Source ${source.id} (${source.filename}):\n${extracted.text.slice(0, 80_000)}`);
      }
    }
    const transcript = (messageRows.results as any[]).map((message) => `[${message.role} ${message.id}]\n${message.content}`).join("\n\n");
    const existingMemories = (memoryRows.results as any[]).map((memory) => `${memory.id}: [${memory.scope}/${memory.category}] ${memory.statement}`).join("\n");

    try {
      const reflection = await deepseekReflect({
        user,
        conversation,
        transcript,
        sourceContext: sourceContext.join("\n\n"),
        existingMemories,
      });
      const draftId = makeId("review");
      const timestamp = nowIso();
      await DB.batch([
        DB.prepare("DELETE FROM review_drafts WHERE conversation_id = ? AND status = 'pending'").bind(id),
        DB.prepare(
          `INSERT INTO review_drafts
           (id, conversation_id, skill_json, skill_recommended, skill_reason, memories_json, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
        ).bind(
          draftId,
          id,
          reflection.skill ? JSON.stringify(reflection.skill) : null,
          reflection.skillRecommended ? 1 : 0,
          reflection.skillReason,
          JSON.stringify(reflection.memories),
          timestamp,
          timestamp,
        ),
        DB.prepare("UPDATE conversations SET status = 'review_pending', updated_at = ? WHERE id = ?").bind(timestamp, id),
      ]);
      return Response.json({ id: draftId, ...reflection });
    } catch (error) {
      await DB.prepare("UPDATE conversations SET status = 'active', updated_at = ? WHERE id = ?").bind(nowIso(), id).run();
      throw error;
    }
  } catch (error) {
    return error instanceof Response ? error : Response.json({ error: (error as Error).message }, { status: 500 });
  }
}

