import { readFileSync } from "node:fs";
import { MODELS } from "../world/strategies.ts";
import type { Watch } from "./triage.ts";

/** The owner's choices. */
export const WATCH: Watch = { today: MODELS.today, inUse: [MODELS.today.id, MODELS.cheap.id], providers: ["anthropic", "openai", "google"], maxPriceRatio: 3 };
/** One test never spends more than this. */
export const LIMIT_MICROS = 2_700_000;
/** All tests together never spend more than this, counted by the model account itself. */
export const TOTAL_LIMIT_MICROS = 3_000_000;

export const demoCatalog = (): unknown => JSON.parse(readFileSync("data/demo/catalog.json", "utf8"));

/** On a Sprite this is the connector's gateway address, so no key is needed here. */
export async function liveCatalog(url: string): Promise<unknown> {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`the model list answered ${response.status}`);
  return response.json();
}
