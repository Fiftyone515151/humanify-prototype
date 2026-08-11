import { cookies } from "next/headers";
import type { CurrentUser } from "./auth";
import { nowIso, runtimeEnv } from "./runtime";

const CSRF_COOKIE = "humanify_csrf";

export async function getOrCreateCsrfToken() {
  const store = await cookies();
  let token = store.get(CSRF_COOKIE)?.value;
  if (!token) {
    token = randomToken();
    const secure = runtimeEnv().APP_ORIGIN?.startsWith("https://") !== false;
    store.set(CSRF_COOKIE, token, {
      httpOnly: false,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: 7 * 24 * 60 * 60,
    });
  }
  return token;
}

export async function protectMutation(request: Request, user: CurrentUser, route: string, limit = 60) {
  assertOrigin(request);
  await assertCsrf(request);
  await enforceRateLimit(user.organizationId, user.id, route, limit);
}

/** Origin + IP based protection for login/registration, before a user exists. */
export async function protectPublicMutation(request: Request, route: string, limit: number) {
  assertOrigin(request);
  const address = request.headers.get("cf-connecting-ip") || "local-development";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(address));
  const actorId = `anonymous_${[...new Uint8Array(digest)].map((part) => part.toString(16).padStart(2, "0")).join("").slice(0, 32)}`;
  await enforceRateLimit("public", actorId, route, limit);
}

export function assertOrigin(request: Request) {
  const configured = runtimeEnv().APP_ORIGIN;
  if (!configured) throw new Response("APP_ORIGIN is required for write requests.", { status: 503 });
  const origin = request.headers.get("origin");
  if (!origin || normalizeOrigin(origin) !== normalizeOrigin(configured)) {
    throw new Response("Cross-origin request rejected.", { status: 403 });
  }
}

async function assertCsrf(request: Request) {
  const store = await cookies();
  const cookieToken = store.get(CSRF_COOKIE)?.value;
  const headerToken = request.headers.get("x-csrf-token");
  if (!cookieToken || !headerToken || !constantTimeEqual(cookieToken, headerToken)) {
    throw new Response("CSRF validation failed.", { status: 403 });
  }
}

async function enforceRateLimit(organizationId: string, userId: string, route: string, limit: number) {
  const { DB } = runtimeEnv();
  const windowSeconds = 60;
  const now = Math.floor(Date.now() / 1000);
  const bucket = now - (now % windowSeconds);
  const key = `${organizationId}:${userId}:${route}:${bucket}`;
  const result = await DB.prepare(
    `INSERT INTO rate_limits (key, organization_id, user_id, route, window_started_at, count, updated_at)
     VALUES (?, ?, ?, ?, ?, 1, ?)
     ON CONFLICT(key) DO UPDATE SET count = count + 1, updated_at = excluded.updated_at
     RETURNING count`,
  ).bind(key, organizationId, userId, route, bucket, nowIso()).first<{ count: number }>();
  if ((result?.count || 1) > limit) {
    throw new Response("Too many requests. Try again shortly.", { status: 429, headers: { "Retry-After": "60" } });
  }
}

function normalizeOrigin(value: string) {
  try { return new URL(value).origin; } catch { return ""; }
}

function randomToken() {
  const values = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...values)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function constantTimeEqual(left: string, right: string) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return difference === 0;
}
