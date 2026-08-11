import { assertConversationWriteAccess, requireUser } from "../../../../../lib/auth";
import { deepseekValidate } from "../../../../../lib/deepseek";
import { withIdempotency } from "../../../../../lib/idempotency";
import { isDeliverableMessage } from "../../../../../lib/message-kinds";
import { id as makeId, nowIso, runtimeEnv } from "../../../../../lib/runtime";
import { protectMutation } from "../../../../../lib/security";
import { computeInputFingerprint, decideValidation, runDeterministicChecks } from "../../../../../lib/skill-validation";

/**
 * API-016 / WF-004 (synchronous transitional form): validate a completed Skill
 * run on a *different* input. Only a passed run on the latest version promotes
 * the Skill lifecycle to `validated`, which is the gate API-017 publish enforces
 * (REQ-012, INV-008).
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id: skillId } = await context.params;
    return await withIdempotency(request, user, `skill.validate:${skillId}`, async () => {
    await protectMutation(request, user, "skills.validate", 5);
    const input = await request.json() as { skillVersionId?: string; validationConversationId?: string };
    const skillVersionId = String(input.skillVersionId || "");
    const validationConversationId = String(input.validationConversationId || "");
    if (!skillVersionId || !validationConversationId) {
      return Response.json({ error: "skillVersionId and validationConversationId are required." }, { status: 400 });
    }

    const { DB } = runtimeEnv();
    const skill = await DB.prepare(
      `SELECT id, organization_id, owner_id, visibility, created_from_conversation_id
       FROM skills WHERE id = ? AND organization_id = ?
         AND (owner_id = ? OR visibility = 'organization')`,
    ).bind(skillId, user.organizationId, user.id).first<Record<string, any>>();
    if (!skill) return Response.json({ error: "Skill not found." }, { status: 404 });

    const version = await DB.prepare(
      "SELECT id, version, definition_json FROM skill_versions WHERE id = ? AND skill_id = ?",
    ).bind(skillVersionId, skillId).first<{ id: string; version: number; definition_json: string }>();
    if (!version) return Response.json({ error: "Skill version not found." }, { status: 404 });

    // Owner-only: you validate a run you produced.
    const conversation = await assertConversationWriteAccess(validationConversationId, user);
    if (String(conversation.skill_version_id || "") !== skillVersionId) {
      return Response.json({ error: "The validation task is not bound to this Skill version." }, { status: 409 });
    }
    if (skill.created_from_conversation_id && validationConversationId === skill.created_from_conversation_id) {
      return Response.json({ error: "Validation must use a task other than the one that created the Skill." }, { status: 409 });
    }

    const messages = await DB.prepare(
      "SELECT role, content, created_at FROM messages WHERE conversation_id = ? ORDER BY created_at",
    ).bind(validationConversationId).all();
    const rows = messages.results as any[];
    const firstUserMessage = rows.find((row) => row.role === "user")?.content || "";
    const deliverable = [...rows]
      .filter((row) => row.role === "assistant" && isDeliverableMessage(row.content))
      .at(-1)?.content;
    if (!deliverable) return Response.json({ error: "This task has no deliverable to validate yet." }, { status: 409 });

    const sourcesResult = await DB.prepare(
      "SELECT filename, bytes FROM sources WHERE conversation_id = ? AND status = 'ready'",
    ).bind(validationConversationId).all();
    const fingerprint = await computeInputFingerprint({
      scope: String(conversation.scope),
      firstUserMessage: String(firstUserMessage),
      sources: (sourcesResult.results as any[]).map((row) => ({ filename: String(row.filename), bytes: Number(row.bytes) })),
    });

    // The validation input must differ from the Skill's source task and from any
    // already-passed validation for this version (07 §7).
    if (skill.created_from_conversation_id) {
      const sourceConversation = await DB.prepare("SELECT scope FROM conversations WHERE id = ?").bind(skill.created_from_conversation_id).first<{ scope: string }>();
      if (sourceConversation) {
        const sourceMessage = await DB.prepare("SELECT content FROM messages WHERE conversation_id = ? AND role = 'user' ORDER BY created_at LIMIT 1").bind(skill.created_from_conversation_id).first<{ content: string }>();
        const sourceSources = await DB.prepare("SELECT filename, bytes FROM sources WHERE conversation_id = ? AND status = 'ready'").bind(skill.created_from_conversation_id).all();
        const sourceFingerprint = await computeInputFingerprint({
          scope: sourceConversation.scope,
          firstUserMessage: String(sourceMessage?.content || ""),
          sources: (sourceSources.results as any[]).map((row) => ({ filename: String(row.filename), bytes: Number(row.bytes) })),
        });
        if (sourceFingerprint === fingerprint) {
          return Response.json({ error: "The validation input is identical to the Skill's source task." }, { status: 409 });
        }
      }
    }
    const priorPassed = await DB.prepare(
      "SELECT 1 FROM skill_validation_runs WHERE skill_version_id = ? AND status = 'passed' AND input_fingerprint = ? LIMIT 1",
    ).bind(skillVersionId, fingerprint).first();
    if (priorPassed) return Response.json({ error: "This input has already validated the Skill." }, { status: 409 });

    const definition = JSON.parse(version.definition_json || "{}");
    const deterministic = runDeterministicChecks(String(deliverable));
    const judge = await deepseekValidate({
      user,
      conversation: { id: validationConversationId, skill_run_id: conversation.skill_run_id },
      skill: { version: version.version, definition },
      output: String(deliverable),
      deterministic,
    });
    const decision = decideValidation(deterministic, judge);

    const latest = await DB.prepare("SELECT max(version) AS mx FROM skill_versions WHERE skill_id = ?").bind(skillId).first<{ mx: number }>();
    const isLatest = Number(latest?.mx || 0) === Number(version.version);
    const validationRunId = makeId("skillval");
    const timestamp = nowIso();

    const statements = [
      DB.prepare(
        `INSERT INTO skill_validation_runs
         (id, organization_id, skill_id, skill_version_id, source_conversation_id, validation_conversation_id,
          input_fingerprint, status, checks_json, score, reviewed_by, created_at, completed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        validationRunId,
        user.organizationId,
        skillId,
        skillVersionId,
        skill.created_from_conversation_id || null,
        validationConversationId,
        fingerprint,
        decision.passed ? "passed" : "failed",
        JSON.stringify(decision.checks),
        decision.score,
        user.id,
        timestamp,
        timestamp,
      ),
      DB.prepare(
        "UPDATE skill_runs SET status = 'completed', input_fingerprint = ?, quality_json = ? WHERE conversation_id = ?",
      ).bind(fingerprint, JSON.stringify(decision.checks), validationConversationId),
    ];
    if (decision.passed && isLatest) {
      statements.push(DB.prepare("UPDATE skills SET lifecycle = 'validated', updated_at = ? WHERE id = ?").bind(timestamp, skillId));
    }
    statements.push(auditStatement(DB, user, decision.passed ? "skill.validated" : "skill.validation_failed", "skill", skillId, timestamp, { validationRunId, skillVersionId, score: decision.score }));
    await DB.batch(statements);

    return Response.json({ validationRunId, status: decision.passed ? "passed" : "failed", score: decision.score, checks: decision.checks });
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
    `INSERT INTO audit_events (id, organization_id, actor_id, action, entity_type, entity_id, metadata_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(makeId("audit"), user.organizationId, user.id, action, entityType, entityId, JSON.stringify(metadata), timestamp);
}
