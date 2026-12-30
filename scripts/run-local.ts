/** Runs all five worlds on this machine with folders in place of Sprites and the mock model. No network, no cost. */
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dollars } from "../src/claims/documents.ts";
import { decide } from "../src/score/decide.ts";
import { buildReplay } from "../src/score/replay.ts";
import { score, type KeyEntry } from "../src/score/score.ts";
import { mockModel } from "../src/world/models.ts";
import { STRATEGIES } from "../src/world/strategies.ts";
import { readResults, runWorld, type Result } from "../src/world/worker.ts";

const key = JSON.parse(readFileSync("data/key/answers.json", "utf8")) as KeyEntry[];
const root = mkdtempSync(join(tmpdir(), "claimworlds-"));
const worlds = new Map<number, Result[]>();
try {
  await Promise.all(STRATEGIES.map(async (strategy) => {
    const dir = join(root, `w${strategy.world}`);
    cpSync("data/claims", join(dir, "claims"), { recursive: true });
    const outcome = await runWorld(dir, strategy, mockModel, 10_000_000);
    if (!outcome.finished) throw new Error(`world ${strategy.world} did not finish`);
    worlds.set(strategy.world, readResults(join(dir, "results.jsonl")));
  }));
} finally {
  rmSync(root, { recursive: true, force: true });
}

console.log("MOCK RUN: these numbers come from a stand-in model and mean nothing.\n");
for (const { world, name } of STRATEGIES) {
  const s = score(key, worlds.get(world) ?? []);
  console.log(`${world} ${name.padEnd(10)} exact ${s.exact}/${s.claims}  overpaid ${dollars(s.overpaid_cents)}  underpaid ${dollars(s.underpaid_cents)}  failed ${s.failed}`);
}
const decisions = decide(key, worlds);
console.log("");
for (const d of decisions) console.log(`${d.type.padEnd(9)} ${d.verdict} (world ${d.candidate}). ${d.why}`);
mkdirSync("runs/mock", { recursive: true });
writeFileSync("runs/mock/replay.json", JSON.stringify(buildReplay({ mock: true, measuredOn: null, key, worlds })));
