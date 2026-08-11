import { requireUser } from "../../../lib/auth";
import { deepseekGenerateSkill } from "../../../lib/deepseek";
import { id as makeId, nowIso, runtimeEnv } from "../../../lib/runtime";
import { protectMutation } from "../../../lib/security";

/**
 * API-010 (synchronous transitional form): generate a standalone Skill draft
 * from a natural-language description. v1 accepts text only; file inputs (which
 * need R2 + extraction) are a later addition. The result is an editable draft,
 * not a saved Skill — saving happens through /save so it runs the sanitizer.
 */
export async function POST(request: Request) {
  try {
    const user = await requireUser();
    await protectMutation(request, user, "skilldrafts.create", 5);
    const input = await request.json() as { prompt?: string };
    const prompt = input.prompt?.trim() || "";
    if (prompt.length < 10 || prompt.length > 10_000) {
      return Response.json({ error: "Describe the Skill in 10 to 10,000 characters." }, { status: 400 });
    }

    const { DB } = runtimeEnv();
    const draftId = makeId("sdraft");
    const timestamp = nowIso();
    await DB.prepare(
      `INSERT INTO skill_drafts (id, organization_id, owner_id, source_type, status, revision, created_at, updated_at)
       VALUES (?, ?, ?, 'standalone', 'generating', 0, ?, ?)`,
    ).bind(draftId, user.organizationId, user.id, timestamp, timestamp).run();

    try {
      const { skill, reason } = await deepseekGenerateSkill({ user, draftId, prompt, context: "" });
      const done = nowIso();
      await DB.prepare(
        "UPDATE skill_drafts SET status = 'editable', definition_json = ?, generation_reason = ?, revision = 1, updated_at = ? WHERE id = ?",
      ).bind(JSON.stringify(skill), reason, done, draftId).run();
      return Response.json({ skillDraftId: draftId, status: "editable", definition: skill, generationReason: reason, revision: 1 }, { status: 201 });
    } catch (error) {
      await DB.prepare("UPDATE skill_drafts SET status = 'failed', generation_reason = ?, updated_at = ? WHERE id = ?")
        .bind(String((error as Error).message).slice(0, 300), nowIso(), draftId).run();
      return Response.json({ error: "Skill generation failed. Please try again.", skillDraftId: draftId }, { status: 502 });
    }
  } catch (error) {
    return error instanceof Response ? error : Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
