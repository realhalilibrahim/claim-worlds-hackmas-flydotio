import { buildPrompt } from "../world/prompt.ts";
import { pickModel, STRATEGIES, type Models, type Strategy } from "../world/strategies.ts";

const TYPICAL_OUTPUT_TOKENS = 1200;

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
