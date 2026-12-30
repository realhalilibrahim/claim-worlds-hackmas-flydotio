/**
 * The personal agent.
 *   check              read the news and leave a morning note (run by a daily automation)
 *   serve              the owner's private page, where a test is approved or declined
 *   approve | decline  the same answers from a terminal: approve <model id>
 * --mock uses a saved list of real releases and the stand-in model.
 */
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { answer, finish, inWords, morning, stop, type MorningNote } from "../src/agent/agent.ts";
import { parseCatalog } from "../src/agent/catalog.ts";
import { estimateMicros } from "../src/agent/estimate.ts";
import { loadMemory, saveMemory } from "../src/agent/memory.ts";
import { ownerServer } from "../src/agent/owner-page.ts";
import { demoCatalog, LIMIT_MICROS, liveCatalog, WATCH } from "../src/agent/setup.ts";
import { readClaims } from "../src/claims/files.ts";
import { measure } from "../src/run/measure.ts";
import { reportCard } from "../src/score/card.ts";
import type { KeyEntry } from "../src/score/score.ts";
import { MODELS, STRATEGIES, type Models } from "../src/world/strategies.ts";
import type { Progress } from "../src/run/sprites.ts";

const args = process.argv.slice(2).filter((a) => a !== "--mock");
const mock = process.argv.includes("--mock");
const dir = process.env.AGENT_DIR ?? (mock ? ".agent/mock" : ".agent");
mkdirSync(dir, { recursive: true });
const file = join(dir, "memory.json");
const noteFile = join(dir, "note.json");
const statusFile = join(dir, "status.txt");
const liveFile = join(dir, "live.json");
const answerFile = join(dir, "answer.json");
/** When each Sprite did what, so a test can be shown again at its real pace. */
const recordFile = join(dir, "record.jsonl");
const today = (): string => new Date().toISOString().slice(0, 10);
const memory = () => loadMemory(file, process.env.SINCE ?? (mock ? "2026-12-18" : today()));
const readNote = (): MorningNote | null => (existsSync(noteFile) ? (JSON.parse(readFileSync(noteFile, "utf8")) as MorningNote) : null);
const say = (text: string): void => { writeFileSync(statusFile, text); console.log(text); };

const key = JSON.parse(readFileSync("data/key/answers.json", "utf8")) as KeyEntry[];
/** What the rings and the table need to know about a test. */
const board = (models: Models) => ({ models, strategies: STRATEGIES, claims: key });
/** The page reads these files while we write them, so each one appears in one step. */
function putJson(path: string, value: unknown): void { writeFileSync(`${path}.tmp`, JSON.stringify(value)); renameSync(`${path}.tmp`, path); }
const getJson = (path: string): unknown => (existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null);

function pageState(): unknown {
  const all = Object.values(memory().models);
  const note = readNote();
  const phase = all.some((e) => e.status === "approved") ? "testing" : note?.question ? "question" : existsSync(answerFile) ? "done" : "quiet";
  const live = getJson(liveFile) as (Progress & object) | null;
  return {
    ...board(MODELS), mock, note, phase, live, answer: getJson(answerFile),
    status: existsSync(statusFile) ? readFileSync(statusFile, "utf8") : "",
    tested: all.filter((e) => e.status === "tested").map((e) => ({ name: e.model.name, on: e.on, lines: (e.card ?? []).map((row) => `${row.type}: ${inWords(row)}`) })),
  };
}

/** A Sprite falls asleep when nobody is looking, which would break off a test. Elsewhere there is nothing to do. */
function stayAwake(on: boolean): void {
  try { execFileSync("sprite-env", on ? ["keep-awake", "--for", "45m"] : ["keep-awake", "--release"], { stdio: "ignore" }); } catch { /* not on a Sprite */ }
}

async function check(): Promise<void> {
  const url = process.env.CATALOG_URL;
  if (!mock && !url) throw new Error("set CATALOG_URL to the model list behind the connector, or use --mock");
  const catalog = parseCatalog(mock ? demoCatalog() : await liveCatalog(url!));
  const claims = readClaims();
  const round = morning(memory(), catalog, WATCH, today(), (m) => estimateMicros(claims, { ...MODELS, strong: m }), LIMIT_MICROS);
  saveMemory(file, round.memory);
  // While a question is open and nothing new came out, the owner keeps the news that led to it.
  const before = readNote();
  const same = round.note.news === 0 && before?.question && before.question.modelId === round.note.question?.modelId;
  if (!same) writeFileSync(noteFile, JSON.stringify(round.note, null, 2));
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
  for (const old of [liveFile, answerFile, recordFile]) rmSync(old, { force: true });
  say("Testing now. This can take a few minutes.");
  stayAwake(true);
  try {
    const models = { ...MODELS, strong: answered.models[modelId]!.model };
    const { replay, decisions, spentMicros } = await measure({ mock, models, limitMicros: LIMIT_MICROS, note: note ?? undefined, log: console.log, onProgress: (progress) => {
      putJson(liveFile, { ...board(models), ...progress });
      appendFileSync(recordFile, JSON.stringify({ at: Date.now(), sprites: progress.sprites, done: Object.fromEntries(Object.entries(progress.results).map(([w, r]) => [w, r.length])) }) + "\n");
    } });
    putJson(answerFile, { ...board(models), decisions, card: replay.card });
    const done = finish(memory(), modelId, reportCard(decisions), spentMicros, today());
    saveMemory(file, done.memory);
    say(mock ? `MOCK: ${done.text}` : done.text);
  } catch (error) {
    const stopped = stop(memory(), modelId, "the test broke off", today());
    saveMemory(file, stopped.memory);
    say(stopped.text);
    console.error(error);
  } finally {
    stayAwake(false);
  }
}

const [command, modelId] = args;
if (command === "check") await check();
else if ((command === "approve" || command === "decline") && modelId) await reply(modelId, command === "approve");
else if (command === "serve") {
  const port = Number(process.env.OWNER_PORT ?? 8081);
  // `answer` checks first, so a double click is refused here and not halfway through a test.
  ownerServer({ state: pageState, answer: (id, yes) => { answer(memory(), id, yes, today()); void reply(id, yes); } })
    .listen(port, () => console.log(`Owner page on http://localhost:${port}. Keep its URL private.`));
} else { console.error("Use: check, serve, approve <model id>, decline <model id>"); process.exitCode = 1; }
