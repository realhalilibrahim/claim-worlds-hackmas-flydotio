import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { sampleSet } from "../src/claims/files.ts";
import type { Replay } from "../src/score/replay.ts";
import { decide } from "../src/score/decide.ts";
import { score } from "../src/score/score.ts";

const replay = JSON.parse(readFileSync("results/2026-12-30/full-test/replay.json", "utf8")) as Replay;

test("the published tables say what the stored run says", () => {
  const { key, files } = sampleSet();
  assert.equal(replay.mock, false);
  for (const claim of replay.claims) assert.deepEqual(claim.documents, files[claim.claim_id], claim.claim_id);
  for (const page of ["README.md", "results/README.md"]) {
    const rows = readFileSync(page, "utf8").split("\n");
    for (const { world } of replay.strategies) {
      const s = score(key, replay.results[world]!);
      const row = rows.find((r) => new RegExp(`^\\| \\**${world}\\. (Claude|Kimi)`).test(r)) ?? "";
      const wrong = ((s.overpaid_cents + s.underpaid_cents) / 100).toFixed(2);
      for (const cell of [`${s.exact} of ${s.claims}`, `$${wrong}`, `$${(s.model_cost_micros / 1e6).toFixed(3)}`]) assert.ok(row.includes(cell), `${page}: world ${world} should say ${cell}`);
    }
  }
  const again = decide(key, new Map(Object.entries(replay.results).map(([w, r]) => [Number(w), r])));
  assert.deepEqual(again.map((d) => [d.type, d.verdict, d.candidate]), replay.decisions.map((d) => [d.type, d.verdict, d.candidate]));
});
