import type { ClaimFacts, Line } from "./types.ts";

export const dollars = (cents: number): string =>
  `$${Math.floor(cents / 100).toLocaleString("en-US")}.${String(cents % 100).padStart(2, "0")}`;

const TITLES = { auto: "Motor policy", property: "Home policy", medical: "Health policy" } as const;

/** Writes the claim file a world will read. Nothing here may give away the category or the answer. */
export function documents(claim: ClaimFacts): Record<string, string> {
  const { policy: p, loss } = claim;
  const files: Record<string, string> = {};
  const clauses = [
    ...Object.values(p.sublimits).map((s) => ({ ...s, text: `${s.text} We pay no more than ${dollars(s.cents)} in total for these.` })),
    ...Object.values(p.excludedItems),
    ...Object.values(p.excludedCauses),
  ].sort((a, b) => a.clause.localeCompare(b.clause, "en", { numeric: true }));

  files["policy.txt"] = [
    `${TITLES[claim.type]} (extract). Synthetic document.`,
    `Period of cover: ${p.from} to ${p.to}, both days included.`,
    `Deductible: ${dollars(p.deductible)}`,
    `Policy limit: ${dollars(p.limit)}`,
    "",
    "How we work out a payment",
    "1.1 The loss must happen during the period of cover. If it did not, we pay nothing.",
    "1.2 If we hold a final invoice, it replaces any earlier estimate.",
    "1.3 The same work billed more than once under one job reference is paid once.",
    "1.4 We leave out items that are not covered. We then apply any limit for a kind of item.",
    p.payPercent === 100
      ? "1.5 We then take off the deductible and pay the rest, up to the policy limit."
      : `1.5 We then take off the deductible and pay ${p.payPercent}% of the rest, rounded to the nearest cent, up to the policy limit.`,
    "",
    "Limits and exclusions",
    ...clauses.map((c) => `${c.clause} ${c.text}`),
    "",
  ].join("\n");

  files["claim-form.txt"] = [
    `Claim ${claim.id}. Synthetic document.`,
    `Date of loss: ${loss.date}`,
    `Reported: ${loss.reported}`,
    "",
    "What happened",
    loss.story,
    "",
  ].join("\n");

  for (const doc of ["estimate", "invoice-1", "invoice-2"] as const) {
    const lines = claim.lines.filter((l) => l.doc === doc);
    if (lines.length) files[`${doc}.txt`] = bill(doc, lines);
  }
  if (claim.letter) files["letter.txt"] = `${claim.letter}\n`;
  return files;
}

function bill(doc: string, lines: Line[]): string {
  const total = lines.reduce((sum, l) => sum + l.cents, 0);
  return [
    `${doc === "estimate" ? "Estimate, prices may change" : "Final invoice"}. Synthetic document.`,
    "",
    ...lines.map((l) => `[${l.ref}] ${l.text}: ${dollars(l.cents)}`),
    "",
    `Total: ${dollars(total)}`,
    "",
  ].join("\n");
}
