import assert from "node:assert/strict";
import { test } from "node:test";
import { decide } from "../src/score/decide.ts";
import { score, type KeyEntry } from "../src/score/score.ts";
import type { Result } from "../src/world/worker.ts";

const key: KeyEntry[] = [
  { claim_id: "c", type: "auto", split: "calibration", decision: "pay", payout_cents: 1000 },
  { claim_id: "h", type: "auto", split: "holdout", decision: "pay", payout_cents: 1000 },
];
const result = (claim_id: string, payout: number | null, cost_micros = 0): Result => ({
  claim_id, world: 0, model: "m", status: payout === null ? "failed" : "answered",
  decision: payout === null ? null : payout > 0 ? "pay" : "deny", payout_cents: payout, reasons: [], cost_micros, attempts: 1, finished_ms: 0,
});
const run = (stay: [number | null, number | null], other: [number | null, number | null], costs: [number, number] = [0, 0]) =>
  decide(key, new Map([[1, [result("c", stay[0], costs[0]), result("h", stay[1], costs[0])]], [2, [result("c", other[0], costs[1]), result("h", other[1], costs[1])]]]))[0]!;

test("overpaid and underpaid are kept apart", () => {
  const s = score(key, [result("c", 1300), result("h", 900, 50)]);
  assert.deepEqual([s.overpaid_cents, s.underpaid_cents, s.exact, s.error_cost_micros], [300, 100, 0, 4_000_050]);
});

test("a failed claim is counted and charged in full", () => {
  const s = score(key, [result("c", null), result("h", 1000)]);
  assert.deepEqual([s.failed, s.underpaid_cents, s.exact], [1, 1000, 1]);
});

test("an incomplete or doubled run cannot be scored", () => {
  assert.throws(() => score(key, [result("c", 1000)]), /no result for h/);
  assert.throws(() => score(key, [result("c", 1), result("c", 1), result("h", 1)]), /more than one/);
});

test("switch needs a win on both halves", () => {
  assert.equal(run([1500, 1500], [1000, 1000]).verdict, "switch");
  assert.equal(run([1500, 1000], [1000, 1500]).verdict, "not enough evidence");
  assert.equal(run([1000, 1500], [1500, 1000]).verdict, "keep");
});

test("a tie keeps today's setup", () => assert.equal(run([1000, 1000], [1000, 1000]).verdict, "keep"));

test("equal payouts at a lower model cost is a switch, and says why", () => {
  const d = run([1000, 1000], [1000, 1000], [900, 100]);
  assert.equal(d.verdict, "switch");
  assert.match(d.why, /lower model cost/);
});

test("a world that fails more often is never recommended", () => {
  const denied = [{ ...key[0]!, decision: "deny" as const, payout_cents: 0 }, key[1]!];
  const worlds = new Map([[1, [result("c", 10), result("h", 1500)]], [2, [result("c", null), result("h", 1000)]]]);
  assert.equal(decide(denied, worlds)[0]!.verdict, "not enough evidence");
});

test("without world 1 there is no decision", () => assert.throws(() => decide(key, new Map([[2, []]]))));
