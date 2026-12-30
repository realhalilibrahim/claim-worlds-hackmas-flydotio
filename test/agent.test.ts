import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { answer, finish, morning, stop } from "../src/agent/agent.ts";
import { parseCatalog, type ModelNews } from "../src/agent/catalog.ts";
import { estimateMicros } from "../src/agent/estimate.ts";
import { emptyMemory, loadMemory, saveMemory, type Memory } from "../src/agent/memory.ts";
import { ownerServer } from "../src/agent/owner-page.ts";
import { demoCatalog, WATCH } from "../src/agent/setup.ts";
import { triage } from "../src/agent/triage.ts";
import { parseClaims, readClaims } from "../src/claims/files.ts";
import { MODELS } from "../src/world/strategies.ts";

const OPUS = "anthropic/claude-opus-5.6";
const SONNET = "anthropic/claude-sonnet-5.6";
const model = (id: string, input = 2, output = 10, extra: Partial<ModelNews> = {}): ModelNews => ({ id, name: id, released: "2026-12-21", readsText: true, inMicrosPerToken: input, outMicrosPerToken: output, ...extra });
const round = (memory: Memory, news: ModelNews[], on = "2026-12-30") => morning(memory, news, WATCH, on, () => 2_000_000, 9_000_000);
const start = () => round(emptyMemory("2026-12-18"), parseCatalog(demoCatalog()));

test("one question comes out of a week of real news", () => {
  const { note } = start();
  assert.equal(note.news, 12);
  assert.equal(note.question?.modelId, OPUS);
  assert.ok(note.skipped.length === 9 && note.skipped.every((s) => s.reason));
  assert.match(note.text, /^Good morning\. 12 new models.*about \$2\.00, and never more than \$9\.00\. Shall I start\?$/);
});

test("an open question is repeated, not joined by a second one", () => {
  const second = round(start().memory, [], "2026-12-31");
  assert.equal(second.note.question?.modelId, OPUS);
  assert.match(second.note.text, /still waiting for your answer/);
  assert.equal(Object.values(second.memory.models).filter((e) => e.status === "asked").length, 1);
});

test("after a no, the next model gets its turn and the first never returns", () => {
  let memory = answer(start().memory, OPUS, false, "2026-12-30");
  const asked: (string | undefined)[] = [];
  for (let day = 0; day < 4; day++) {
    const next = round(memory, parseCatalog(demoCatalog()));
    const id = next.note.question?.modelId;
    asked.push(id);
    memory = id ? answer(next.memory, id, false, "2026-12-31") : next.memory;
  }
  assert.deepEqual(asked, [SONNET, "google/gemini-helium", undefined, undefined]);
});

test("nothing new is asked while a test runs", () => {
  const memory = answer(start().memory, OPUS, true, "2026-12-30");
  const { note } = round(memory, [model("openai/gpt-new")]);
  assert.equal(note.question, null);
  assert.match(note.text, /I am testing Claude Opus 5\.6/);
});

test("only an open question can be answered, and only once", () => {
  const { memory } = start();
  for (const id of [SONNET, "meta/muse-glimmer-1.5", "nobody/nothing", "__proto__", "constructor"]) assert.throws(() => answer(memory, id, true, "2026-12-30"), id);
  const yes = answer(memory, OPUS, true, "2026-12-30");
  assert.throws(() => answer(yes, OPUS, true, "2026-12-30"));
  assert.throws(() => finish(memory, OPUS, [], 0, "2026-12-30"), /not approved/);
});

test("a finished test is remembered in words and numbers, a broken one gives no advice", () => {
  const yes = answer(start().memory, OPUS, true, "2026-12-30");
  const row = { type: "auto", sign: "minus", saved_cents: -31000, model_cost_micros: 0, claims: 8, verdict: "switch", world: 4 } as const;
  const done = finish(yes, OPUS, [row], 1_980_000, "2026-12-30");
  assert.equal(done.memory.models[OPUS]?.status, "tested");
  assert.match(done.text, /for \$1\.98\. Auto: a minus, \$310\.00 more paid wrongly, so switch to world 4\. Nothing has been changed/);
  const broken = stop(yes, OPUS, "budget reached", "2026-12-30");
  assert.match(broken.text, /no advice/);
  assert.notEqual(round(broken.memory, []).note.question?.modelId, OPUS);
});

test("a quiet morning says so, and old models are not news", () => {
  const { note, memory } = round(emptyMemory("2026-12-18"), [model("openai/gpt-old", 2, 10, { released: "2026-12-17" })]);
  assert.equal(note.text, "Good morning. No new models since yesterday. Nothing needs you today.");
  assert.deepEqual(memory.models, {});
});

test("every rule for leaving a model out", () => {
  const reason = (m: ModelNews) => { const t = triage(m, WATCH); return t.worth ? "worth" : t.reason; };
  assert.equal(reason(model("openai/gpt-7")), "worth");
  assert.match(reason(model("other/x")), /do not use/);
  assert.match(reason(model("~openai/gpt-latest")), /another listing/);
  assert.match(reason(model("openai/gpt-7:free")), /another listing/);
  assert.match(reason(model("google/painter", 2, 10, { readsText: false })), /text only/);
  assert.match(reason(model("openai/gpt-7-healthcare")), /different job/);
  assert.match(reason(model("openai/preview", 0, 0)), /free preview/);
  assert.match(reason(model("openai/huge", 20, 100)), /costs more/);
  assert.match(reason(model(MODELS.cheap.id)), /already part/);
});

test("a strange model list is refused, strange entries are left out", () => {
  assert.throws(() => parseCatalog({ error: "no" }));
  assert.throws(() => parseCatalog(null));
  assert.equal(parseCatalog({ data: [{ id: 5 }, null, { id: "a/b", created: 1, pricing: {} }] }).length, 0);
});

test("the estimate follows the price of the model under test", () => {
  const claims = readClaims();
  const cheap = estimateMicros(claims, { ...MODELS, strong: model("a/b", 1, 5) });
  const dear = estimateMicros(claims, MODELS);
  assert.ok(cheap < dear && dear > 600_000 && dear < 2_000_000, String(dear));
});

test("memory survives a restart, and a damaged file is not replaced", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "cw-memory-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "memory.json");
  const { memory } = start();
  saveMemory(file, memory);
  assert.deepEqual(loadMemory(file, "2030-01-01"), memory);
  writeFileSync(file, "{");
  assert.throws(() => loadMemory(file, "2030-01-01"));
  assert.equal(readFileSync(file, "utf8"), "{");
});

test("only the owner's own page can say yes, and it serves nothing else", async (t) => {
  const answers: [string, boolean][] = [];
  let uploads = 0;
  const server = ownerServer({ state: () => ({ note: "<script>" }), answer: (id, yes) => { if (answers.length) throw new Error("again"); answers.push([id, yes]); }, claims: (files) => { if (files !== "sample") parseClaims(files); uploads += 1; } }).listen(0);
  await new Promise((r) => server.once("listening", r));
  t.after(() => server.close());
  const url = `http://localhost:${(server.address() as AddressInfo).port}`;
  const html = await (await fetch(url)).text();
  assert.ok(html.includes("Yes, start the test"));
  assert.match((await fetch(`${url}/state.json`)).headers.get("content-type") ?? "", /^application\/json/);
  for (const path of ["/owner.js", "/replay.json", "/data/key/answers.json", "/assets/../../package.json"]) assert.equal((await fetch(url + path)).status, 404, path);
  const post = (site: string, body: string) => fetch(`${url}/answer`, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded", "Sec-Fetch-Site": site }, body });
  const yes = new URLSearchParams({ model: OPUS, answer: "yes" }).toString();
  assert.equal((await post("cross-site", yes)).status, 403);
  assert.equal((await fetch(`${url}/answer?${yes}`)).status, 404);
  assert.equal((await post("same-origin", `${yes}&x=${"x".repeat(2000)}`)).status, 413);
  assert.equal((await post("same-origin", "model=a&answer=maybe")).status, 400);
  assert.deepEqual(answers, []);
  assert.equal((await post("same-origin", yes)).status, 202);
  assert.equal((await post("same-origin", yes)).status, 409);
  assert.deepEqual(answers, [[OPUS, true]]);
  const send = (site: string, body: unknown) => fetch(`${url}/claims`, { method: "POST", headers: { "Content-Type": "application/json", "Sec-Fetch-Site": site }, body: JSON.stringify(body) });
  assert.equal((await send("cross-site", { sample: true })).status, 403);
  const refused = await send("same-origin", { files: { "../x.txt": "a", "settled.csv": "" } });
  assert.equal(refused.status, 400);
  assert.match(await refused.text(), /One folder per claim|one folder per claim/);
  assert.equal(uploads, 0);
  assert.equal((await send("same-origin", { sample: true })).status, 202);
  assert.equal(uploads, 1);
});
