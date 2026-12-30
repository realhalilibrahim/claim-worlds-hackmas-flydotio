/**
 * Runs on real Sprites and costs real money.
 *   --try 2        only the first claims, no decision, results in runs/try/
 *   --cheap        use the cheapest model in every world, to test the machinery
 *   --limit 0.50   spend at most this many dollars
 *   --yes          start; without it only the plan is shown
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { estimateMicros } from "../src/agent/estimate.ts";
import { LIMIT_MICROS, TOTAL_LIMIT_MICROS } from "../src/agent/setup.ts";
import { sampleSet } from "../src/claims/files.ts";
import { measure, newRunId, spritesFromEnv } from "../src/run/measure.ts";
import { runOnSprites, split } from "../src/run/sprites.ts";
import { MODELS } from "../src/world/strategies.ts";

const { values } = parseArgs({ options: { try: { type: "string" }, cheap: { type: "boolean" }, limit: { type: "string" }, yes: { type: "boolean" } } });
const limitMicros = values.limit === undefined ? LIMIT_MICROS : Math.round(Number(values.limit) * 1e6);
if (!(limitMicros > 0 && limitMicros <= LIMIT_MICROS)) throw new Error(`--limit must be more than 0 and at most ${LIMIT_MICROS / 1e6}`);
const tryCount = values.try === undefined ? null : Number(values.try);
if (tryCount !== null && !(Number.isInteger(tryCount) && tryCount > 0 && tryCount <= 24)) throw new Error("--try takes a number from 1 to 24");
const models = values.cheap ? { today: MODELS.cheap, strong: MODELS.cheap, cheap: MODELS.cheap } : MODELS;
const set = sampleSet();
const files = Object.fromEntries(Object.entries(set.files).slice(0, tryCount ?? 24));
const claims = Object.values(files);

console.log(`${claims.length} claims in five worlds. Expected about $${(estimateMicros(claims, models) / 1e6).toFixed(2)}, never more than $${(limitMicros / 1e6).toFixed(2)}, plus Sprite time.`);
for (const [world, micros] of split(limitMicros, claims, models)) console.log(`  world ${world}: up to $${(micros / 1e6).toFixed(3)}`);
if (!values.yes) { console.log("Nothing has started. Add --yes to run it."); process.exit(0); }

if (tryCount === null && !values.cheap) {
  const { decisions, spentMicros } = await measure({ mock: false, models, limitMicros, accountCapMicros: TOTAL_LIMIT_MICROS, set, log: console.log });
  console.log(`Spent $${(spentMicros / 1e6).toFixed(3)}`);
  for (const d of decisions) console.log(`${d.type}: ${d.verdict} (world ${d.candidate}). ${d.why}`);
} else {
  const { worlds, spentMicros } = await runOnSprites(spritesFromEnv(), { runId: newRunId(), models, limitMicros, accountCapMicros: TOTAL_LIMIT_MICROS, claims: files, log: console.log });
  mkdirSync("runs/try", { recursive: true });
  writeFileSync("runs/try/latest.json", JSON.stringify(Object.fromEntries(worlds), null, 2));
  console.log(`Spent $${(spentMicros / 1e6).toFixed(4)}. Results in runs/try/latest.json. A try gives no decision.`);
}
