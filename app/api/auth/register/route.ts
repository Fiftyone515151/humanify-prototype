import { createSession } from "../../../../lib/auth";
import { hashPassword } from "../../../../lib/password";
import { id, nowIso, runtimeEnv } from "../../../../lib/runtime";
import { getOrCreateCsrfToken, protectPublicMutation } from "../../../../lib/security";

/** Email + password registration. Creates an unbound user (no organization yet)
 *  and a session; the client then goes through onboarding. */
export async function POST(request: Request) {
  try {
    await protectPublicMutation(request, "auth.register", 5);
    const input = await request.json() as { email?: string; password?: string; firstName?: string; lastName?: string; preferredName?: string };
    const email = input.email?.trim().toLowerCase() || "";
    const password = input.password || "";
    const firstName = input.firstName?.trim() || "";
    const lastName = input.lastName?.trim() || "";
    const preferredName = input.preferredName?.trim() || "";
    if (!email.includes("@") || email.length > 200) return Response.json({ error: "Enter a valid email address." }, { status: 400 });
    if (password.length < 8 || password.length > 256) return Response.json({ error: "Password must be 8 to 256 characters." }, { status: 400 });
    if (!firstName || !lastName) return Response.json({ error: "Enter your first and last name." }, { status: 400 });
    if (firstName.length > 80 || lastName.length > 80 || preferredName.length > 120) {
      return Response.json({ error: "Name fields are too long." }, { status: 400 });
    }
    // Display name is the preferred name when given, otherwise the full name.
    const name = (preferredName || `${firstName} ${lastName}`).slice(0, 120);

    const { DB } = runtimeEnv();
    const existing = await DB.prepare("SELECT id FROM users WHERE lower(email) = lower(?)").bind(email).first();
    if (existing) return Response.json({ error: "An account with this email already exists. Please log in." }, { status: 409 });
    const invite = await DB.prepare(
      `SELECT id, organization_id, role FROM invites
       WHERE lower(email) = lower(?) AND accepted_at IS NULL
       ORDER BY created_at DESC LIMIT 1`,
    ).bind(email).first<Record<string, string>>();

    const userId = id("user");
    const timestamp = nowIso();
    const passwordHash = await hashPassword(password);
    const organizationId = invite?.organization_id || null;
    const role = invite?.role || "admin";
    const statements = [DB.prepare(
      "INSERT INTO users (id, organization_id, email, name, first_name, last_name, preferred_name, role, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).bind(userId, organizationId, email, name, firstName, lastName, preferredName || null, role, passwordHash, timestamp, timestamp)];
    if (invite) {
      statements.push(DB.prepare("UPDATE invites SET accepted_at = ?, updated_at = ? WHERE id = ? AND accepted_at IS NULL")
        .bind(timestamp, timestamp, invite.id));
    }
    await DB.batch(statements);
    await createSession(userId);
    const csrfToken = await getOrCreateCsrfToken();
    return Response.json({ user: { id: userId, email, name, role, organizationId: organizationId || "" }, needsOnboarding: !organizationId, csrfToken }, { status: 201 });
  } catch (error) {
    return error instanceof Response ? error : Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
