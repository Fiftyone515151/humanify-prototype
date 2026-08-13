import assert from "node:assert/strict";
import { File } from "node:buffer";
import fs from "node:fs";
import test from "node:test";
import { ClarificationSchema, normalizeReflection, ReflectionSchema } from "../lib/contracts";
import { extractSource, validateUpload } from "../lib/files";
import { renderSkillMarkdown, sanitizeSkill } from "../lib/skills";

test("accepts and extracts the general text formats", async () => {
  const text = new File(["Audience: leadership\nGoal: approve the launch"], "brief.md", { type: "text/markdown" });
  validateUpload(text as unknown as globalThis.File);
  const result = await extractSource(text as unknown as globalThis.File);
  assert.match(result.text, /approve the launch/);
  assert.ok(result.evidence.length > 0);
});

test("extracts the synthetic PDF and XLSX fixtures", async () => {
  for (const [name, type] of [
    ["northstar-quarterly-report.pdf", "application/pdf"],
    ["northstar-financials.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  ]) {
    const bytes = fs.readFileSync(new URL(`../public/demo/${name}`, import.meta.url));
    const file = new File([bytes], name, { type });
    const result = await extractSource(file as unknown as globalThis.File);
    assert.ok(result.text.length > 100);
    assert.ok(result.evidence.length > 0);
  }
});

test("one reflection contract supports unrelated tasks", () => {
  for (const name of ["Financial Review", "Brand Brief", "Client Meeting Summary"]) {
    const parsed = ReflectionSchema.parse({
      skillRecommended: true,
      skillReason: "The workflow can be repeated with new inputs.",
      skill: {
        name,
        purpose: "Produce a useful work output from authorized context.",
        whenToUse: ["When the task repeats"],
        inputs: [{ name: "Source", type: "file", required: true }],
        clarificationQuestions: ["Who is the audience?"],
        steps: ["Review inputs", "Create output"],
        contextRequirements: [],
        approvalPoints: ["Human review"],
        outputContract: ["Markdown"],
        qualityChecks: ["Evidence is supported"],
      },
      memories: [],
    });
    assert.equal(parsed.skill?.name, name);
  }
});

test("reflection normalizer repairs the near-miss shapes the reasoning model returns", () => {
  // Exact production failure: clarificationQuestions as objects and a free-form input type.
  const parsed = ReflectionSchema.parse(normalizeReflection({
    skillRecommended: true,
    skillReason: "The workflow repeats.",
    skill: {
      name: "Meeting Recap",
      purpose: "Turn a client meeting into a structured recap.",
      whenToUse: ["After each client meeting"],
      inputs: [{ name: "Notes", type: "string", required: 1 }, { type: "file", required: true }],
      clarificationQuestions: [{ question: "Who is the audience?" }, { id: "q2", question: "How formal?" }],
      steps: ["Review notes", { text: "Draft the recap" }],
      contextRequirements: [],
      approvalPoints: ["Human review"],
      outputContract: ["Markdown"],
      qualityChecks: ["Actions have owners"],
    },
    memories: [
      { scope: "company", category: "tone", statement: "Recaps use a confident tone.", evidence: { type: "message", id: "m1", locator: "chat", quote: "confident tone" }, sourceDate: null, confidence: "80", supersedesId: null },
      { scope: "invalid-scope", category: "x", statement: "bad", evidence: {}, confidence: 10 },
    ],
  }));
  assert.equal(parsed.skill?.clarificationQuestions[0], "Who is the audience?");
  assert.equal(parsed.skill?.inputs.length, 1);
  assert.equal(parsed.skill?.inputs[0].type, "text");
  assert.equal(parsed.skill?.steps[1], "Draft the recap");
  assert.equal(parsed.memories.length, 1);
  assert.equal(parsed.memories[0].confidence, 80);
});

test("reflection normalizer nulls an unusable skill instead of failing the reflection", () => {
  const parsed = ReflectionSchema.parse(normalizeReflection({
    skillRecommended: true,
    skillReason: "",
    skill: { name: "X", purpose: "too short" },
    memories: [],
  }));
  assert.equal(parsed.skill, null);
  assert.equal(parsed.skillRecommended, false);
  assert.ok(parsed.skillReason.length > 0);
});

test("clarification contract requires useful questions with choices", () => {
  const parsed = ClarificationSchema.parse({
    summary: "A few choices will shape the output.",
    questions: [
      {
        id: "audience",
        question: "Who is the audience?",
        options: [{ id: "leaders", label: "Leadership" }, { id: "team", label: "Internal team" }],
      },
      {
        id: "depth",
        question: "How much detail is useful?",
        options: [{ id: "short", label: "Concise" }, { id: "deep", label: "Detailed" }],
      },
    ],
  });
  assert.equal(parsed.questions.length, 2);
  assert.equal(parsed.questions[0].options.length, 2);
});

test("Skill export removes client identity", () => {
  const sanitized = sanitizeSkill({
    name: "Northstar Capital Reporting",
    purpose: "Summarize the Northstar Advisory project.",
    steps: ["Read Northstar Capital files"],
  }, { client_name: "Northstar Capital", project_name: "Northstar Advisory" });
  const markdown = renderSkillMarkdown(sanitized);
  assert.doesNotMatch(markdown, /Northstar/);
  assert.match(markdown, /\[authorized client\]/);
});
