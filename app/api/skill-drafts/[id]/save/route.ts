import { requireUser } from "../../../../../lib/auth";
import { SkillSchema } from "../../../../../lib/contracts";
import { withIdempotency } from "../../../../../lib/idempotency";
import { id as makeId, nowIso, runtimeEnv } from "../../../../../lib/runtime";
import { protectMutation } from "../../../../../lib/security";
import { renderSkillMarkdown, sanitizeSkill } from "../../../../../lib/skills";

/**
 * API-013: save an editable standalone draft as a personal Skill (version 1).
 * The sanitizer runs here — not at generation — so identity/PII/secret scrubbing
 * always applies before a Skill is persisted (backend-specs 07 §3).
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    return await withIdempotency(request, user, `skilldraft.save:${id}`, async () => {
    await protectMutation(request, user, "skilldrafts.save", 10);
    const { DB } = runtimeEnv();
    const row = await DB.prepare("SELECT * FROM skill_drafts WHERE id = ? AND organization_id = ?")
      .bind(id, user.organizationId).first<Record<string, any>>();
    if (!row || row.owner_id !== user.id) return Response.json({ error: "Skill draft not found." }, { status: 404 });
    if (row.status !== "editable") return Response.json({ error: "Only an editable draft can be saved." }, { status: 409 });

    const parsed = SkillSchema.safeParse(row.definition_json ? JSON.parse(row.definition_json) : null);
    if (!parsed.success) return Response.json({ error: "The draft is not a valid Skill definition." }, { status: 409 });

    const definition = sanitizeSkill(parsed.data as Record<string, unknown>, {});
    const markdown = renderSkillMarkdown(definition);
    const skillId = makeId("skill");
    const timestamp = nowIso();
    await DB.batch([
      DB.prepare(
        `INSERT INTO skills
         (id, organization_id, owner_id, name, purpose, visibility, status, created_from_conversation_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'personal', 'active', NULL, ?, ?)`,
      ).bind(skillId, user.organizationId, user.id, String(definition.name), String(definition.purpose), timestamp, timestamp),
      DB.prepare(
        `INSERT INTO skill_versions (id, skill_id, version, definition_json, skill_markdown, created_at)
         VALUES (?, ?, 1, ?, ?, ?)`,
      ).bind(makeId("skillver"), skillId, JSON.stringify(definition), markdown, timestamp),
      DB.prepare("UPDATE skill_drafts SET status = 'saved', updated_at = ? WHERE id = ?").bind(timestamp, id),
      DB.prepare(
        `INSERT INTO audit_events (id, organization_id, actor_id, action, entity_type, entity_id, metadata_json, created_at)
         VALUES (?, ?, ?, 'skill.created', 'skill', ?, ?, ?)`,
      ).bind(makeId("audit"), user.organizationId, user.id, skillId, JSON.stringify({ fromDraft: id }), timestamp),
    ]);
    return Response.json({ skillId, status: "saved" }, { status: 201 });
    });
  } catch (error) {
    return error instanceof Response ? error : Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
