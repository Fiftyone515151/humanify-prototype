export function sanitizeSkill(value: Record<string, unknown>, context: { client_name?: unknown; project_name?: unknown }) {
  const forbidden = [context.client_name, context.project_name].filter(Boolean).map(String).sort((a, b) => b.length - a.length);
  const scrub = (input: unknown): unknown => {
    if (typeof input === "string") {
      let text = forbidden.reduce((result, term) => result.replace(new RegExp(escapeRegExp(term), "gi"), "[authorized client]"), input);
      text = text
        .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[email]")
        .replace(/\b(?:https?:\/\/|www\.)\S+/gi, "[url]")
        .replace(/\b(?:sk|api|key|token|secret)[-_][A-Za-z0-9_-]{12,}\b/gi, "[secret]")
        .replace(/(?:[$€£¥]\s?\d[\d,.]*|\b\d+(?:\.\d+)?\s?%)/g, "[variable result]")
        .replace(/\b(?:19|20)\d{2}[-/]\d{1,2}[-/]\d{1,2}\b/g, "[date input]")
        .replace(/\b\d{7,}\b/g, "[restricted identifier]");
      return text;
    }
    if (Array.isArray(input)) return input.map(scrub);
    if (input && typeof input === "object") return Object.fromEntries(Object.entries(input).map(([key, item]) => [key, scrub(item)]));
    return input;
  };
  return scrub(value) as Record<string, unknown>;
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Renders a bound Skill Version into an authoritative instruction block for the
 * execution prompt (backend-specs 07 §6, 05 §2 layer 3). The definition is the
 * organization's own authored method — already sanitized at save time — so it is
 * a *trusted* behavioural layer, distinct from untrusted user/source context.
 */
export function renderSkillContract(definition: Record<string, any>, version: number) {
  const list = (items: unknown[]) => (items || []).map((item) => `- ${typeof item === "string" ? item : JSON.stringify(item)}`).join("\n");
  const steps = (definition.steps || []).map((item: unknown, index: number) => `${index + 1}. ${typeof item === "string" ? item : JSON.stringify(item)}`).join("\n");
  return [
    `Skill: ${definition.name} (version ${version})`,
    definition.purpose ? `Purpose: ${definition.purpose}` : "",
    definition.inputs?.length ? `Required inputs:\n${list(definition.inputs)}` : "",
    steps ? `Procedure to follow in order:\n${steps}` : "",
    definition.outputContract?.length ? `Output contract (the result must satisfy these):\n${list(definition.outputContract)}` : "",
    definition.qualityChecks?.length ? `Quality checks to self-verify before finishing:\n${list(definition.qualityChecks)}` : "",
  ].filter(Boolean).join("\n\n");
}

export function renderSkillMarkdown(skill: Record<string, any>) {
  const list = (items: unknown[]) => (items || []).map((item) => `- ${typeof item === "string" ? item : JSON.stringify(item)}`).join("\n");
  return `# ${skill.name}\n\n${skill.purpose}\n\n## When to use\n${list(skill.whenToUse)}\n\n## Inputs\n${list(skill.inputs)}\n\n## Clarification questions\n${list(skill.clarificationQuestions)}\n\n## Workflow\n${(skill.steps || []).map((item: string, index: number) => `${index + 1}. ${item}`).join("\n")}\n\n## Context requirements\n${list(skill.contextRequirements)}\n\n## Human approval points\n${list(skill.approvalPoints)}\n\n## Output contract\n${list(skill.outputContract)}\n\n## Quality checks\n${list(skill.qualityChecks)}\n`;
}
