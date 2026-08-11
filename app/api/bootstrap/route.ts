import { requireUser } from "../../../lib/auth";
import { runtimeEnv } from "../../../lib/runtime";
import { getOrCreateCsrfToken } from "../../../lib/security";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await requireUser();
    const { DB } = runtimeEnv();
    const csrfToken = await getOrCreateCsrfToken();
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
           JOIN clients c ON c.id = p.client_id
           JOIN project_members pm ON pm.project_id = p.id
           WHERE pm.user_id = ? AND c.organization_id = ? ORDER BY p.name`,
        ).bind(user.id, user.organizationId).all(),
      DB.prepare(
        `SELECT c.id, c.title, c.scope, c.status, c.skill_id, c.updated_at,
                (SELECT substr(m.content, 1, 200) FROM messages m
                 WHERE m.conversation_id = c.id AND m.role = 'user'
                 ORDER BY m.created_at LIMIT 1) AS first_prompt
         FROM conversations c
         WHERE c.organization_id = ? AND (? = 'admin' OR c.owner_id = ?) ORDER BY c.updated_at DESC LIMIT 20`,
      ).bind(user.organizationId, user.role, user.id).all(),
      DB.prepare(
        `SELECT s.id, s.name, s.purpose, s.visibility, s.status, s.lifecycle, s.owner_id, u.name AS creator,
                sv.version, sv.definition_json
         FROM skills s JOIN users u ON u.id = s.owner_id
         JOIN skill_versions sv ON sv.skill_id = s.id
         WHERE s.organization_id = ? AND s.status = 'active'
           AND (s.owner_id = ? OR s.visibility = 'organization')
           AND sv.version = (SELECT max(version) FROM skill_versions WHERE skill_id = s.id)
         ORDER BY s.updated_at DESC`,
      ).bind(user.organizationId, user.id).all(),
      user.role === "admin"
        ? DB.prepare(
          `SELECT id, client_id, project_id, scope, category, statement, confidence, evidence_json, source_date, status, updated_at
           FROM memories WHERE organization_id = ? AND status = 'confirmed'
           ORDER BY updated_at DESC LIMIT 50`,
        ).bind(user.organizationId).all()
        : DB.prepare(
          `SELECT DISTINCT m.id, m.client_id, m.project_id, m.scope, m.category, m.statement, m.confidence, m.evidence_json,
                  m.source_date, m.status, m.updated_at
           FROM memories m
           LEFT JOIN project_members pm
             ON pm.user_id = ? AND (pm.project_id = m.project_id OR (
               m.scope = 'account' AND pm.project_id IN (SELECT id FROM projects WHERE client_id = m.client_id)
             ))
           WHERE m.organization_id = ? AND m.status = 'confirmed'
             AND (m.scope = 'company' OR pm.user_id IS NOT NULL)
           ORDER BY m.updated_at DESC LIMIT 50`,
        ).bind(user.id, user.organizationId).all(),
      DB.prepare(
        `SELECT category, sum(total_tokens) AS total, date(created_at) AS day
         FROM model_calls WHERE user_id = ? GROUP BY category, date(created_at)`,
      ).bind(user.id).all(),
      user.role === "admin"
        ? DB.prepare(
          `SELECT u.id, u.name, u.email, u.role,
                  coalesce(mc.tokens, 0) AS tokens,
                  coalesce(sc.skills, 0) AS skills
           FROM users u
           LEFT JOIN (SELECT user_id, sum(total_tokens) AS tokens FROM model_calls GROUP BY user_id) mc ON mc.user_id = u.id
           LEFT JOIN (SELECT owner_id, count(*) AS skills FROM skills GROUP BY owner_id) sc ON sc.owner_id = u.id
           WHERE u.organization_id = ? ORDER BY u.name`,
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
      csrfToken,
    });
  } catch (error) {
    return error instanceof Response ? error : Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
