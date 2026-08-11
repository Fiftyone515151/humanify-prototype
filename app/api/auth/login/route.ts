import { createSession } from "../../../../lib/auth";
import { verifyPassword } from "../../../../lib/password";
import { claimPendingInvite } from "../../../../lib/invites";
import { runtimeEnv } from "../../../../lib/runtime";
import { getOrCreateCsrfToken, protectPublicMutation } from "../../../../lib/security";

/** Email + password login. Reports needsOnboarding when the account has no
 *  organization bound yet. */
export async function POST(request: Request) {
  try {
    await protectPublicMutation(request, "auth.login", 10);
    const input = await request.json() as { email?: string; password?: string };
    const email = input.email?.trim().toLowerCase() || "";
    const password = input.password || "";
    if (email.length > 200 || password.length > 256) {
      return Response.json({ error: "Incorrect email or password." }, { status: 401 });
    }

    const { DB } = runtimeEnv();
    const row = await DB.prepare(
      "SELECT id, organization_id, email, name, role, password_hash FROM users WHERE lower(email) = lower(?)",
    ).bind(email).first<Record<string, any>>();
    const ok = row?.password_hash ? await verifyPassword(password, row.password_hash) : false;
    if (!row || !ok) return Response.json({ error: "Incorrect email or password." }, { status: 401 });

    const invite = !row.organization_id ? await claimPendingInvite(DB, row.id, row.email) : null;
    const organizationId = invite?.organizationId || row.organization_id || "";
    const role = invite?.role || row.role;
    await createSession(row.id);
    const csrfToken = await getOrCreateCsrfToken();
    return Response.json({
      user: { id: row.id, email: row.email, name: row.name, role, organizationId },
      needsOnboarding: !organizationId,
      csrfToken,
    });
  } catch (error) {
    return error instanceof Response ? error : Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
