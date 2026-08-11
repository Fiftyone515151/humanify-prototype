import { cookies } from "next/headers";
import { runtimeEnv, sha256 } from "../../../../lib/runtime";
import { requireUser } from "../../../../lib/auth";
import { protectMutation } from "../../../../lib/security";

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    await protectMutation(request, user, "auth.logout", 10);
    const store = await cookies();
    const token = store.get("humanify_session")?.value;
    if (token) {
      await runtimeEnv().DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256(token)).run();
      store.delete("humanify_session");
    }
    return Response.redirect(new URL("/", request.url), 303);
  } catch (error) {
    return error instanceof Response ? error : Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
