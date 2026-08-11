import { cookies, headers } from "next/headers";
import { ensureDevelopmentSeed, id, nowIso, runtimeEnv, sha256 } from "./runtime";
import { canReadConversation, canWriteConversation } from "./policy";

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
  const forwardedEmail = trustedOaiEmail(requestHeaders);
  if (forwardedEmail) {
    let row = await DB.prepare(
      "SELECT id, organization_id, email, name, role FROM users WHERE lower(email) = lower(?)",
    ).bind(forwardedEmail).first<Record<string, string>>();
    if (!row) {
      const bootstrapEmail = runtimeEnv().BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
      if (bootstrapEmail && forwardedEmail.toLowerCase() === bootstrapEmail) {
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
        row = { id: userId, organization_id: organizationId, email: forwardedEmail.toLowerCase(), name: displayName, role: "admin" };
      }
    }
    if (row) return mapUser(row);
  }

  if (runtimeEnv().ALLOW_DEV_AUTH === "true") {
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
  ).bind(user.id, conversationId, user.organizationId).first<Record<string, unknown> & {
    owner_id: unknown;
    scope: unknown;
    is_member?: unknown;
    client_name?: unknown;
    project_name?: unknown;
  }>();
  if (!canReadConversation(row, user)) {
    throw new Response("Conversation not found", { status: 404 });
  }
  return row!;
}

export async function assertConversationWriteAccess(conversationId: string, user: CurrentUser) {
  const row = await assertConversationAccess(conversationId, user);
  if (!canWriteConversation(row, user)) throw new Response("Conversation not found", { status: 404 });
  return row;
}

export function trustedOaiEmail(requestHeaders: Headers) {
  const config = runtimeEnv();
  if (config.TRUST_OAI_AUTH_HEADERS !== "true" || !config.OAI_INGRESS_SECRET) return null;
  const suppliedSecret = requestHeaders.get("x-humanify-ingress-secret");
  if (!suppliedSecret || !constantTimeEqual(suppliedSecret, config.OAI_INGRESS_SECRET)) return null;
  const email = requestHeaders.get("oai-authenticated-user-email")?.trim();
  return email && email.includes("@") ? email : null;
}

function constantTimeEqual(left: string, right: string) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return difference === 0;
}

export async function createSession(userId: string) {
  const { DB, APP_ORIGIN } = runtimeEnv();
  const token = sessionToken();
  const hash = await sha256(token);
  const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  await DB.prepare("INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(id("session"), userId, hash, expires.toISOString(), nowIso()).run();
  const store = await cookies();
  store.set("humanify_session", token, {
    httpOnly: true,
    secure: !APP_ORIGIN?.startsWith("http://"),
    sameSite: "lax",
    expires,
    path: "/",
  });
}

function sessionToken() {
  const values = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...values)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function mapUser(row: Record<string, string>): CurrentUser {
  return {
    id: row.id,
    organizationId: row.organization_id || "",
    email: row.email,
    name: row.name,
    role: row.role as CurrentUser["role"],
  };
}
