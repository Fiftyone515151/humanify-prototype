import { assertConversationWriteAccess, requireUser } from "../../../../../lib/auth";
import { withIdempotency } from "../../../../../lib/idempotency";
import { id as makeId, nowIso, runtimeEnv } from "../../../../../lib/runtime";
import { renderSkillMarkdown, sanitizeSkill } from "../../../../../lib/skills";
import { protectMutation } from "../../../../../lib/security";

type MemoryValue = {
  scope: "company" | "account" | "project";
  category: string;
  statement: string;
  evidence: Record<string, unknown>;
  sourceDate?: string | null;
  confidence: number;
  supersedesId?: string | null;
};

type ReviewInput = {
  draftId: string;
  skill?: { decision: "approve" | "reject"; value?: Record<string, unknown> };
  memories?: Array<{
    decision: "approve" | "reject";
    value: MemoryValue;
  }>;
};

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    return await withIdempotency(request, user, `review:${id}`, async () => {
      await protectMutation(request, user, "conversations.review", 10);
      const conversation = await assertConversationWriteAccess(id, user);
      if (conversation.status !== "review_pending") return Response.json({ error: "No review is pending." }, { status: 409 });
      const input = await request.json() as ReviewInput;
      if (!input.draftId) return Response.json({ error: "draftId is required." }, { status: 400 });
      if (input.draftId.length > 128 || (input.memories && (!Array.isArray(input.memories) || input.memories.length > 50))) {
        return Response.json({ error: "Review input is too large or invalid." }, { status: 400 });
      }
      const { DB } = runtimeEnv();
      const timestamp = nowIso();
      const staleBefore = new Date(Date.now() - 10 * 60_000).toISOString();
      const draft = await DB.prepare(
        `UPDATE review_drafts SET status = 'reviewing', updated_at = ?
         WHERE id = ? AND conversation_id = ?
           AND (status = 'pending' OR (status = 'reviewing' AND updated_at < ?))
         RETURNING *`,
      ).bind(timestamp, input.draftId, id, staleBefore).first<Record<string, any>>();
      if (!draft) return Response.json({ error: "Review is already completed or being processed." }, { status: 409 });

      try {
        let skillId: string | null = null;
        const statements: D1PreparedStatement[] = [];
        const draftMemories = JSON.parse(String(draft.memories_json || "[]")) as MemoryValue[];

    if (input.skill?.decision === "approve" && input.skill.value) {
      skillId = makeId("skill");
      const definition = sanitizeSkill(input.skill.value, conversation);
      const markdown = renderSkillMarkdown(definition);
      statements.push(
        DB.prepare(
          `INSERT INTO skills
           (id, organization_id, owner_id, name, purpose, visibility, status, created_from_conversation_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'personal', 'active', ?, ?, ?)`,
        ).bind(skillId, user.organizationId, user.id, String(definition.name), String(definition.purpose), id, timestamp, timestamp),
        DB.prepare(
          `INSERT INTO skill_versions (id, skill_id, version, definition_json, skill_markdown, created_at)
           VALUES (?, ?, 1, ?, ?, ?)`,
        ).bind(makeId("skillver"), skillId, JSON.stringify(definition), markdown, timestamp),
        auditStatement(DB, user, "skill.created", "skill", skillId, timestamp, { conversationId: id }),
      );
    }

    const memoryIds: string[] = [];
    for (const [index, item] of (input.memories || []).entries()) {
      if (!item || (item.decision !== "approve" && item.decision !== "reject")) {
        throw Response.json({ error: "A Knowledge decision is invalid." }, { status: 400 });
      }
      if (item.decision !== "approve") continue;
      const memory = item.value;
      if (!memory || typeof memory.category !== "string" || typeof memory.statement !== "string"
        || memory.category.trim().length < 1 || memory.category.length > 80 || memory.statement.trim().length < 3
        || memory.statement.length > 4_000 || !Number.isFinite(memory.confidence)) {
        throw Response.json({ error: "A Knowledge item is invalid or too long." }, { status: 400 });
      }
      const draftMemory = draftMemories[index];
      if (!draftMemory || memory.scope !== draftMemory.scope || memory.supersedesId !== draftMemory.supersedesId) {
        throw Response.json({ error: "Knowledge governance fields cannot be changed during review." }, { status: 400 });
      }
      memory.evidence = draftMemory.evidence;
      if (conversation.scope === "internal" && memory.scope !== "company") {
        throw Response.json({ error: "Internal tasks can only confirm company Knowledge." }, { status: 400 });
      }
      if (conversation.scope === "client" && memory.scope === "company") {
        throw Response.json({ error: "Client tasks cannot confirm company Knowledge." }, { status: 400 });
      }
      const targetClientId = memory.scope === "company" ? null : String(conversation.client_id || "");
      const targetProjectId = memory.scope === "project" ? String(conversation.project_id || "") : null;
      if ((memory.scope === "account" && (!targetClientId || targetProjectId)) || (memory.scope === "project" && (!targetClientId || !targetProjectId))) {
        throw Response.json({ error: "Knowledge scope does not match this task." }, { status: 400 });
      }
      const memoryId = makeId("memory");
      if (memory.supersedesId) {
        const target = await DB.prepare(
          `SELECT id FROM memories WHERE id = ? AND organization_id = ? AND status = 'confirmed'
           AND scope = ? AND client_id IS ? AND project_id IS ?`,
        ).bind(memory.supersedesId, user.organizationId, memory.scope, targetClientId, targetProjectId).first();
        if (!target) throw Response.json({ error: "The Knowledge selected for replacement is outside this scope." }, { status: 400 });
        statements.push(DB.prepare(
          `UPDATE memories SET status = 'superseded', updated_at = ?
           WHERE id = ? AND organization_id = ? AND status = 'confirmed'
             AND scope = ? AND client_id IS ? AND project_id IS ?`,
        ).bind(timestamp, memory.supersedesId, user.organizationId, memory.scope, targetClientId, targetProjectId));
      }
      statements.push(DB.prepare(
        `INSERT INTO memories
         (id, organization_id, client_id, project_id, scope, category, statement, evidence_json,
          source_date, confidence, status, supersedes_id, created_by, confirmed_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, ?, ?, ?)`,
      ).bind(
        memoryId,
        user.organizationId,
        targetClientId,
        targetProjectId,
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
      ));
      memoryIds.push(memoryId);
      statements.push(auditStatement(DB, user, "memory.confirmed", "memory", memoryId, timestamp, { conversationId: id }));
    }

    statements.push(
      DB.prepare("UPDATE review_drafts SET status = 'completed', updated_at = ? WHERE id = ? AND status = 'reviewing'").bind(timestamp, input.draftId),
      DB.prepare("UPDATE conversations SET status = 'completed', updated_at = ? WHERE id = ? AND status = 'review_pending'").bind(timestamp, id),
    );
    await DB.batch(statements);
    return Response.json({ skillId, memoryIds, status: "completed" });
      } catch (error) {
        await DB.prepare(
          "UPDATE review_drafts SET status = 'pending', updated_at = ? WHERE id = ? AND status = 'reviewing'",
        ).bind(nowIso(), input.draftId).run();
        throw error;
      }
    });
  } catch (error) {
    return error instanceof Response ? error : Response.json({ error: (error as Error).message }, { status: 500 });
  }
}

function auditStatement(
  DB: D1Database,
  user: { id: string; organizationId: string },
  action: string,
  entityType: string,
  entityId: string,
  timestamp: string,
  metadata: Record<string, unknown>,
) {
  return DB.prepare(
    `INSERT INTO audit_events
      (id, organization_id, actor_id, action, entity_type, entity_id, metadata_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(makeId("audit"), user.organizationId, user.id, action, entityType, entityId, JSON.stringify(metadata), timestamp);
}
