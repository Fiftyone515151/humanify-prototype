import { requireUser } from "../../../lib/auth";
import { withIdempotency } from "../../../lib/idempotency";
import { id, nowIso, runtimeEnv } from "../../../lib/runtime";
import { protectMutation } from "../../../lib/security";

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    return await withIdempotency(request, user, "conversations.create", async () => {
    await protectMutation(request, user, "conversations.create", 20);
    const input = await request.json() as Record<string, unknown>;
    const scope = input.scope === "client" ? "client" : "internal";
    const clientId = scope === "client" ? String(input.clientId || "") : null;
    const projectId = scope === "client" ? String(input.projectId || "") : null;
    if ((clientId && clientId.length > 128) || (projectId && projectId.length > 128)) {
      return Response.json({ error: "Invalid account or project identifier." }, { status: 400 });
    }
    if (scope === "client" && (!clientId || !projectId)) {
      return Response.json({ error: "Client work requires an account and project." }, { status: 400 });
    }

    const { DB } = runtimeEnv();
    if (scope === "client") {
      const project = await DB.prepare(
        `SELECT p.id,
                EXISTS(SELECT 1 FROM project_members pm WHERE pm.project_id = p.id AND pm.user_id = ?) AS is_member
         FROM projects p JOIN clients c ON c.id = p.client_id
         WHERE p.id = ? AND p.client_id = ? AND c.organization_id = ?`,
      ).bind(user.id, projectId, clientId, user.organizationId).first<{ id: string; is_member: number }>();
      if (!project) return Response.json({ error: "Client or project not found." }, { status: 404 });
      if (user.role !== "admin" && !project.is_member) return Response.json({ error: "You are not assigned to this project." }, { status: 403 });
    }

    const requestedSkillId = input.skillId ? String(input.skillId) : null;
    if (requestedSkillId && requestedSkillId.length > 128) return Response.json({ error: "Invalid Skill identifier." }, { status: 400 });
    let skillVersionId: string | null = null;
    if (requestedSkillId) {
      // Pin the latest immutable version at creation time so execution and the
      // preview the user saw stay the same version (backend-specs REQ-011, 07 §6).
      const skill = await DB.prepare(
        `SELECT sv.id AS version_id
         FROM skills s
         JOIN skill_versions sv ON sv.skill_id = s.id
         WHERE s.id = ? AND s.organization_id = ? AND s.status = 'active'
           AND (s.owner_id = ? OR s.visibility = 'organization')
         ORDER BY sv.version DESC LIMIT 1`,
      ).bind(requestedSkillId, user.organizationId, user.id).first<{ version_id: string }>();
      if (!skill) return Response.json({ error: "Skill not found." }, { status: 404 });
      skillVersionId = skill.version_id;
    }

    const conversationId = id("conv");
    const skillRunId = requestedSkillId ? id("skillrun") : null;
    const timestamp = nowIso();
    await DB.prepare(
      `INSERT INTO conversations
       (id, organization_id, owner_id, scope, client_id, project_id, skill_id, skill_version_id, skill_run_id, title, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
    ).bind(
      conversationId,
      user.organizationId,
      user.id,
      scope,
      clientId,
      projectId,
      requestedSkillId,
      skillVersionId,
      skillRunId,
      String(input.title || "New task").slice(0, 120),
      timestamp,
      timestamp,
    ).run();
    if (skillRunId && requestedSkillId) {
      await DB.prepare("INSERT INTO skill_runs (id, conversation_id, skill_id, skill_version_id, created_at) VALUES (?, ?, ?, ?, ?)")
        .bind(skillRunId, conversationId, requestedSkillId, skillVersionId, timestamp).run();
    }
    return Response.json({ id: conversationId }, { status: 201 });
    });
  } catch (error) {
    return error instanceof Response ? error : Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
