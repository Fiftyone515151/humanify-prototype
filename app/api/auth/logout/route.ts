import { cookies } from "next/headers";
import { runtimeEnv, sha256 } from "../../../../lib/runtime";

export async function POST(request: Request) {
  const store = await cookies();
  const token = store.get("humanify_session")?.value;
  if (token) {
    await runtimeEnv().DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256(token)).run();
    store.delete("humanify_session");
  }
  return Response.redirect(new URL("/", request.url), 303);
}

