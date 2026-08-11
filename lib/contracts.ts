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
