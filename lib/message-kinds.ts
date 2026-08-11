/** Stable prefixes for structured assistant messages persisted in `messages`. */
export const CLARIFICATION_PREFIX = "__HUMANIFY_CLARIFICATION__\n";
export const DECK_PREFIX = "__HUMANIFY_DECK__\n";

export function isDeliverableMessage(content: unknown) {
  const value = String(content || "");
  return !value.startsWith(CLARIFICATION_PREFIX) && !value.startsWith(DECK_PREFIX);
}
