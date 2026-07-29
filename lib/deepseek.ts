import { id, nowIso, runtimeEnv } from "./runtime";
import type { CurrentUser } from "./auth";
import { ReflectionSchema } from "./contracts";

type Usage = {
  prompt_tokens?: number;
  prompt_cache_hit_tokens?: number;
  prompt_cache_miss_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
  completion_tokens_details?: { reasoning_tokens?: number };
};

export async function deepseekChat(args: {
  user: CurrentUser;
  conversation: Record<string, unknown>;
  messages: Array<{ role: string; content: string }>;
  context: string;
}) {
  const { DEEPSEEK_API_KEY } = runtimeEnv();
  const system = [
    "You are Humanify, a general enterprise AI work assistant.",
    "Complete the user's task in the user's language.",
    "Use supplied context only when relevant. Never invent a citation.",
    "Give practical, reusable work output in Markdown.",
    args.context ? `Authorized context:\n${args.context}` : "",
  ].filter(Boolean).join("\n\n");

  if (!DEEPSEEK_API_KEY) {
    const latest = args.messages.at(-1)?.content || "the task";
    const content = [
      "## Working draft",
      `I’ve reviewed the request: “${latest.slice(0, 180)}”.`,
      "",
      "### Recommended approach",
      "1. Clarify the intended outcome and audience.",
      "2. Ground the work in the supplied sources and authorized organizational context.",
      "3. Produce a concise deliverable with assumptions, evidence, and next actions.",
      "",
      "### Next actions",
      "- Review the draft and ask a follow-up for any section that needs more depth.",
      "- Click **Finish Task** when the result is useful so Humanify can identify reusable workflow and memory candidates.",
      "",
      "_Development mode: add `DEEPSEEK_API_KEY` to use the live model._",
    ].join("\n");
    const usage = estimateUsage(system + latest, content);
    await recordCall(args.user, args.conversation, "deepseek-v4-flash", "chat", usage, "development");
    return { content, usage };
  }

  const response = await fetch("https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${DEEPSEEK_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "deepseek-v4-flash",
      thinking: { type: "disabled" },
      stream: false,
      messages: [{ role: "system", content: system }, ...args.messages],
    }),
  });
  if (!response.ok) throw new Error(`DeepSeek chat failed (${response.status}).`);
  const result = await response.json() as Record<string, any>;
  const usage = result.usage || {};
  await recordCall(args.user, args.conversation, result.model || "deepseek-v4-flash", "chat", usage, "completed", result.id);
  return { content: result.choices?.[0]?.message?.content || "", usage };
}

export async function deepseekReflect(args: {
  user: CurrentUser;
  conversation: Record<string, unknown>;
  transcript: string;
  sourceContext: string;
  existingMemories: string;
}) {
  const { DEEPSEEK_API_KEY } = runtimeEnv();
  const scope = String(args.conversation.scope);
  const allowedScopes = scope === "internal" ? ["company"] : ["account", "project"];

  if (!DEEPSEEK_API_KEY) {
    const reflection = ReflectionSchema.parse({
      skillRecommended: true,
      skillReason: "The task contains a repeatable sequence of inputs, analysis, review, and output.",
      skill: {
        name: "Reusable Work Brief",
        purpose: "Turn source material and a clear objective into an evidence-based, review-ready deliverable.",
        whenToUse: ["A similar task needs to be completed from new source material"],
        inputs: [{ name: "Task objective", type: "text", required: true }, { name: "Source material", type: "file", required: false }],
        clarificationQuestions: ["Who is the audience?", "What decision should the output support?"],
        steps: ["Confirm the objective and audience", "Review authorized context and sources", "Create the deliverable", "Check evidence and assumptions"],
        contextRequirements: scope === "internal" ? ["Relevant company knowledge"] : ["Authorized account and project memory"],
        approvalPoints: ["Confirm the objective before finalizing", "Human review before external use"],
        outputContract: ["Markdown deliverable", "Assumptions and next actions"],
        qualityChecks: ["No unsupported facts", "Client data is not embedded in the Skill"],
      },
      memories: [{
        scope: allowedScopes[0],
        category: "working preference",
        statement: "The user prefers evidence-based outputs with clear next actions.",
        evidence: { type: "message", id: "latest", locator: "Task conversation", quote: args.transcript.slice(-180) },
        sourceDate: nowIso().slice(0, 10),
        confidence: 72,
        supersedesId: null,
      }],
    });
    const usage = estimateUsage(args.transcript + args.sourceContext, JSON.stringify(reflection));
    await recordCall(args.user, args.conversation, "deepseek-v4-pro", "reflection", usage, "development");
    return reflection;
  }

  const prompt = `Analyze this completed general work task and return JSON.
Allowed memory scopes: ${allowedScopes.join(", ")}.
Never put client names, client facts, source content, or memory values inside the Skill.
Memory candidates must be atomic, reusable, supported by exact evidence, and scoped correctly.
Existing confirmed memories for conflict checks:
${args.existingMemories || "None"}

Transcript:
${args.transcript}

Source excerpts:
${args.sourceContext}

JSON shape:
{"skillRecommended":true,"skillReason":"...","skill":{"name":"...","purpose":"...","whenToUse":[],"inputs":[{"name":"...","type":"text|file|choice","required":true}],"clarificationQuestions":[],"steps":[],"contextRequirements":[],"approvalPoints":[],"outputContract":[],"qualityChecks":[]},"memories":[{"scope":"company|account|project","category":"...","statement":"...","evidence":{"type":"message|source","id":"...","locator":"...","quote":"..."},"sourceDate":null,"confidence":80,"supersedesId":null}]}`;

  let lastError: Error | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await fetch("https://api.deepseek.com/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${DEEPSEEK_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "deepseek-v4-pro",
        thinking: { type: "enabled" },
        response_format: { type: "json_object" },
        stream: false,
        messages: [{ role: "system", content: "Return valid json only. You extract reusable workflows and governed organizational memory." }, { role: "user", content: prompt }],
      }),
    });
    if (!response.ok) {
      lastError = new Error(`DeepSeek reflection failed (${response.status}).`);
      continue;
    }
    const result = await response.json() as Record<string, any>;
    try {
      const parsed = ReflectionSchema.parse(JSON.parse(result.choices?.[0]?.message?.content || ""));
      await recordCall(args.user, args.conversation, result.model || "deepseek-v4-pro", "reflection", result.usage || {}, "completed", result.id);
      return parsed;
    } catch (error) {
      lastError = error as Error;
    }
  }
  throw lastError || new Error("Humanify could not create a valid review draft.");
}

async function recordCall(
  user: CurrentUser,
  conversation: Record<string, unknown>,
  model: string,
  purpose: "chat" | "reflection",
  usage: Usage,
  status: string,
  providerRequestId?: string,
) {
  const { DB } = runtimeEnv();
  await DB.prepare(
    `INSERT INTO model_calls
      (id, conversation_id, user_id, skill_id, provider_request_id, model, purpose, category,
       prompt_tokens, cache_hit_tokens, cache_miss_tokens, completion_tokens, reasoning_tokens,
       total_tokens, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    id("call"),
    conversation.id,
    user.id,
    conversation.skill_id || null,
    providerRequestId || null,
    model,
    purpose,
    conversation.skill_id ? "skills" : "chats",
    usage.prompt_tokens || 0,
    usage.prompt_cache_hit_tokens || 0,
    usage.prompt_cache_miss_tokens || 0,
    usage.completion_tokens || 0,
    usage.completion_tokens_details?.reasoning_tokens || 0,
    usage.total_tokens || 0,
    status,
    nowIso(),
  ).run();
}

function estimateUsage(prompt: string, completion: string): Usage {
  const promptTokens = Math.ceil(prompt.length / 4);
  const completionTokens = Math.ceil(completion.length / 4);
  return { prompt_tokens: promptTokens, completion_tokens: completionTokens, total_tokens: promptTokens + completionTokens };
}
