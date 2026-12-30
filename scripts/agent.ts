/**
 * The personal agent.
 *   check              read the news and leave a morning note (run by a daily automation)
 *   serve              the owner's private page, where a test is approved or declined
 *   approve | decline  the same answers from a terminal: approve <model id>
 * --mock uses a saved list of real releases and the stand-in model.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { answer, finish, morning, stop, type MorningNote } from "../src/agent/agent.ts";
import { parseCatalog } from "../src/agent/catalog.ts";
import { estimateMicros } from "../src/agent/estimate.ts";
import { loadMemory, saveMemory } from "../src/agent/memory.ts";
import { ownerServer } from "../src/agent/owner-page.ts";
import { demoCatalog, LIMIT_MICROS, liveCatalog, WATCH } from "../src/agent/setup.ts";
import { readClaims } from "../src/claims/files.ts";
import { runLocally } from "../src/run/local.ts";
import { decide } from "../src/score/decide.ts";
import type { KeyEntry } from "../src/score/score.ts";
import { mockModel } from "../src/world/models.ts";
import { MODELS } from "../src/world/strategies.ts";

const args = process.argv.slice(2).filter((a) => a !== "--mock");
const mock = process.argv.includes("--mock");
const dir = process.env.AGENT_DIR ?? (mock ? ".agent/mock" : ".agent");
mkdirSync(dir, { recursive: true });
const file = join(dir, "memory.json");
const noteFile = join(dir, "note.json");
const statusFile = join(dir, "status.txt");
const today = (): string => new Date().toISOString().slice(0, 10);
const memory = () => loadMemory(file, process.env.SINCE ?? (mock ? "2026-12-18" : today()));
const readNote = (): MorningNote | null => (existsSync(noteFile) ? (JSON.parse(readFileSync(noteFile, "utf8")) as MorningNote) : null);
const say = (text: string): void => { writeFileSync(statusFile, text); console.log(text); };

async function check(): Promise<void> {
  const url = process.env.CATALOG_URL;
  if (!mock && !url) throw new Error("set CATALOG_URL to the model list behind the connector, or use --mock");
  const catalog = parseCatalog(mock ? demoCatalog() : await liveCatalog(url!));
  const claims = readClaims();
  const round = morning(memory(), catalog, WATCH, today(), (m) => estimateMicros(claims, { ...MODELS, strong: m }), LIMIT_MICROS);
  saveMemory(file, round.memory);
  writeFileSync(noteFile, JSON.stringify(round.note, null, 2));
  writeFileSync(statusFile, "");
  console.log(round.note.text);
  for (const s of round.note.skipped) console.log(`  left out: ${s.name}, ${s.reason}`);
}

async function reply(modelId: string, yes: boolean): Promise<void> {
  const answered = answer(memory(), modelId, yes, today());
  saveMemory(file, answered);
  const note = readNote();
  if (note) writeFileSync(noteFile, JSON.stringify({ ...note, question: null }, null, 2));
  if (!yes) { say("Fine. I will not ask about it again."); return; }
  if (!mock) { say("Approved. The Sprites runner is not built yet, so nothing has started."); return; }
  say("Testing now.");
  try {
    const entry = answered.models[modelId]!;
    const worlds = await runLocally(mockModel, { ...MODELS, strong: entry.model });
    const key = JSON.parse(readFileSync("data/key/answers.json", "utf8")) as KeyEntry[];
    const cost = [...worlds.values()].flat().reduce((sum, r) => sum + r.cost_micros, 0);
    const done = finish(memory(), modelId, decide(key, worlds), cost, today());
    saveMemory(file, done.memory);
    say(`MOCK: ${done.text}`);
  } catch (error) {
    const stopped = stop(memory(), modelId, "the test broke off", today());
    saveMemory(file, stopped.memory);
    say(stopped.text);
    console.error(error);
  }
}

const [command, modelId] = args;
if (command === "check") await check();
else if ((command === "approve" || command === "decline") && modelId) await reply(modelId, command === "approve");
else if (command === "serve") {
  const port = Number(process.env.OWNER_PORT ?? 8081);
  // `answer` checks first, so a double click is refused here and not halfway through a test.
  ownerServer({ note: readNote, status: () => (existsSync(statusFile) ? readFileSync(statusFile, "utf8") : ""), answer: (id, yes) => { answer(memory(), id, yes, today()); void reply(id, yes); } })
    .listen(port, () => console.log(`Owner page on http://localhost:${port}. Keep its URL private.`));
} else { console.error("Use: check, serve, approve <model id>, decline <model id>"); process.exitCode = 1; }
