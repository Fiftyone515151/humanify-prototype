import { assertConversationWriteAccess, requireUser } from "../../../../../lib/auth";
import { deepseekReflect } from "../../../../../lib/deepseek";
import { id as makeId, nowIso, runtimeEnv } from "../../../../../lib/runtime";
import { protectMutation } from "../../../../../lib/security";
import { filterEvidenceBackedMemories } from "../../../../../lib/reflection-security";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    await protectMutation(request, user, "conversations.finish", 5);
    const { id } = await context.params;
    const conversation = await assertConversationWriteAccess(id, user);
    const { DB, FILES } = runtimeEnv();
    if (conversation.status === "review_pending") {
      const existing = await DB.prepare("SELECT * FROM review_drafts WHERE conversation_id = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 1").bind(id).first<Record<string, any>>();
      if (existing) return Response.json({ id: existing.id, status: "review_pending", reused: true });
    }
    if (conversation.status === "finishing") {
      return Response.json({ operationId: conversation.active_finish_operation_id, status: "finishing", reused: true }, { status: 202 });
    }
    if (conversation.status !== "active") return Response.json({ error: "Only an active task can be finished." }, { status: 409 });

    const operationId = makeId("finishop");
    const claimTime = nowIso();
    try {
      await DB.batch([
        DB.prepare(
          "INSERT INTO finish_operations (id, conversation_id, status, error, created_at, updated_at) VALUES (?, ?, 'running', NULL, ?, ?)",
        ).bind(operationId, id, claimTime, claimTime),
        DB.prepare(
          `UPDATE conversations SET status = 'finishing', active_finish_operation_id = ?, updated_at = ?
           WHERE id = ? AND owner_id = ? AND status = 'active' AND active_finish_operation_id IS NULL`,
        ).bind(operationId, claimTime, id, user.id),
      ]);
    } catch {
      const current = await DB.prepare("SELECT status, active_finish_operation_id FROM conversations WHERE id = ?").bind(id).first<Record<string, any>>();
      return Response.json({ operationId: current?.active_finish_operation_id, status: current?.status || "conflict", reused: true }, { status: 202 });
    }
    conversation.active_finish_operation_id = operationId;
    conversation.status = "finishing";

    try {
      const [messageRows, sourceRows, memoryRows] = await Promise.all([
        DB.prepare("SELECT id, role, content, created_at FROM messages WHERE conversation_id = ? ORDER BY created_at").bind(id).all(),
        DB.prepare("SELECT id, filename, extraction_key FROM sources WHERE conversation_id = ? AND status = 'ready'").bind(id).all(),
        conversation.scope === "internal"
          ? DB.prepare(
            `SELECT id, scope, category, statement FROM memories
             WHERE organization_id = ? AND scope = 'company' AND status = 'confirmed'
             ORDER BY updated_at DESC LIMIT 100`,
          ).bind(user.organizationId).all()
          : DB.prepare(
            `SELECT id, scope, category, statement FROM memories
             WHERE organization_id = ? AND status = 'confirmed'
               AND ((scope = 'account' AND client_id = ?) OR (scope = 'project' AND project_id = ?))
             ORDER BY updated_at DESC LIMIT 100`,
          ).bind(user.organizationId, conversation.client_id || "", conversation.project_id || "").all(),
      ]);

      const sourceContext: string[] = [];
      for (const source of sourceRows.results as any[]) {
        const object = await FILES.get(source.extraction_key);
        if (object) {
          const extracted = await object.json<{ text: string; evidence: unknown }>();
          sourceContext.push(`Source ${source.id} (${source.filename}):\n${extracted.text.slice(0, 40_000)}`);
        }
      }
      const transcript = (messageRows.results as any[]).map((message) => `[${message.role} ${message.id}]\n${message.content}`).join("\n\n");
      const existingMemories = (memoryRows.results as any[]).map((memory) => `${memory.id}: [${memory.scope}/${memory.category}] ${memory.statement}`).join("\n");

      const reflection = await deepseekReflect({
        user,
        conversation,
        transcript,
        sourceContext: sourceContext.join("\n\n"),
        existingMemories,
      });
      reflection.memories = filterEvidenceBackedMemories(reflection.memories, transcript, sourceContext.join("\n\n"));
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
        DB.prepare("UPDATE conversations SET status = 'review_pending', active_finish_operation_id = NULL, updated_at = ? WHERE id = ? AND active_finish_operation_id = ?").bind(timestamp, id, operationId),
        DB.prepare("UPDATE finish_operations SET status = 'succeeded', updated_at = ? WHERE id = ? AND status = 'running'").bind(timestamp, operationId),
      ]);
      return Response.json({ id: draftId, operationId, ...reflection });
    } catch (error) {
      const failedAt = nowIso();
      await DB.batch([
        DB.prepare("UPDATE conversations SET status = 'active', active_finish_operation_id = NULL, updated_at = ? WHERE id = ? AND active_finish_operation_id = ?").bind(failedAt, id, operationId),
        DB.prepare("UPDATE finish_operations SET status = 'failed', error = ?, updated_at = ? WHERE id = ? AND status = 'running'").bind(String((error as Error).message).slice(0, 500), failedAt, operationId),
      ]);
      throw error;
    }
  } catch (error) {
    return error instanceof Response ? error : Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
