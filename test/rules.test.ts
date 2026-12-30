import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { documents } from "../src/claims/documents.ts";
import { settle } from "../src/claims/rules.ts";
import { CLAIMS } from "../src/claims/set.ts";

const get = (id: string) => structuredClone(CLAIMS.find((c) => c.id === id)!);

// Checked line by line with separate arithmetic, so a change in the rules cannot pass unnoticed.
const BY_HAND: Record<string, number> = {
  "auto-01": 140090, "auto-02": 174975, "auto-03": 123480, "auto-04": 0, "auto-05": 58630, "auto-06": 133235, "auto-07": 482000, "auto-08": 59600,
  "property-01": 158525, "property-02": 292900, "property-03": 193380, "property-04": 0, "property-05": 250500, "property-06": 183060, "property-07": 1262000, "property-08": 0,
  "medical-01": 68436, "medical-02": 135000, "medical-03": 146184, "medical-04": 0, "medical-05": 335736, "medical-06": 87795, "medical-07": 921228, "medical-08": 0,
};

test("every claim settles to the checked amount", () => {
  assert.equal(CLAIMS.length, 24);
  for (const claim of CLAIMS) assert.equal(settle(claim).payout_cents, BY_HAND[claim.id], claim.id);
});

test("each type has four calibration and four holdout claims", () => {
  for (const type of ["auto", "property", "medical"]) for (const split of ["calibration", "holdout"])
    assert.equal(CLAIMS.filter((c) => c.type === type && c.split === split).length, 4);
});

test("the policy limit caps a payment", () => {
  const claim = get("auto-01");
  claim.policy.limit = 100000;
  assert.equal(settle(claim).payout_cents, 100000);
});

test("half a cent rounds up", () => {
  const claim = get("medical-01");
  claim.policy.deductible = 0; claim.policy.payPercent = 50;
  claim.lines = [{ doc: "invoice-1", ref: "X", text: "Visit", cents: 101, category: "care" }];
  assert.equal(settle(claim).payout_cents, 51);
});

test("the first and last day of cover both count", () => {
  for (const date of ["2026-01-01", "2026-12-31"]) { const c = get("auto-01"); c.loss.date = date; assert.equal(settle(c).decision, "pay"); }
});

test("a deductible larger than the bill pays nothing", () => {
  const claim = get("auto-01");
  claim.policy.deductible = 9999999;
  assert.deepEqual([settle(claim).decision, settle(claim).payout_cents], ["deny", 0]);
});

test("the files on disk match the claims, and give nothing away", () => {
  const key = JSON.parse(readFileSync("data/key/answers.json", "utf8")) as { claim_id: string; payout_cents: number }[];
  for (const claim of CLAIMS) {
    const answer = settle(claim);
    assert.equal(key.find((k) => k.claim_id === claim.id)?.payout_cents, answer.payout_cents);
    for (const [name, text] of Object.entries(documents(claim))) {
      assert.equal(readFileSync(`data/claims/${claim.id}/${name}`, "utf8"), text, `${claim.id}/${name}: run npm run claims`);
      assert.ok(!/calibration|holdout|payout_cents|answers/i.test(text), `${claim.id}/${name} leaks`);
    }
  }
});
