import type { ModelPrice } from "../world/strategies.ts";
import type { ModelNews } from "./catalog.ts";

export interface Watch {
  /** The model that handles claims today. */
  today: ModelPrice;
  /** Models that are already part of every test. */
  inUse: string[];
  /** Companies whose models the owner is willing to use. */
  providers: string[];
  /** A model that costs more than this many times today's model is not worth a question. */
  maxPriceRatio: number;
}
export type Triage = { model: ModelNews; worth: true } | { model: ModelNews; worth: false; reason: string };

const price = (m: ModelPrice): number => m.inMicrosPerToken * 4 + m.outMicrosPerToken;

/** Fixed rules, so the owner can always see why something was left out. */
export function triage(model: ModelNews, watch: Watch): Triage {
  const skip = (reason: string): Triage => ({ model, worth: false, reason });
  if (watch.inUse.includes(model.id)) return skip("already part of every test");
  if (/^~|:/.test(model.id)) return skip("another listing of a model we already know");
  if (!watch.providers.includes(model.id.split("/")[0] ?? "")) return skip("from a company you do not use");
  if (!model.readsText) return skip("does not work with text only");
  if (/-(healthcare|image|audio|coder|code|omni)\b/.test(model.id)) return skip("made for a different job");
  if (price(model) === 0) return skip("free preview, not meant for daily use");
  if (price(model) > price(watch.today) * watch.maxPriceRatio) return skip(`costs more than ${watch.maxPriceRatio} times today's model`);
  return { model, worth: true };
}

/** One question a morning: the strongest first, using price as the only signal we have before a test. */
export const mostInteresting = (models: ModelNews[]): ModelNews | undefined =>
  [...models].sort((a, b) => price(b) - price(a) || b.released.localeCompare(a.released) || a.id.localeCompare(b.id))[0];
