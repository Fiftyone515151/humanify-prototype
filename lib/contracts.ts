import { z } from "zod";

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
