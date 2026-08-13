import { z } from "zod";

export const ClarificationSchema = z.object({
  summary: z.string().min(1),
  questions: z.array(z.object({
    id: z.string().min(1),
    question: z.string().min(1),
    options: z.array(z.object({
      id: z.string().min(1),
      label: z.string().min(1),
      description: z.string().optional(),
    })).min(2).max(5),
  })).min(2).max(4),
});

export const SkillSchema = z.object({
  name: z.string().min(2),
  purpose: z.string().min(8),
  whenToUse: z.array(z.string()),
  inputs: z.array(z.object({ name: z.string(), type: z.enum(["text", "file", "choice"]), required: z.boolean() })),
  clarificationQuestions: z.array(z.string()),
  steps: z.array(z.string()),
  contextRequirements: z.array(z.string()),
  approvalPoints: z.array(z.string()),
  outputContract: z.array(z.string()),
  qualityChecks: z.array(z.string()),
});

export const MemorySchema = z.object({
  scope: z.enum(["company", "account", "project"]),
  category: z.string(),
  statement: z.string().min(5),
  evidence: z.object({ type: z.enum(["message", "source"]), id: z.string(), locator: z.string(), quote: z.string() }),
  sourceDate: z.string().nullable(),
  confidence: z.number().min(0).max(100),
  supersedesId: z.string().nullable(),
});

export const ReflectionSchema = z.object({
  skillRecommended: z.boolean(),
  skillReason: z.string(),
  skill: SkillSchema.nullable(),
  memories: z.array(MemorySchema),
});

// The reflection model frequently returns near-miss shapes (objects where strings
// are expected, free-form input types). Normalize before parsing so one stray field
// doesn't fail the whole finish operation — a malformed skill degrades to null and
// malformed memories are dropped individually instead of rejecting the reflection.
function reflectionString(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    for (const key of ["question", "text", "label", "value", "statement", "description", "name"]) {
      if (typeof record[key] === "string" && record[key]) return record[key] as string;
    }
  }
  return value == null ? "" : String(value);
}

function reflectionStringArray(value: unknown): string[] {
  return (Array.isArray(value) ? value : []).map(reflectionString).filter(Boolean);
}

const INPUT_TYPE_ALIASES: Record<string, "text" | "file" | "choice"> = {
  text: "text", string: "text", textarea: "text", number: "text", date: "text",
  file: "file", document: "file", upload: "file", attachment: "file", files: "file",
  choice: "choice", select: "choice", option: "choice", options: "choice", enum: "choice", boolean: "choice",
};

export function normalizeReflection(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const value: Record<string, any> = { ...(raw as Record<string, any>) };
  if (value.skill && typeof value.skill === "object") {
    const skill: Record<string, any> = { ...value.skill };
    for (const key of ["whenToUse", "clarificationQuestions", "steps", "contextRequirements", "approvalPoints", "outputContract", "qualityChecks"]) {
      skill[key] = reflectionStringArray(skill[key]);
    }
    skill.inputs = (Array.isArray(skill.inputs) ? skill.inputs : [])
      .map((input: any) => ({
        name: reflectionString(input?.name),
        type: INPUT_TYPE_ALIASES[String(input?.type || "").toLowerCase()] || "text",
        required: Boolean(input?.required),
      }))
      .filter((input: { name: string }) => input.name);
    if (SkillSchema.safeParse(skill).success) {
      value.skill = skill;
    } else {
      value.skill = null;
      value.skillRecommended = false;
      if (typeof value.skillReason !== "string" || !value.skillReason) value.skillReason = "The drafted Skill did not pass validation.";
    }
  }
  value.memories = (Array.isArray(value.memories) ? value.memories : [])
    .map((memory: any) => ({
      ...memory,
      confidence: Number(memory?.confidence),
      sourceDate: memory?.sourceDate ?? null,
      supersedesId: memory?.supersedesId ?? null,
    }))
    .filter((memory: unknown) => MemorySchema.safeParse(memory).success);
  return value;
}

export const ValidationSchema = z.object({
  checks: z.array(z.object({
    id: z.string().min(1),
    passed: z.boolean(),
    score: z.number().min(0).max(100),
    evidence: z.string().optional(),
  })),
  overallScore: z.number().min(0).max(100),
  passed: z.boolean(),
  summary: z.string(),
});

export const SlideDeckSchema = z.object({
  title: z.string().min(1).max(200),
  subtitle: z.string().max(200).optional(),
  theme: z.enum(["minimal", "corporate", "midnight", "slate", "warm", "forest"]),
  slides: z.array(z.object({
    layout: z.enum(["cover", "agenda", "section", "bullets", "two-column", "comparison", "metrics", "quote", "closing"]),
    kicker: z.string().max(60).optional(),
    heading: z.string().min(1).max(200),
    subheading: z.string().max(300).optional(),
    bullets: z.array(z.string().max(300)).max(8).optional(),
    columns: z.array(z.object({
      heading: z.string().max(120).optional(),
      bullets: z.array(z.string().max(300)).max(8),
    })).max(3).optional(),
    metrics: z.array(z.object({
      value: z.string().max(40),
      label: z.string().max(120),
      caption: z.string().max(160).optional(),
    })).max(4).optional(),
    body: z.string().max(1000).optional(),
    notes: z.string().max(1200).optional(),
  })).min(1).max(30),
});
