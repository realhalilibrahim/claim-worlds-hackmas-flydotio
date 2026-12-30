import type { MorningNote } from "../agent/agent.ts";
import { documents } from "../claims/documents.ts";
import { CLAIMS } from "../claims/set.ts";
import { MODELS, STRATEGIES, type Models } from "../world/strategies.ts";
import type { Result } from "../world/worker.ts";
import { decide } from "./decide.ts";
import type { KeyEntry } from "./score.ts";

export interface RunInfo { mock: boolean; measuredOn: string | null; key: KeyEntry[]; worlds: Map<number, Result[]>; models?: Models; note?: MorningNote | undefined }

/** Everything the page needs in one file, so a replay calls no model and wakes no Sprite. */
export function buildReplay({ mock, measuredOn, key, worlds, models = MODELS, note }: RunInfo) {
  return {
    mock,
    measuredOn,
    models,
    note: note ?? null,
    strategies: STRATEGIES,
    claims: key.map((entry) => {
      const facts = CLAIMS.find((c) => c.id === entry.claim_id);
      if (!facts) throw new Error(`unknown claim ${entry.claim_id}`);
      return { ...entry, documents: documents(facts) };
    }),
    results: Object.fromEntries(worlds),
    decisions: decide(key, worlds),
  };
}
export type Replay = ReturnType<typeof buildReplay>;
