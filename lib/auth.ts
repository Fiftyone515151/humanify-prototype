import { cookies, headers } from "next/headers";
import { ensureDevelopmentSeed, ensureSyntheticDemo, id, nowIso, runtimeEnv, sha256 } from "./runtime";

export type CurrentUser = {
  id: string;
  organizationId: string;
  email: string;
  name: string;
  role: "employee" | "admin";
};

export async function getCurrentUser(): Promise<CurrentUser | null> {
  const { DB } = runtimeEnv();
  const cookieStore = await cookies();
  const sessionToken = cookieStore.get("humanify_session")?.value;

  if (sessionToken) {
    const hash = await sha256(sessionToken);
    const row = await DB.prepare(
      `SELECT u.id, u.organization_id, u.email, u.name, u.role
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`,
    ).bind(hash, nowIso()).first<Record<string, string>>();
    if (row) return mapUser(row);
  }

  const requestHeaders = await headers();
  const forwardedEmail = requestHeaders.get("oai-authenticated-user-email");
  if (forwardedEmail) {
    let row = await DB.prepare(
      "SELECT id, organization_id, email, name, role FROM users WHERE lower(email) = lower(?)",
    ).bind(forwardedEmail).first<Record<string, string>>();
    if (!row) {
      const count = await DB.prepare("SELECT count(*) AS count FROM users").first<{ count: number }>();
      if ((count?.count || 0) === 0) {
        const timestamp = nowIso();
        const userId = id("user");
        const organizationId = "org_humanify";
        const encodedName = requestHeaders.get("oai-authenticated-user-full-name");
        const displayName = encodedName ? safeDecode(encodedName) : forwardedEmail;
        await DB.batch([
          DB.prepare("INSERT OR IGNORE INTO organizations (id, name, created_at, updated_at) VALUES (?, 'Humanify Pilot', ?, ?)")
            .bind(organizationId, timestamp, timestamp),
          DB.prepare(
            `INSERT INTO users (id, organization_id, email, name, role, created_at, updated_at)
             VALUES (?, ?, ?, ?, 'admin', ?, ?)`,
          ).bind(userId, organizationId, forwardedEmail.toLowerCase(), displayName, timestamp, timestamp),
        ]);
        await ensureSyntheticDemo(DB, organizationId, userId);
        row = { id: userId, organization_id: organizationId, email: forwardedEmail.toLowerCase(), name: displayName, role: "admin" };
      }
    }
    if (row) return mapUser(row);
  }

  if (process.env.NODE_ENV !== "production") {
    await ensureDevelopmentSeed(DB);
    return {
      id: "user_demo_admin",
      organizationId: "org_humanify",
      email: "yi@humanify.local",
      name: "Yi Wu",
      role: "admin",
    };
  }

  return null;
}

function safeDecode(value: string) {
  try { return decodeURIComponent(value); } catch { return value; }
}

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new Response("Authentication required", { status: 401 });
  return user;
}

export async function requireAdmin(): Promise<CurrentUser> {
  const user = await requireUser();
  if (user.role !== "admin") throw new Response("Admin access required", { status: 403 });
  return user;
}

export async function assertConversationAccess(conversationId: string, user: CurrentUser) {
  const { DB } = runtimeEnv();
  const row = await DB.prepare(
    `SELECT c.*, cl.name AS client_name, p.name AS project_name,
            CASE WHEN pm.user_id IS NULL THEN 0 ELSE 1 END AS is_member
     FROM conversations c
     LEFT JOIN clients cl ON cl.id = c.client_id
     LEFT JOIN projects p ON p.id = c.project_id
     LEFT JOIN project_members pm ON pm.project_id = c.project_id AND pm.user_id = ?
     WHERE c.id = ? AND c.organization_id = ?`,
  ).bind(user.id, conversationId, user.organizationId).first<Record<string, unknown>>();
  if (!row || (user.role !== "admin" && row.owner_id !== user.id && row.scope === "client" && !row.is_member)) {
    throw new Response("Conversation not found", { status: 404 });
  }
  return row;
}

function mapUser(row: Record<string, string>): CurrentUser {
  return {
    id: row.id,
    organizationId: row.organization_id,
    email: row.email,
    name: row.name,
    role: row.role as CurrentUser["role"],
  };
}
