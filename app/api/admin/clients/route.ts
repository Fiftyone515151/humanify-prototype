import { requireAdmin } from "../../../../lib/auth";
import { audit, id, nowIso, runtimeEnv } from "../../../../lib/runtime";
import { protectMutation } from "../../../../lib/security";

export async function POST(request: Request) {
  try {
    const admin = await requireAdmin();
    await protectMutation(request, admin, "admin.clients", 20);
    const input = await request.json() as { clientName?: string; projectName?: string; memberIds?: string[] };
    if (!input.clientName?.trim() || !input.projectName?.trim()) {
      return Response.json({ error: "Client and project names are required." }, { status: 400 });
    }
    if (input.clientName.trim().length > 120 || input.projectName.trim().length > 120) {
      return Response.json({ error: "Client and project names must be 120 characters or fewer." }, { status: 400 });
    }
    const { DB } = runtimeEnv();
    if (input.memberIds !== undefined && (!Array.isArray(input.memberIds) || input.memberIds.length > 200)) {
      return Response.json({ error: "memberIds must contain at most 200 users." }, { status: 400 });
    }
    if ((input.memberIds || []).some((memberId) => typeof memberId !== "string" || memberId.length > 128)) {
      return Response.json({ error: "memberIds contains an invalid user identifier." }, { status: 400 });
    }
    const requestedMemberIds = [...new Set(input.memberIds || [])]
      .filter((memberId) => memberId !== admin.id);
    if (requestedMemberIds.length) {
      const placeholders = requestedMemberIds.map(() => "?").join(", ");
      const members = await DB.prepare(
        `SELECT id FROM users WHERE organization_id = ? AND id IN (${placeholders})`,
      ).bind(admin.organizationId, ...requestedMemberIds).all();
      if (members.results.length !== requestedMemberIds.length) {
        return Response.json({ error: "One or more project members do not belong to this organization." }, { status: 400 });
      }
    }
    const clientId = id("client");
    const projectId = id("project");
    const timestamp = nowIso();
    const statements = [
      DB.prepare(
        `INSERT INTO clients (id, organization_id, name, description, created_at, updated_at)
         VALUES (?, ?, ?, '', ?, ?)`,
      ).bind(clientId, admin.organizationId, input.clientName.trim(), timestamp, timestamp),
      DB.prepare(
        `INSERT INTO projects (id, client_id, name, description, created_at, updated_at)
         VALUES (?, ?, ?, '', ?, ?)`,
      ).bind(projectId, clientId, input.projectName.trim(), timestamp, timestamp),
      ...[admin.id, ...requestedMemberIds].map((userId) =>
        DB.prepare("INSERT OR IGNORE INTO project_members (project_id, user_id, created_at) VALUES (?, ?, ?)")
          .bind(projectId, userId, timestamp)
      ),
    ];
    await DB.batch(statements);
    await audit(DB, admin.organizationId, admin.id, "client.created", "client", clientId, { projectId });
    return Response.json({ clientId, projectId }, { status: 201 });
  } catch (error) {
    return error instanceof Response ? error : Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
