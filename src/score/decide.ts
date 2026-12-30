import type { ClaimType } from "../claims/types.ts";
import type { Result } from "../world/worker.ts";
import { score, type KeyEntry, type Score } from "./score.ts";

export type Verdict = "switch" | "keep" | "not enough evidence";
export interface Decision {
  type: ClaimType;
  verdict: Verdict;
  /** The world that did best on the calibration claims. */
  candidate: number;
  why: string;
  calibration: Record<number, Score>;
  holdout: Record<number, Score>;
}

const BASELINE = 1;

/** Picks on one half of the claims and checks on the other half. No model takes part in this. */
export function decide(key: KeyEntry[], worlds: Map<number, Result[]>): Decision[] {
  if (!worlds.has(BASELINE)) throw new Error("world 1 is missing, so there is nothing to compare with");
  const types = [...new Set(key.map((k) => k.type))];
  return types.map((type) => {
    const table = (split: KeyEntry["split"]): Record<number, Score> => {
      const part = key.filter((k) => k.type === type && k.split === split);
      const ids = new Set(part.map((k) => k.claim_id));
      return Object.fromEntries([...worlds].map(([w, results]) => [w, score(part, results.filter((r) => ids.has(r.claim_id)))]));
    };
    const calibration = table("calibration");
    const holdout = table("holdout");
    const cost = (scores: Record<number, Score>, world: number): number => scores[world]!.error_cost_micros;

    // On a tie the lower world number wins, which favours staying.
    const candidate = [...worlds.keys()].sort((a, b) => cost(calibration, a) - cost(calibration, b) || a - b)[0]!;
    const base = { type, candidate, calibration, holdout };
    if (candidate === BASELINE) return { ...base, verdict: "keep", why: "Today's setup had the lowest cost of errors." };

    const better = cost(holdout, candidate) < cost(holdout, BASELINE) && [calibration, holdout].every((s) => s[candidate]!.failed <= s[BASELINE]!.failed);
    if (!better) return { ...base, verdict: "not enough evidence", why: `World ${candidate} did best on the first half but did not beat today's setup on the second.` };

    const wrong = (s: Score): number => s.overpaid_cents + s.underpaid_cents;
    const fewerErrors = wrong(calibration[candidate]!) + wrong(holdout[candidate]!) < wrong(calibration[BASELINE]!) + wrong(holdout[BASELINE]!);
    return { ...base, verdict: "switch", why: fewerErrors ? "Fewer wrongly paid dollars on both halves together." : "No fewer wrongly paid dollars, but a lower model cost." };
  });
}
