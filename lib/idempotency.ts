import type { CurrentUser } from "./auth";
import { decideIdempotency, isValidIdempotencyKey } from "./idempotency-policy";
import { id as makeId, nowIso, runtimeEnv, sha256 } from "./runtime";

const TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Wraps a mutating handler so that a client retry carrying the same
 * `Idempotency-Key` returns the original result instead of producing a second
 * business object (REL-001). Requests without a key run normally, so existing
 * clients keep working while the frontend adopts keys incrementally.
 *
 * The handler returns a JSON Response; its status + body are cached on success
 * and replayed on retry. A failing handler removes its claim so the client may
 * retry cleanly. Streaming routes are intentionally not wrapped.
 */
export async function withIdempotency(
  request: Request,
  user: CurrentUser,
  routeKey: string,
  handler: () => Promise<Response>,
): Promise<Response> {
  const key = request.headers.get("idempotency-key")?.trim();
  if (!key) return handler();
  if (!isValidIdempotencyKey(key)) {
    return Response.json({ error: "Invalid Idempotency-Key.", code: "VALIDATION_ERROR" }, { status: 400 });
  }

  const { DB } = runtimeEnv();
  // Hash includes the body so the same key with a different request is a
  // conflict, not a wrong replay (03 §1). clone() leaves the body intact for the
  // handler to read.
  const bodyText = await request.clone().text().catch(() => "");
  const requestHash = await sha256(`${request.method} ${new URL(request.url).pathname}\n${bodyText}`);
  const now = nowIso();
  const recordId = makeId("idem");

  // Expired keys must be reusable. Without this cleanup an old completed or
  // crashed processing record would block the same client key forever.
  await DB.prepare(
    `DELETE FROM idempotency_records
     WHERE organization_id = ? AND actor_id = ? AND route_key = ? AND idempotency_key = ? AND expires_at <= ?`,
  ).bind(user.organizationId, user.id, routeKey, key, now).run();

  // Claim the key. The unique index makes concurrent claims race-safe: the loser
  // fails to insert and reads the winner's record.
  let claimed = false;
  try {
    await DB.prepare(
      `INSERT INTO idempotency_records
        (id, organization_id, actor_id, route_key, idempotency_key, request_hash, status, created_at, updated_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, 'processing', ?, ?, ?)`,
    ).bind(recordId, user.organizationId, user.id, routeKey, key, requestHash, now, now, new Date(Date.now() + TTL_MS).toISOString()).run();
    claimed = true;
  } catch {
    claimed = false;
  }

  if (!claimed) {
    const existing = await DB.prepare(
      "SELECT status, request_hash, response_status, response_json FROM idempotency_records WHERE organization_id = ? AND actor_id = ? AND route_key = ? AND idempotency_key = ?",
    ).bind(user.organizationId, user.id, routeKey, key).first<Record<string, any>>();
    const decision = decideIdempotency(existing ? { status: existing.status, request_hash: existing.request_hash } : null, requestHash);
    if (decision.action === "conflict") {
      return Response.json({ error: "Idempotency-Key was reused with a different request.", code: "IDEMPOTENCY_CONFLICT" }, { status: 409 });
    }
    if (decision.action === "in_progress") {
      return Response.json({ error: "A request with this Idempotency-Key is already in progress.", code: "IDEMPOTENCY_IN_PROGRESS" }, { status: 409 });
    }
    if (decision.action === "replay") {
      return new Response(existing!.response_json ?? "null", {
        status: existing!.response_status || 200,
        headers: { "Content-Type": "application/json; charset=utf-8", "Idempotency-Replayed": "true" },
      });
    }
    // The record can vanish between insert-fail and read. Running without a
    // claim would defeat duplicate protection, so make the caller retry.
    return Response.json({ error: "Unable to claim Idempotency-Key; retry the request.", code: "IDEMPOTENCY_RETRY" }, { status: 409 });
  }

  try {
    const response = await handler();
    if (claimed) {
      const body = await response.clone().text();
      await DB.prepare("UPDATE idempotency_records SET status = 'completed', response_status = ?, response_json = ?, updated_at = ? WHERE id = ?")
        .bind(response.status, body, nowIso(), recordId).run();
    }
    return response;
  } catch (error) {
    if (claimed) await DB.prepare("DELETE FROM idempotency_records WHERE id = ?").bind(recordId).run();
    throw error;
  }
}
