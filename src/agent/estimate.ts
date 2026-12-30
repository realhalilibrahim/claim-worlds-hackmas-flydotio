import { buildPrompt } from "../world/prompt.ts";
import { pickModel, STRATEGIES, type Models, type Strategy } from "../world/strategies.ts";

/** Measured on 30 December 2026: a try with three claims cost a third of what 1,200 tokens suggested. 500 leaves some room. */
const TYPICAL_OUTPUT_TOKENS = 500;

/** What a full test should cost. The hard limit is enforced elsewhere; this is only for the question we ask. */
export function estimateMicros(claims: Record<string, string>[], models: Models, strategies: Strategy[] = STRATEGIES): number {
  let total = 0;
  for (const strategy of strategies) for (const files of claims) {
    const { system, user } = buildPrompt(strategy.instructions, files);
    const model = pickModel(strategy, Object.keys(files), models);
    total += ((system.length + user.length) / 4) * model.inMicrosPerToken + TYPICAL_OUTPUT_TOKENS * model.outMicrosPerToken;
  }
  return Math.ceil(total);
}
