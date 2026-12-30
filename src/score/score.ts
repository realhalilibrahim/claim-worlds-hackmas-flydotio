import type { ClaimType, Split } from "../claims/types.ts";
import type { Result } from "../world/worker.ts";

export interface KeyEntry { claim_id: string; type: ClaimType; split: Split; decision: "pay" | "deny"; payout_cents: number }

export interface Score {
  claims: number;
  exact: number;
  failed: number;
  overpaid_cents: number;
  underpaid_cents: number;
  model_cost_micros: number;
  /** Everything together, in micro-dollars, so model cost is not lost to rounding. */
  error_cost_micros: number;
}

const MICROS_PER_CENT = 10_000;

/** Scores one world on the given claims. A claim the world never reached is an error, not a zero. */
export function score(key: KeyEntry[], results: Result[]): Score {
  const byId = new Map(results.map((r) => [r.claim_id, r]));
  if (byId.size !== results.length) throw new Error("a claim has more than one result");
  const total: Score = { claims: 0, exact: 0, failed: 0, overpaid_cents: 0, underpaid_cents: 0, model_cost_micros: 0, error_cost_micros: 0 };
  for (const entry of key) {
    const result = byId.get(entry.claim_id);
    if (!result) throw new Error(`no result for ${entry.claim_id}`);
    total.claims += 1;
    total.model_cost_micros += result.cost_micros;
    if (result.status === "failed" || result.payout_cents === null) {
      total.failed += 1;
      total.underpaid_cents += entry.payout_cents;
      continue;
    }
    const difference = result.payout_cents - entry.payout_cents;
    if (difference > 0) total.overpaid_cents += difference;
    if (difference < 0) total.underpaid_cents -= difference;
    if (difference === 0 && result.decision === entry.decision) total.exact += 1;
  }
  total.error_cost_micros = (total.overpaid_cents + total.underpaid_cents) * MICROS_PER_CENT + total.model_cost_micros;
  return total;
}
