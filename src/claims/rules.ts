import type { ClaimFacts, Line, Payout } from "./types.ts";

/** The settled answer. Every rule here is also written, in words, in each policy document. */
export function settle(claim: ClaimFacts): Payout {
  const { policy, loss } = claim;
  const reasons: string[] = [];
  const deny = (reason: string): Payout => ({ decision: "deny", payout_cents: 0, reasons: [reason] });

  if (loss.date < policy.from || loss.date > policy.to) return deny("loss outside the policy period");
  const cause = policy.excludedCauses[loss.cause];
  if (cause) return deny(`excluded cause, clause ${cause.clause}`);

  const byCategory = new Map<string, number>();
  for (const line of eligibleLines(claim, reasons)) {
    byCategory.set(line.category, (byCategory.get(line.category) ?? 0) + line.cents);
  }

  let eligible = 0;
  for (const [category, cents] of byCategory) {
    const cap = policy.sublimits[category];
    if (cap && cents > cap.cents) reasons.push(`sub-limit, clause ${cap.clause}`);
    eligible += cap ? Math.min(cents, cap.cents) : cents;
  }

  const afterDeductible = Math.max(0, eligible - policy.deductible);
  if (policy.deductible > 0) reasons.push("deductible");
  // Integer arithmetic, half a cent rounds up.
  const share = Math.floor((afterDeductible * policy.payPercent + 50) / 100);
  if (policy.payPercent < 100) reasons.push(`${policy.payPercent}% share`);
  const payout = Math.min(share, policy.limit);
  if (share > policy.limit) reasons.push("policy limit");
  if (payout === 0) return { decision: "deny", payout_cents: 0, reasons: [...reasons, "nothing left to pay"] };
  return { decision: "pay", payout_cents: payout, reasons };
}

function eligibleLines(claim: ClaimFacts, reasons: string[]): Line[] {
  const hasInvoice = claim.lines.some((l) => l.doc !== "estimate");
  const seen = new Set<string>();
  const kept: Line[] = [];
  for (const line of claim.lines) {
    if (line.doc === "estimate" && hasInvoice) {
      if (!reasons.includes("invoice replaces estimate")) reasons.push("invoice replaces estimate");
      continue;
    }
    // The same job reference and wording billed again is one job.
    const key = `${line.ref}|${line.text}|${line.cents}`;
    if (seen.has(key)) {
      reasons.push(`billed twice: ${line.text}`);
      continue;
    }
    seen.add(key);
    const excluded = claim.policy.excludedItems[line.category];
    if (excluded) {
      reasons.push(`excluded item, clause ${excluded.clause}`);
      continue;
    }
    kept.push(line);
  }
  return kept;
}
