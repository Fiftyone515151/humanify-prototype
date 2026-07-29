export function sanitizeSkill(value: Record<string, unknown>, context: { client_name?: unknown; project_name?: unknown }) {
  const forbidden = [context.client_name, context.project_name].filter(Boolean).map(String);
  const scrub = (input: unknown): unknown => {
    if (typeof input === "string") return forbidden.reduce((text, term) => text.replaceAll(term, "[authorized client]"), input);
    if (Array.isArray(input)) return input.map(scrub);
    if (input && typeof input === "object") return Object.fromEntries(Object.entries(input).map(([key, item]) => [key, scrub(item)]));
    return input;
  };
  return scrub(value) as Record<string, unknown>;
}

export function renderSkillMarkdown(skill: Record<string, any>) {
  const list = (items: unknown[]) => (items || []).map((item) => `- ${typeof item === "string" ? item : JSON.stringify(item)}`).join("\n");
  return `# ${skill.name}\n\n${skill.purpose}\n\n## When to use\n${list(skill.whenToUse)}\n\n## Inputs\n${list(skill.inputs)}\n\n## Clarification questions\n${list(skill.clarificationQuestions)}\n\n## Workflow\n${(skill.steps || []).map((item: string, index: number) => `${index + 1}. ${item}`).join("\n")}\n\n## Context requirements\n${list(skill.contextRequirements)}\n\n## Human approval points\n${list(skill.approvalPoints)}\n\n## Output contract\n${list(skill.outputContract)}\n\n## Quality checks\n${list(skill.qualityChecks)}\n`;
}
