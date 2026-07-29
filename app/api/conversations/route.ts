import { requireUser } from "../../../lib/auth";
import { id, nowIso, runtimeEnv } from "../../../lib/runtime";

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const input = await request.json() as Record<string, unknown>;
    const scope = input.scope === "client" ? "client" : "internal";
    const clientId = scope === "client" ? String(input.clientId || "") : null;
    const projectId = scope === "client" ? String(input.projectId || "") : null;
    if (scope === "client" && (!clientId || !projectId)) {
      return Response.json({ error: "Client work requires an account and project." }, { status: 400 });
    }

    const { DB } = runtimeEnv();
    if (scope === "client" && user.role !== "admin") {
      const membership = await DB.prepare(
        `SELECT 1 FROM project_members pm JOIN projects p ON p.id = pm.project_id
         WHERE pm.project_id = ? AND pm.user_id = ? AND p.client_id = ?`,
      ).bind(projectId, user.id, clientId).first();
      if (!membership) return Response.json({ error: "You are not assigned to this project." }, { status: 403 });
    }

    const conversationId = id("conv");
    const timestamp = nowIso();
    await DB.prepare(
      `INSERT INTO conversations
       (id, organization_id, owner_id, scope, client_id, project_id, skill_id, title, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
    ).bind(
      conversationId,
      user.organizationId,
      user.id,
      scope,
      clientId,
      projectId,
      input.skillId || null,
      String(input.title || "New task").slice(0, 120),
      timestamp,
      timestamp,
    ).run();
    return Response.json({ id: conversationId }, { status: 201 });
  } catch (error) {
    return error instanceof Response ? error : Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
