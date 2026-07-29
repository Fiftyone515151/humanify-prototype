import { requireUser } from "../../../lib/auth";
import { runtimeEnv } from "../../../lib/runtime";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await requireUser();
    const { DB } = runtimeEnv();
    const [clients, projects, conversations, skills, memories, usage, people] = await Promise.all([
      user.role === "admin"
        ? DB.prepare("SELECT id, name, description FROM clients WHERE organization_id = ? ORDER BY name").bind(user.organizationId).all()
        : DB.prepare(
          `SELECT DISTINCT c.id, c.name, c.description FROM clients c
           JOIN projects p ON p.client_id = c.id JOIN project_members pm ON pm.project_id = p.id
           WHERE c.organization_id = ? AND pm.user_id = ? ORDER BY c.name`,
        ).bind(user.organizationId, user.id).all(),
      user.role === "admin"
        ? DB.prepare("SELECT p.id, p.client_id, p.name, p.description FROM projects p JOIN clients c ON c.id = p.client_id WHERE c.organization_id = ? ORDER BY p.name").bind(user.organizationId).all()
        : DB.prepare(
          `SELECT p.id, p.client_id, p.name, p.description FROM projects p
           JOIN project_members pm ON pm.project_id = p.id WHERE pm.user_id = ? ORDER BY p.name`,
        ).bind(user.id).all(),
      DB.prepare(
        `SELECT id, title, scope, status, skill_id, updated_at FROM conversations
         WHERE organization_id = ? AND (? = 'admin' OR owner_id = ?) ORDER BY updated_at DESC LIMIT 20`,
      ).bind(user.organizationId, user.role, user.id).all(),
      DB.prepare(
        `SELECT s.id, s.name, s.purpose, s.visibility, s.status, s.owner_id, u.name AS creator,
                sv.version, sv.definition_json
         FROM skills s JOIN users u ON u.id = s.owner_id
         JOIN skill_versions sv ON sv.skill_id = s.id
         WHERE s.organization_id = ? AND s.status = 'active'
           AND (s.owner_id = ? OR s.visibility = 'organization')
           AND sv.version = (SELECT max(version) FROM skill_versions WHERE skill_id = s.id)
         ORDER BY s.updated_at DESC`,
      ).bind(user.organizationId, user.id).all(),
      DB.prepare(
        `SELECT id, scope, category, statement, confidence, evidence_json, source_date, status, updated_at
         FROM memories WHERE organization_id = ? AND status = 'confirmed'
         ORDER BY updated_at DESC LIMIT 50`,
      ).bind(user.organizationId).all(),
      DB.prepare(
        `SELECT category, sum(total_tokens) AS total, date(created_at) AS day
         FROM model_calls WHERE user_id = ? GROUP BY category, date(created_at)`,
      ).bind(user.id).all(),
      user.role === "admin"
        ? DB.prepare(
          `SELECT u.id, u.name, u.email, u.role,
                  coalesce(sum(mc.total_tokens), 0) AS tokens,
                  count(DISTINCT s.id) AS skills
           FROM users u LEFT JOIN model_calls mc ON mc.user_id = u.id
           LEFT JOIN skills s ON s.owner_id = u.id
           WHERE u.organization_id = ? GROUP BY u.id ORDER BY u.name`,
        ).bind(user.organizationId).all()
        : Promise.resolve({ results: [] }),
    ]);

    return Response.json({
      user,
      clients: clients.results,
      projects: projects.results,
      conversations: conversations.results,
      skills: skills.results.map((row: any) => ({ ...row, definition: JSON.parse(row.definition_json || "{}") })),
      memories: memories.results.map((row: any) => ({ ...row, evidence: JSON.parse(row.evidence_json || "{}") })),
      usage: usage.results,
      people: people.results,
      liveModel: Boolean(runtimeEnv().DEEPSEEK_API_KEY),
    });
  } catch (error) {
    return error instanceof Response ? error : Response.json({ error: (error as Error).message }, { status: 500 });
  }
}

