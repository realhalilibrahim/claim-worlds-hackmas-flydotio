import type { ModelPrice } from "../world/strategies.ts";

/** A model as the agent knows it. `released` is a day, such as 2026-12-21. */
export interface ModelNews extends ModelPrice { name: string; released: string; readsText: boolean }

/** Reads the public model list in OpenRouter's format. Entries that do not make sense are left out, not guessed. */
export function parseCatalog(body: unknown): ModelNews[] {
  const list = (body as { data?: unknown })?.data;
  if (!Array.isArray(list)) throw new Error("the model list has an unexpected format");
  const news: ModelNews[] = [];
  for (const raw of list as Record<string, any>[]) {
    const input = Number(raw?.pricing?.prompt) * 1e6;
    const output = Number(raw?.pricing?.completion) * 1e6;
    if (typeof raw?.id !== "string" || typeof raw.created !== "number" || !Number.isFinite(input) || !Number.isFinite(output)) continue;
    const outputs: unknown = raw.architecture?.output_modalities;
    news.push({
      id: raw.id,
      name: String(raw.name ?? raw.id).replace(/^[^:]+: /, "").slice(0, 80),
      released: new Date(raw.created * 1000).toISOString().slice(0, 10),
      inMicrosPerToken: input,
      outMicrosPerToken: output,
      readsText: !Array.isArray(outputs) || (outputs.length === 1 && outputs[0] === "text"),
    });
  }
  return news;
}
