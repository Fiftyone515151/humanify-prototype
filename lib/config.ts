import { runtimeEnv } from "./runtime";

/**
 * Model IDs are read from configuration, never hard-coded in business logic.
 * DeepSeek retired the `deepseek-chat`/`deepseek-reasoner` names on 2026-07-24
 * in favour of `deepseek-v4-flash` (low latency) and `deepseek-v4-pro`
 * (reasoning); keeping them here means the next rename is a config change,
 * not a code change (backend-specs 05 §1, 12 §2).
 */
export function models() {
  const env = runtimeEnv();
  return {
    fast: env.DEEPSEEK_FAST_MODEL?.trim() || "deepseek-v4-flash",
    reasoning: env.DEEPSEEK_REASONING_MODEL?.trim() || "deepseek-v4-pro",
  };
}
