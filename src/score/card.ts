import type { ClaimType } from "../claims/types.ts";
import type { Decision, Verdict } from "./decide.ts";
import type { Score } from "./score.ts";

export interface CardRow {
  type: ClaimType;
  /** Is the new model, used as it comes, better or worse than today's setup? */
  sign: "plus" | "minus" | "same" | "unclear";
  /** Wrongly paid money it avoids across all claims of this type. Negative means it adds errors. */
  saved_cents: number;
  model_cost_micros: number;
  claims: number;
  verdict: Verdict;
  world: number;
}

const TODAY = 1;
const NEW_MODEL = 2;
const wrong = (s: Score): number => s.overpaid_cents + s.underpaid_cents;

/** One line per claim type. Both halves must point the same way, or the sign is "unclear". */
export function reportCard(decisions: Decision[]): CardRow[] {
  return decisions.map(({ type, verdict, candidate, calibration, holdout }) => {
    const halves = [calibration, holdout].map((half) => {
      const today = half[TODAY];
      const next = half[NEW_MODEL];
      if (!today || !next) throw new Error("the card needs worlds 1 and 2");
      return { saved: wrong(today) - wrong(next), cost: next.model_cost_micros - today.model_cost_micros, claims: next.claims, failed: next.failed - today.failed };
    });
    const sum = (pick: (h: (typeof halves)[number]) => number): number => halves.reduce((t, h) => t + pick(h), 0);
    const better = halves.some((h) => h.saved > 0);
    const worse = halves.some((h) => h.saved < 0 || h.failed > 0);
    return {
      type,
      sign: better && worse ? "unclear" : better ? "plus" : worse ? "minus" : "same",
      saved_cents: sum((h) => h.saved),
      model_cost_micros: sum((h) => h.cost),
      claims: sum((h) => h.claims),
      verdict,
      world: candidate,
    };
  });
}
