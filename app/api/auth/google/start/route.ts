import { cookies } from "next/headers";
import { runtimeEnv } from "../../../../../lib/runtime";

export async function GET(request: Request) {
  const { GOOGLE_CLIENT_ID } = runtimeEnv();
  if (!GOOGLE_CLIENT_ID) return Response.json({ error: "Google sign-in is not configured." }, { status: 503 });
  const state = randomToken();
  const nonce = randomToken();
  const verifier = randomToken(64);
  const challengeBytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const challenge = base64url(new Uint8Array(challengeBytes));
  const origin = runtimeEnv().APP_ORIGIN || new URL(request.url).origin;
  const redirectUri = `${origin}/api/auth/google/callback`;
  const cookieStore = await cookies();
  const options = { httpOnly: true, secure: true, sameSite: "lax" as const, maxAge: 600, path: "/" };
  cookieStore.set("humanify_oauth_state", state, options);
  cookieStore.set("humanify_oauth_nonce", nonce, options);
  cookieStore.set("humanify_oauth_verifier", verifier, options);
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", GOOGLE_CLIENT_ID);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", state);
  url.searchParams.set("nonce", nonce);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("prompt", "select_account");
  return Response.redirect(url);
}

function randomToken(bytes = 32) {
  const values = crypto.getRandomValues(new Uint8Array(bytes));
  return base64url(values);
}

function base64url(values: Uint8Array) {
  return btoa(String.fromCharCode(...values)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

