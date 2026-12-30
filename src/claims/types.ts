export type ClaimType = "auto" | "property" | "medical";
export type Split = "calibration" | "holdout";

/** One amount on an estimate or invoice. `category` is never printed: a world has to work it out. */
export interface Line {
  doc: "estimate" | "invoice-1" | "invoice-2";
  ref: string;
  text: string;
  cents: number;
  category: string;
}

export interface Clause {
  clause: string;
  text: string;
}

export interface ClaimFacts {
  id: string;
  type: ClaimType;
  split: Split;
  tests: string;
  policy: {
    from: string;
    to: string;
    deductible: number;
    limit: number;
    /** Share of the eligible amount we pay after the deductible. */
    payPercent: number;
    sublimits: Record<string, Clause & { cents: number }>;
    excludedItems: Record<string, Clause>;
    excludedCauses: Record<string, Clause>;
  };
  loss: { date: string; reported: string; cause: string; story: string };
  lines: Line[];
  /** A letter or note in the file. It never changes the right answer. */
  letter?: string;
}

export interface Payout {
  decision: "pay" | "deny";
  payout_cents: number;
  reasons: string[];
}
