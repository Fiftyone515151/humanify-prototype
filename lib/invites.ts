import { nowIso } from "./runtime";

export type ClaimedInvite = { organizationId: string; role: "employee" | "admin" };

/** Attach an authenticated but unbound account to its newest pending invite. */
export async function claimPendingInvite(DB: D1Database, userId: string, email: string): Promise<ClaimedInvite | null> {
  const invite = await DB.prepare(
    `SELECT id, organization_id, role FROM invites
     WHERE lower(email) = lower(?) AND accepted_at IS NULL
     ORDER BY created_at DESC LIMIT 1`,
  ).bind(email).first<Record<string, string>>();
  if (!invite) return null;
  const timestamp = nowIso();
  const claimed = await DB.prepare(
    `UPDATE users SET organization_id = ?, role = ?, updated_at = ?
     WHERE id = ? AND organization_id IS NULL RETURNING id`,
  ).bind(invite.organization_id, invite.role, timestamp, userId).first();
  if (!claimed) return null;
  await DB.prepare("UPDATE invites SET accepted_at = ?, updated_at = ? WHERE id = ? AND accepted_at IS NULL")
    .bind(timestamp, timestamp, invite.id).run();
  return { organizationId: invite.organization_id, role: invite.role as ClaimedInvite["role"] };
}
