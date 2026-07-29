import { requireAdmin, requireUser } from "../../../../lib/auth";
import { audit, nowIso, runtimeEnv } from "../../../../lib/runtime";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const input = await request.json() as { action?: string };
    const { DB } = runtimeEnv();
    const skill = await DB.prepare("SELECT * FROM skills WHERE id = ? AND organization_id = ?").bind(id, user.organizationId).first<Record<string, any>>();
    if (!skill) return Response.json({ error: "Skill not found." }, { status: 404 });
    if (input.action === "publish") {
      if (skill.owner_id !== user.id) return Response.json({ error: "Only the creator can publish this Skill." }, { status: 403 });
      await DB.prepare("UPDATE skills SET visibility = 'organization', status = 'active', updated_at = ? WHERE id = ?").bind(nowIso(), id).run();
    } else if (input.action === "unpublish") {
      if (skill.owner_id !== user.id && user.role !== "admin") await requireAdmin();
      await DB.prepare("UPDATE skills SET visibility = 'personal', updated_at = ? WHERE id = ?").bind(nowIso(), id).run();
    } else {
      return Response.json({ error: "Unknown Skill action." }, { status: 400 });
    }
    await audit(DB, user.organizationId, user.id, `skill.${input.action}`, "skill", id);
    return Response.json({ ok: true });
  } catch (error) {
    return error instanceof Response ? error : Response.json({ error: (error as Error).message }, { status: 500 });
  }
}

export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const { DB } = runtimeEnv();
    const row = await DB.prepare(
      `SELECT s.*, sv.skill_markdown FROM skills s JOIN skill_versions sv ON sv.skill_id = s.id
       WHERE s.id = ? AND s.organization_id = ?
         AND (s.owner_id = ? OR s.visibility = 'organization')
       ORDER BY sv.version DESC LIMIT 1`,
    ).bind(id, user.organizationId, user.id).first<Record<string, any>>();
    if (!row) return Response.json({ error: "Skill not found." }, { status: 404 });
    return new Response(row.skill_markdown, {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="${String(row.name).replace(/[^a-z0-9-_]+/gi, "-")}.md"`,
      },
    });
  } catch (error) {
    return error instanceof Response ? error : Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
