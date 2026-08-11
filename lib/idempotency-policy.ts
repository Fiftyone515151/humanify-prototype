/**
 * Pure idempotency decision logic (backend-specs REL-001, 03 §1). No Cloudflare
 * binding import, so it is unit-testable in plain Node.
 */

export function isValidIdempotencyKey(key: string) {
  // 1..128 printable ASCII characters.
  return key.length >= 1 && key.length <= 128 && /^[\x20-\x7E]+$/.test(key);
}

export type ExistingRecord = { status: string; request_hash: string } | null;

export type IdempotencyDecision =
  | { action: "replay" }
  | { action: "conflict" }
  | { action: "in_progress" }
  | { action: "proceed" };

/**
 * Given the record that already exists for (org, actor, routeKey, key) — or null
 * if the caller just claimed it — decide what to do:
 *  - different request under the same key  → conflict (409)
 *  - a completed record                    → replay the stored response
 *  - a still-processing record             → in_progress (409)
 *  - nothing yet                           → proceed to run the handler
 */
export function decideIdempotency(existing: ExistingRecord, currentHash: string): IdempotencyDecision {
  if (!existing) return { action: "proceed" };
  if (existing.request_hash !== currentHash) return { action: "conflict" };
  if (existing.status === "completed") return { action: "replay" };
  return { action: "in_progress" };
}
