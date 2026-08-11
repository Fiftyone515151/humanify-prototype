import { requireUser } from "../../../../lib/auth";
import { canReadConversation } from "../../../../lib/policy";
import { runtimeEnv } from "../../../../lib/runtime";

/**
 * API-007 (minimal v1): read a long-running operation's status so the client can
 * recover progress after a refresh. v1 operations are Finish operations; the set
 * grows as more actions become async (Workflows). Authorized via the underlying
 * conversation (owner/member/admin), returning 404 to non-authorized callers.
 */
export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const { DB } = runtimeEnv();
    const row = await DB.prepare(
      `SELECT fo.id, fo.status, fo.error, fo.conversation_id,
              c.owner_id, c.scope, c.organization_id,
              CASE WHEN pm.user_id IS NULL THEN 0 ELSE 1 END AS is_member
       FROM finish_operations fo
       JOIN conversations c ON c.id = fo.conversation_id
       LEFT JOIN project_members pm ON pm.project_id = c.project_id AND pm.user_id = ?
       WHERE fo.id = ? AND c.organization_id = ?`,
    ).bind(user.id, id, user.organizationId).first<{
      id: string; status: string; error: string | null; conversation_id: string;
      owner_id: unknown; scope: unknown; is_member?: unknown;
    }>();
    if (!row || !canReadConversation(row, user)) return Response.json({ error: "Operation not found." }, { status: 404 });
    return Response.json({
      operationId: row.id,
      type: "finish_task",
      status: row.status,
      resource: { type: "conversation", id: row.conversation_id },
      error: row.error ? { message: String(row.error) } : null,
    });
  } catch (error) {
    return error instanceof Response ? error : Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
