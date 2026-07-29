import { requireAdmin } from "../../../../lib/auth";
import { audit, id, nowIso, runtimeEnv } from "../../../../lib/runtime";

export async function POST(request: Request) {
  try {
    const admin = await requireAdmin();
    const input = await request.json() as { clientName?: string; projectName?: string; memberIds?: string[] };
    if (!input.clientName?.trim() || !input.projectName?.trim()) {
      return Response.json({ error: "Client and project names are required." }, { status: 400 });
    }
    const { DB } = runtimeEnv();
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
      ...[admin.id, ...(input.memberIds || [])].filter((value, index, all) => all.indexOf(value) === index).map((userId) =>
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
