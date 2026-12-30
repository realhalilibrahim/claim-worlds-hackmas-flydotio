/** Money for models is counted in micro-dollars: $1 = 1,000,000. One cent = 10,000. */
export interface ModelPrice { id: string; inMicrosPerToken: number; outMicrosPerToken: number }

// List prices read on 30 December 2026. $1 per million tokens is 1 micro-dollar per token.
export const MODELS = {
  today: { id: "anthropic/claude-sonnet-5.5", inMicrosPerToken: 2, outMicrosPerToken: 10 },
  strong: { id: "anthropic/claude-opus-5.6", inMicrosPerToken: 4, outMicrosPerToken: 20 },
  cheap: { id: "moonshotai/kimi-k3.2-flash", inMicrosPerToken: 0.3, outMicrosPerToken: 1.2 },
} satisfies Record<string, ModelPrice>;
export type ModelRole = keyof typeof MODELS;
export type Models = Record<ModelRole, ModelPrice>;

export interface Strategy {
  world: 1 | 2 | 3 | 4 | 5;
  name: string;
  instructions: "current" | "updated";
  model: ModelRole | "by-complexity";
}

export const STRATEGIES: Strategy[] = [
  { world: 1, name: "Stay", model: "today", instructions: "current" },
  { world: 2, name: "Strong", model: "strong", instructions: "current" },
  { world: 3, name: "Cheap", model: "cheap", instructions: "current" },
  { world: 4, name: "Mixed", model: "by-complexity", instructions: "current" },
  { world: 5, name: "Rewritten", model: "strong", instructions: "updated" },
];

/** Fixed before any run and based only on what is in the file: more than one bill, or a letter, is complex. */
export function pickModel(strategy: Strategy, fileNames: string[], models: Models = MODELS): ModelPrice {
  if (strategy.model !== "by-complexity") return models[strategy.model];
  const extra = fileNames.filter((f) => !["policy.txt", "claim-form.txt", "invoice-1.txt"].includes(f));
  return extra.length > 0 ? models.strong : models.cheap;
}
