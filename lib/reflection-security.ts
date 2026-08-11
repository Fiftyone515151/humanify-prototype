export function filterEvidenceBackedMemories<T extends {
  evidence: { type: "message" | "source"; id: string; quote: string };
}>(memories: T[], transcript: string, sourceContext: string) {
  return memories.filter((memory) => {
    const quote = memory.evidence.quote.trim();
    if (quote.length < 12 || quote.length > 500) return false;
    const haystack = memory.evidence.type === "message" ? transcript : sourceContext;
    const idMarker = memory.evidence.type === "message"
      ? new RegExp(`\\[(?:user|assistant|system) ${escapeRegExp(memory.evidence.id)}\\]`)
      : new RegExp(`Source ${escapeRegExp(memory.evidence.id)}(?:\\s|\\()`);
    return idMarker.test(haystack) && haystack.includes(quote);
  });
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
