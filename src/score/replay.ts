import type { MorningNote } from "../agent/agent.ts";
import type { ClaimSet } from "../claims/files.ts";
import { MODELS, STRATEGIES, type Models } from "../world/strategies.ts";
import type { Result } from "../world/worker.ts";
import { reportCard } from "./card.ts";
import { decide } from "./decide.ts";

export interface RunInfo { mock: boolean; measuredOn: string | null; set: ClaimSet; worlds: Map<number, Result[]>; spentMicros?: number; models?: Models; note?: MorningNote | undefined }

/** Everything the page needs in one file, so a replay calls no model and wakes no Sprite. */
export function buildReplay({ mock, measuredOn, set, worlds, spentMicros = 0, models = MODELS, note }: RunInfo) {
  const decisions = decide(set.key, worlds);
  return {
    mock,
    measuredOn,
    models,
    spentMicros,
    note: note ?? null,
    strategies: STRATEGIES,
    claims: set.key.map(({ claim_id, type, split, decision, payout_cents }) => ({ claim_id, type, split, decision, payout_cents, documents: set.files[claim_id] ?? {} })),
    results: Object.fromEntries(worlds),
    decisions,
    card: reportCard(decisions),
  };
}
export type Replay = ReturnType<typeof buildReplay>;
