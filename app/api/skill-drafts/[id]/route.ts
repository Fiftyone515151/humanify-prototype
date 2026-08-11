import { requireUser } from "../../../../lib/auth";
import { SkillSchema } from "../../../../lib/contracts";
import { nowIso, runtimeEnv } from "../../../../lib/runtime";
import { protectMutation } from "../../../../lib/security";

async function loadOwnDraft(id: string, user: { id: string; organizationId: string; role: string }) {
  const { DB } = runtimeEnv();
  const row = await DB.prepare("SELECT * FROM skill_drafts WHERE id = ? AND organization_id = ?")
    .bind(id, user.organizationId).first<Record<string, any>>();
  if (!row || (row.owner_id !== user.id && user.role !== "admin")) return null;
  return row;
}

// API-011: read a draft (owner or admin).
export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const row = await loadOwnDraft(id, user);
    if (!row) return Response.json({ error: "Skill draft not found." }, { status: 404 });
    return Response.json({
      id: row.id,
      status: row.status,
      definition: row.definition_json ? JSON.parse(row.definition_json) : null,
      generationReason: row.generation_reason,
      revision: row.revision,
    });
  } catch (error) {
    return error instanceof Response ? error : Response.json({ error: (error as Error).message }, { status: 500 });
  }
}

// API-012: edit an editable draft with a compare-and-swap on revision.
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    await protectMutation(request, user, "skilldrafts.update", 30);
    const { id } = await context.params;
    const input = await request.json() as { revision?: number; definition?: unknown };
    const row = await loadOwnDraft(id, user);
    if (!row || row.owner_id !== user.id) return Response.json({ error: "Skill draft not found." }, { status: 404 });
    if (row.status !== "editable") return Response.json({ error: "This draft can no longer be edited." }, { status: 409 });

    const parsed = SkillSchema.safeParse(input.definition);
    if (!parsed.success) return Response.json({ error: "The Skill definition is incomplete or invalid.", details: parsed.error.issues.slice(0, 5) }, { status: 400 });

    const { DB } = runtimeEnv();
    const result = await DB.prepare(
      "UPDATE skill_drafts SET definition_json = ?, revision = revision + 1, updated_at = ? WHERE id = ? AND revision = ? AND status = 'editable'",
    ).bind(JSON.stringify(parsed.data), nowIso(), id, Number(input.revision)).run();
    if (!result.meta.changes) return Response.json({ error: "This draft changed since you loaded it. Reload and reapply your edits.", code: "REVISION_CONFLICT" }, { status: 409 });

    return Response.json({ revision: Number(input.revision) + 1, definition: parsed.data });
  } catch (error) {
    return error instanceof Response ? error : Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
