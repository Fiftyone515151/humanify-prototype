import { assertConversationAccess, requireUser } from "../../../../../lib/auth";
import { audit, id as makeId, nowIso, runtimeEnv } from "../../../../../lib/runtime";
import { renderSkillMarkdown, sanitizeSkill } from "../../../../../lib/skills";

type ReviewInput = {
  draftId: string;
  skill?: { decision: "approve" | "reject"; value?: Record<string, unknown> };
  memories?: Array<{
    decision: "approve" | "reject";
    value: {
      scope: "company" | "account" | "project";
      category: string;
      statement: string;
      evidence: Record<string, unknown>;
      sourceDate?: string | null;
      confidence: number;
      supersedesId?: string | null;
    };
  }>;
};

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const conversation = await assertConversationAccess(id, user);
    if (conversation.status !== "review_pending") return Response.json({ error: "No review is pending." }, { status: 409 });
    const input = await request.json() as ReviewInput;
    const { DB } = runtimeEnv();
    const draft = await DB.prepare("SELECT * FROM review_drafts WHERE id = ? AND conversation_id = ? AND status = 'pending'")
      .bind(input.draftId, id).first();
    if (!draft) return Response.json({ error: "Review draft not found." }, { status: 404 });
    const timestamp = nowIso();
    let skillId: string | null = null;

    if (input.skill?.decision === "approve" && input.skill.value) {
      skillId = makeId("skill");
      const definition = sanitizeSkill(input.skill.value, conversation);
      const markdown = renderSkillMarkdown(definition);
      await DB.batch([
        DB.prepare(
          `INSERT INTO skills
           (id, organization_id, owner_id, name, purpose, visibility, status, created_from_conversation_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'personal', 'active', ?, ?, ?)`,
        ).bind(skillId, user.organizationId, user.id, String(definition.name), String(definition.purpose), id, timestamp, timestamp),
        DB.prepare(
          `INSERT INTO skill_versions (id, skill_id, version, definition_json, skill_markdown, created_at)
           VALUES (?, ?, 1, ?, ?, ?)`,
        ).bind(makeId("skillver"), skillId, JSON.stringify(definition), markdown, timestamp),
      ]);
      await audit(DB, user.organizationId, user.id, "skill.created", "skill", skillId, { conversationId: id });
    }

    const memoryIds: string[] = [];
    for (const item of input.memories || []) {
      if (item.decision !== "approve") continue;
      const memory = item.value;
      if (conversation.scope === "internal" && memory.scope !== "company") continue;
      if (conversation.scope === "client" && memory.scope === "company") continue;
      const memoryId = makeId("memory");
      if (memory.supersedesId) {
        await DB.prepare(
          `UPDATE memories SET status = 'superseded', updated_at = ?
           WHERE id = ? AND organization_id = ? AND status = 'confirmed'`,
        ).bind(timestamp, memory.supersedesId, user.organizationId).run();
      }
      await DB.prepare(
        `INSERT INTO memories
         (id, organization_id, client_id, project_id, scope, category, statement, evidence_json,
          source_date, confidence, status, supersedes_id, created_by, confirmed_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, ?, ?, ?)`,
      ).bind(
        memoryId,
        user.organizationId,
        memory.scope === "company" ? null : conversation.client_id,
        memory.scope === "project" ? conversation.project_id : null,
        memory.scope,
        memory.category.trim(),
        memory.statement.trim(),
        JSON.stringify(memory.evidence || {}),
        memory.sourceDate || null,
        Math.max(0, Math.min(100, memory.confidence)),
        memory.supersedesId || null,
        user.id,
        user.id,
        timestamp,
        timestamp,
      ).run();
      memoryIds.push(memoryId);
      await audit(DB, user.organizationId, user.id, "memory.confirmed", "memory", memoryId, { conversationId: id });
    }

    await DB.batch([
      DB.prepare("UPDATE review_drafts SET status = 'completed', updated_at = ? WHERE id = ?").bind(timestamp, input.draftId),
      DB.prepare("UPDATE conversations SET status = 'completed', updated_at = ? WHERE id = ?").bind(timestamp, id),
    ]);
    return Response.json({ skillId, memoryIds, status: "completed" });
  } catch (error) {
    return error instanceof Response ? error : Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
