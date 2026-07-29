import { requireAdmin } from "../../../../lib/auth";
import { audit, id, nowIso, runtimeEnv } from "../../../../lib/runtime";

export async function POST(request: Request) {
  try {
    const admin = await requireAdmin();
    const input = await request.json() as { email?: string; role?: "employee" | "admin" };
    const email = input.email?.trim().toLowerCase();
    if (!email || !email.includes("@")) return Response.json({ error: "Enter a valid email address." }, { status: 400 });
    const role = input.role === "admin" ? "admin" : "employee";
    const { DB } = runtimeEnv();
    const inviteId = id("invite");
    const timestamp = nowIso();
    await DB.prepare(
      `INSERT INTO invites (id, organization_id, email, role, invited_by, accepted_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, NULL, ?, ?)
       ON CONFLICT(organization_id, email) DO UPDATE SET role = excluded.role, invited_by = excluded.invited_by, updated_at = excluded.updated_at`,
    ).bind(inviteId, admin.organizationId, email, role, admin.id, timestamp, timestamp).run();
    await audit(DB, admin.organizationId, admin.id, "invite.created", "invite", inviteId, { email, role });
    return Response.json({ id: inviteId, email, role }, { status: 201 });
  } catch (error) {
    return error instanceof Response ? error : Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
