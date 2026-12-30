/**
 * The personal agent.
 *   check              read the news and leave a morning note (run by a daily automation)
 *   serve              the owner's private page, where a test is approved or declined
 *   sample             put the sample claims in place, as an upload would
 *   approve | decline  the same answers from a terminal: approve <model id>
 * --mock uses a saved list of real releases and the stand-in model.
 */
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { answer, finish, morning, stop, type MorningNote } from "../src/agent/agent.ts";
import { parseCatalog } from "../src/agent/catalog.ts";
import { estimateMicros } from "../src/agent/estimate.ts";
import { loadMemory, saveMemory } from "../src/agent/memory.ts";
import { ownerServer } from "../src/agent/owner-page.ts";
import { demoCatalog, LIMIT_MICROS, liveCatalog, TOTAL_LIMIT_MICROS, WATCH } from "../src/agent/setup.ts";
import { parseClaims, readClaims, sampleFiles, type ClaimSet, type FlatFiles } from "../src/claims/files.ts";
import { boxStore, folderStore, type ClaimStore } from "../src/claims/store.ts";
import { measure } from "../src/run/measure.ts";
import { reportCard } from "../src/score/card.ts";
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
/** Which folder holds the claims, and how many there are. Never the claims themselves. */
const claimsFile = join(dir, "claims.json");
const today = (): string => new Date().toISOString().slice(0, 10);
const memory = () => loadMemory(file, process.env.SINCE ?? (mock ? "2026-12-18" : today()));
const readNote = (): MorningNote | null => getJson(noteFile) as MorningNote | null;
const say = (text: string): void => { writeFileSync(statusFile, text); console.log(text); };
/** The page reads these files while we write them, so each one appears in one step. */
function putJson(path: string, value: unknown): void { writeFileSync(`${path}.tmp`, JSON.stringify(value)); renameSync(`${path}.tmp`, path); }
function getJson(path: string): unknown { return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null; }

interface SavedClaims { store: ClaimStore["kind"]; folder: string; claims: { claim_id: string; type: string }[] }
const saved = (): SavedClaims | null => getJson(claimsFile) as SavedClaims | null;

/** Box if its connector is there. Only the agent's Sprite may use it; the worlds may not. */
function store(kind?: ClaimStore["kind"]): ClaimStore {
  if (!mock && kind !== "folder") {
    try {
      const found = JSON.parse(execFileSync("sprite-env", ["connectors", "find", "box"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })) as { match?: string; connector?: { gateway_base_url: string } };
      if (found.match === "connected" && found.connector) return boxStore(found.connector.gateway_base_url);
    } catch { /* not on a Sprite */ }
    if (kind === "Box") throw new Error("Box is not connected");
  }
  return folderStore(join(dir, "claims"));
}

let upload: { done: number; total: number; claims: SavedClaims["claims"] } | null = null;
let problem = "";
/** Without a token the agent cannot open Sprites, so it cannot test or spend. That is how the live Sprite rests. */
const canTest = (): boolean => { const token = process.env.SPRITES_TOKEN_FILE; return mock || Boolean(process.env.SPRITES_TOKEN) || Boolean(token && existsSync(token) && readFileSync(token, "utf8").trim()); };

async function addClaims(files: FlatFiles): Promise<void> {
  const target = store();
  const set = parseClaims(files);
  const claims = set.key.map(({ claim_id, type }) => ({ claim_id, type }));
  problem = "";
  upload = { done: 0, total: Object.keys(files).length, claims };
  stayAwake(true);
  try {
    const title = `Claimworlds settled claims ${new Date().toISOString().slice(0, 19).replace("T", " ").replaceAll(":", ".")}`;
    const folder = await target.save(title, files, (done, total) => { upload = { done, total, claims }; appendFileSync(join(dir, "upload.jsonl"), `${JSON.stringify({ at: Date.now(), done, total })}\n`); });
    putJson(claimsFile, { store: target.kind, folder, claims } satisfies SavedClaims);
    await check(set);
  } catch (error) {
    problem = `The claims were not saved. ${error instanceof Error ? error.message : ""}`;
    console.error(error);
  } finally { upload = null; stayAwake(false); }
}

async function loadClaims(): Promise<ClaimSet> {
  const where = saved();
  if (!where) throw new Error("there are no claims yet");
  return parseClaims(await store(where.store).load(where.folder));
}

function pageState(): unknown {
  const all = Object.values(memory().models);
  const note = readNote();
  const mine = saved();
  const is = (status: string) => all.some((e) => e.status === status);
  const phase = upload ? "uploading" : !mine ? "claims" : is("approved") ? "testing" : note?.question && (canTest() || !existsSync(answerFile)) ? "question" : existsSync(answerFile) ? "done" : is("stopped") ? "stopped" : "quiet";
  const now = getJson(phase === "done" ? answerFile : liveFile) as object | null;
  return {
    phase, mock, canTest: canTest(), note, upload, problem, store: mine?.store ?? null, claims: upload?.claims ?? mine?.claims ?? [], strategies: STRATEGIES, models: MODELS,
    status: existsSync(statusFile) ? readFileSync(statusFile, "utf8") : "", retry: all.find((e) => e.status === "stopped")?.model.id ?? null,
    run: phase === "testing" || phase === "done" ? now : null,
  };
}

/** A Sprite falls asleep when nobody is looking, which would break off a test. Elsewhere there is nothing to do. */
function stayAwake(on: boolean): void {
  try { execFileSync("sprite-env", on ? ["keep-awake", "--for", "45m"] : ["keep-awake", "--release"], { stdio: "ignore" }); } catch { /* not on a Sprite */ }
}

async function check(set?: ClaimSet): Promise<void> {
  const url = process.env.CATALOG_URL;
  if (!mock && !url) throw new Error("set CATALOG_URL to the model list behind the connector, or use --mock");
  const catalog = parseCatalog(mock ? demoCatalog() : await liveCatalog(url!));
  const claims = set ? Object.values(set.files) : saved() ? Object.values((await loadClaims()).files) : readClaims();
  const round = morning(memory(), catalog, WATCH, today(), (m) => estimateMicros(claims, { ...MODELS, strong: m }), LIMIT_MICROS);
  saveMemory(file, round.memory);
  // While a question is open, later news is added to the news that led to it.
  const before = readNote();
  const same = before?.question && before.question.modelId === round.note.question?.modelId;
  putJson(noteFile, same ? { ...before, news: before.news + round.note.news, skipped: [...before.skipped, ...round.note.skipped], question: round.note.question } : round.note);
  writeFileSync(statusFile, "");
  console.log(round.note.text);
  for (const s of round.note.skipped) console.log(`  left out: ${s.name}, ${s.reason}`);
}

async function reply(modelId: string, yes: boolean): Promise<void> {
  const answered = answer(memory(), modelId, yes, today());
  saveMemory(file, answered);
  const note = readNote();
  if (note) putJson(noteFile, { ...note, question: null });
  if (!yes) { say("Fine. I will not ask about it again."); return; }
  for (const old of [liveFile, answerFile, recordFile]) rmSync(old, { force: true });
  say("Testing now. This can take a few minutes.");
  stayAwake(true);
  try {
    const models: Models = { ...MODELS, strong: answered.models[modelId]!.model };
    const set = await loadClaims();
    const board = { models, strategies: STRATEGIES, claims: set.key };
    const { replay, decisions, spentMicros } = await measure({ mock, models, limitMicros: LIMIT_MICROS, accountCapMicros: TOTAL_LIMIT_MICROS, set, note: note ?? undefined, log: console.log, onProgress: (progress) => {
      putJson(liveFile, { ...board, ...progress });
      appendFileSync(recordFile, `${JSON.stringify({ at: Date.now(), sprites: progress.sprites, done: Object.fromEntries(Object.entries(progress.results).map(([w, r]) => [w, r.length])) })}\n`);
    } });
    putJson(answerFile, replay);
    const done = finish(memory(), modelId, reportCard(decisions), spentMicros, today());
    saveMemory(file, done.memory);
    say(mock ? `MOCK: ${done.text}` : done.text);
    const where = saved()!;
    // The owner finds the answer next to the claims. If that fails, the answer on the page still stands.
    await store(where.store).add(where.folder, `Report ${answered.models[modelId]!.model.name} ${new Date().toISOString().slice(0, 19).replaceAll(":", ".")}.md`.replaceAll("/", "-"), `${mock ? "MOCK. " : ""}${done.text}\n`).catch((error: unknown) => console.error("the report was not saved:", error));
  } catch (error) {
    const stopped = stop(memory(), modelId, error instanceof Error ? error.message.slice(0, 200) : "unknown", today());
    saveMemory(file, stopped.memory);
    say(stopped.text);
    console.error(error);
  } finally {
    stayAwake(false);
  }
}

const [command, modelId] = args;
if (command === "check") await check();
else if (command === "sample") { await addClaims(sampleFiles()); console.log(problem || `Saved ${saved()?.claims.length} claims in ${saved()?.store}`); }
else if ((command === "approve" || command === "decline") && modelId) await reply(modelId, command === "approve");
else if (command === "serve") {
  // A test cannot outlive this process, so one that still looks open was broken off.
  for (const entry of Object.values(memory().models)) if (entry.status === "approved") { const stopped = stop(memory(), entry.model.id, "the agent was restarted", today()); saveMemory(file, stopped.memory); say(stopped.text); }
  const port = Number(process.env.OWNER_PORT ?? 8081);
  const busy = (): boolean => upload !== null || Object.values(memory().models).some((e) => e.status === "approved");
  ownerServer({
    state: pageState,
    // Both check first, so a mistake is refused here and not halfway through.
    answer: (id, yes) => { if (busy() || !saved() || (yes && !canTest())) throw new Error("not now"); answer(memory(), id, yes, today()); void reply(id, yes); },
    claims: (files) => { if (busy()) throw new Error("Something is still running."); const all = files === "sample" ? sampleFiles() : files; parseClaims(all); void addClaims(all); },
  }).listen(port, process.env.HOST ?? "localhost", () => console.log(`Owner page on http://localhost:${port}. Keep its URL private.`));
} else { console.error("Use: check, sample, serve, approve <model id>, decline <model id>"); process.exitCode = 1; }
