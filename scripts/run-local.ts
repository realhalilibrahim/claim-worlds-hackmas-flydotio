/** Runs all five worlds on this machine with folders in place of Sprites and the mock model. No network, no cost. */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { inWords, morning } from "../src/agent/agent.ts";
import { parseCatalog } from "../src/agent/catalog.ts";
import { estimateMicros } from "../src/agent/estimate.ts";
import { emptyMemory } from "../src/agent/memory.ts";
import { demoCatalog, LIMIT_MICROS, WATCH } from "../src/agent/setup.ts";
import { dollars } from "../src/claims/documents.ts";
import { readClaims } from "../src/claims/files.ts";
import { runLocally } from "../src/run/local.ts";
import { reportCard } from "../src/score/card.ts";
import { decide } from "../src/score/decide.ts";
import { buildReplay } from "../src/score/replay.ts";
import { score, type KeyEntry } from "../src/score/score.ts";
import { mockModel } from "../src/world/models.ts";
import { MODELS, STRATEGIES } from "../src/world/strategies.ts";

const key = JSON.parse(readFileSync("data/key/answers.json", "utf8")) as KeyEntry[];
const worlds = await runLocally(mockModel);
const claims = readClaims();
const { note } = morning(emptyMemory("2026-12-18"), parseCatalog(demoCatalog()), WATCH, "2026-12-30", (m) => estimateMicros(claims, { ...MODELS, strong: m }), LIMIT_MICROS);

console.log("MOCK RUN: these numbers come from a stand-in model and mean nothing.\n");
for (const { world, name } of STRATEGIES) {
  const s = score(key, worlds.get(world) ?? []);
  console.log(`${world} ${name.padEnd(10)} exact ${s.exact}/${s.claims}  overpaid ${dollars(s.overpaid_cents)}  underpaid ${dollars(s.underpaid_cents)}  failed ${s.failed}`);
}
const decisions = decide(key, worlds);
console.log("");
for (const row of reportCard(decisions)) console.log(`${row.type.padEnd(9)} new model: ${inWords(row)}`);
for (const d of decisions) console.log(`${d.type.padEnd(9)} ${d.verdict} (world ${d.candidate}). ${d.why}`);
mkdirSync("runs/mock", { recursive: true });
writeFileSync("runs/mock/replay.json", JSON.stringify(buildReplay({ mock: true, measuredOn: null, key, worlds, note })));
