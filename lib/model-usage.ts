export type ModelPurpose = "chat" | "clarification" | "reflection" | "skill_generate" | "skill_validate";

export function classifyModelCallCategory(input: { skillRunId?: unknown; purpose: ModelPurpose }) {
  return input.skillRunId || input.purpose === "skill_generate" || input.purpose === "skill_validate" ? "skills" : "chats";
}
