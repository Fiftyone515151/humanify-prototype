/**
 * Pure Skill-validation logic (backend-specs 07 §7, WF-004). Kept free of any
 * Cloudflare binding import so it is unit-testable in plain Node.
 */

export function normalizeText(value: string) {
  return (value || "").trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * REQ-011 / 07 §6: the input fingerprint is a stable hash of the normalized
 * first user message, the task scope, and the set of source files. It contains
 * no user or client identifiers so the same inputs always fingerprint alike and
 * a genuinely different second task fingerprints differently.
 *
 * v1 uses filename+bytes as the source signal because the transitional schema
 * does not persist per-source content hashes; swap in the content hash once the
 * canonical `sources.sha256` column exists.
 */
export async function computeInputFingerprint(parts: {
  scope: string;
  firstUserMessage: string;
  sources: Array<{ filename: string; bytes: number }>;
}) {
  const sourceKey = parts.sources
    .map((source) => `${source.filename.toLowerCase()}:${source.bytes}`)
    .sort()
    .join("|");
  const material = `${parts.scope}\n${normalizeText(parts.firstUserMessage)}\n${sourceKey}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(material));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export type DeterministicCheck = { id: string; required: boolean; passed: boolean; detail: string };

/** Computable structural checks on the produced deliverable — no model involved. */
export function runDeterministicChecks(output: string): DeterministicCheck[] {
  const trimmed = (output || "").trim();
  const hasStructure = /(^|\n)\s*(#{1,6}\s|[-*]\s|\d+\.\s)/.test(trimmed);
  return [
    { id: "has_output", required: true, passed: trimmed.length > 0, detail: "Produced a non-empty deliverable." },
    { id: "min_length", required: true, passed: trimmed.length >= 150, detail: "Deliverable has enough substance (>= 150 chars)." },
    { id: "has_structure", required: true, passed: hasStructure, detail: "Deliverable uses headings, bullets, or numbered steps." },
  ];
}

export type JudgeResult = {
  overallScore: number;
  passed: boolean;
  checks: Array<{ id: string; passed: boolean; score: number }>;
};

export type ValidationDecision = {
  passed: boolean;
  score: number;
  requiredPassed: boolean;
  checks: Array<{ id: string; kind: "deterministic" | "judge"; passed: boolean; required?: boolean; score?: number }>;
};

/**
 * WF-004 §4: the server — never the model — decides `passed`. A run passes only
 * if every required deterministic check passes, no judge check fails a hard
 * quality boundary, and the judge's overall score is at least 80.
 */
export function decideValidation(deterministic: DeterministicCheck[], judge: JudgeResult): ValidationDecision {
  const requiredPassed = deterministic.filter((check) => check.required).every((check) => check.passed);
  const hardJudgeFail = judge.checks.some((check) => !check.passed);
  const passed = requiredPassed && !hardJudgeFail && judge.overallScore >= 80;
  return {
    passed,
    score: judge.overallScore,
    requiredPassed,
    checks: [
      ...deterministic.map((check) => ({ id: check.id, kind: "deterministic" as const, passed: check.passed, required: check.required })),
      ...judge.checks.map((check) => ({ id: check.id, kind: "judge" as const, passed: check.passed, score: check.score })),
    ],
  };
}
