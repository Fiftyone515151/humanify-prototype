import { createRemoteJWKSet, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { claimPendingInvite } from "../../../../../lib/invites";
import { id, nowIso, runtimeEnv, sha256 } from "../../../../../lib/runtime";

const GOOGLE_JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

export async function GET(request: Request) {
  const { DB, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, BOOTSTRAP_ADMIN_EMAIL } = runtimeEnv();
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) return Response.json({ error: "Google sign-in is not configured." }, { status: 503 });
  const url = new URL(request.url);
  const cookieStore = await cookies();
  const state = cookieStore.get("humanify_oauth_state")?.value;
  const nonce = cookieStore.get("humanify_oauth_nonce")?.value;
  const verifier = cookieStore.get("humanify_oauth_verifier")?.value;
  if (!state || !nonce || !verifier || url.searchParams.get("state") !== state) {
    return Response.json({ error: "The sign-in request expired or could not be verified." }, { status: 400 });
  }
  const code = url.searchParams.get("code");
  if (!code) return Response.json({ error: "Google did not return an authorization code." }, { status: 400 });
  const origin = runtimeEnv().APP_ORIGIN || url.origin;
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    signal: AbortSignal.timeout(30_000),
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: GOOGLE_CLIENT_ID,
      client_secret: GOOGLE_CLIENT_SECRET,
      redirect_uri: `${origin}/api/auth/google/callback`,
      grant_type: "authorization_code",
      code_verifier: verifier,
    }),
  });
  if (!tokenResponse.ok) return Response.json({ error: "Google sign-in could not be completed." }, { status: 401 });
  const tokens = await tokenResponse.json() as { id_token: string };
  const verified = await jwtVerify(tokens.id_token, GOOGLE_JWKS, {
    issuer: ["https://accounts.google.com", "accounts.google.com"],
    audience: GOOGLE_CLIENT_ID,
  });
  if (verified.payload.nonce !== nonce || verified.payload.email_verified !== true || !verified.payload.email) {
    return Response.json({ error: "The Google identity could not be verified." }, { status: 401 });
  }
  const email = String(verified.payload.email).toLowerCase();
  const timestamp = nowIso();
  let organizationId = "org_humanify";
  let role: "employee" | "admin" = "employee";
  const existing = await DB.prepare("SELECT id, organization_id, role FROM users WHERE lower(email) = lower(?)").bind(email).first<Record<string, string>>();
  let userId = existing?.id;
  if (existing) {
    organizationId = existing.organization_id || "";
    role = existing.role as typeof role;
    if (!organizationId) {
      const invite = await claimPendingInvite(DB, existing.id, email);
      organizationId = invite?.organizationId || "";
      role = invite?.role || role;
    }
  } else {
    const invite = await DB.prepare(
      "SELECT id, organization_id, role FROM invites WHERE lower(email) = lower(?) AND accepted_at IS NULL ORDER BY created_at DESC LIMIT 1",
    ).bind(email).first<Record<string, string>>();
    const isBootstrap = BOOTSTRAP_ADMIN_EMAIL?.toLowerCase() === email;
    if (!invite && !isBootstrap) return Response.redirect(`${origin}/?auth=not-invited`);
    organizationId = invite?.organization_id || organizationId;
    role = isBootstrap ? "admin" : invite!.role as typeof role;
    userId = id("user");
    await DB.batch([
      DB.prepare(
        `INSERT OR IGNORE INTO organizations (id, name, created_at, updated_at) VALUES (?, 'Humanify Pilot', ?, ?)`,
      ).bind(organizationId, timestamp, timestamp),
      DB.prepare(
        `INSERT INTO users (id, organization_id, email, name, role, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).bind(userId, organizationId, email, String(verified.payload.name || email), role, timestamp, timestamp),
      DB.prepare("UPDATE invites SET accepted_at = ?, updated_at = ? WHERE id = ? AND accepted_at IS NULL")
        .bind(timestamp, timestamp, invite?.id || ""),
    ]);
  }
  const sessionToken = randomToken();
  const sessionHash = await sha256(sessionToken);
  const sessionId = id("session");
  const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  await DB.prepare("INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(sessionId, userId, sessionHash, expires.toISOString(), timestamp).run();
  cookieStore.set("humanify_session", sessionToken, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    expires,
    path: "/",
  });
  for (const key of ["humanify_oauth_state", "humanify_oauth_nonce", "humanify_oauth_verifier"]) cookieStore.delete(key);
  return Response.redirect(origin);
}

function randomToken(bytes = 32) {
  const values = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...values)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
