import assert from "node:assert/strict";
import { appendFileSync, cpSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { Budget } from "../src/score/budget.ts";
import { parseAnswer } from "../src/world/answer.ts";
import { gatewayModel, mockModel, NotBilled, worstCaseMicros, type CallModel } from "../src/world/models.ts";
import { buildPrompt } from "../src/world/prompt.ts";
import { MODELS, pickModel, STRATEGIES } from "../src/world/strategies.ts";
import { readResults, runWorld } from "../src/world/worker.ts";

function world(t: TestContext, only?: string[]): string {
  const dir = mkdtempSync(join(tmpdir(), "cw-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const id of only ?? readdirSync("data/claims")) cpSync(`data/claims/${id}`, join(dir, "claims", id), { recursive: true });
  return dir;
}
const strong = STRATEGIES[1]!;
const good = '{"decision":"pay","payout_cents":100,"reasons":[]}';

test("only a complete, consistent answer is accepted", () => {
  assert.equal(parseAnswer(`Here it is:\n\`\`\`json\n${good}\n\`\`\``)?.payout_cents, 100);
  for (const bad of ["", "pay 100", '{"decision":"pay"', '{"decision":"pay","payout_cents":"100"}', '{"decision":"pay","payout_cents":10.5}', '{"decision":"pay","payout_cents":-1}', '{"decision":"deny","payout_cents":5}', '{"decision":"pay","payout_cents":0}', '{"decision":"maybe","payout_cents":1}'])
    assert.equal(parseAnswer(bad), null, bad);
});

test("a full mock world answers all 24 claims once", async (t) => {
  const dir = world(t);
  assert.deepEqual(await runWorld(dir, strong, mockModel, 1_000_000), { finished: true, spentMicros: 0 });
  assert.equal(new Set(readResults(join(dir, "results.jsonl")).map((r) => r.claim_id)).size, 24);
});

test("a stopped world carries on, and ignores a line cut off mid-write", async (t) => {
  const dir = world(t, ["auto-01", "auto-02"]);
  const file = join(dir, "results.jsonl");
  let calls = 0;
  const model: CallModel = async () => { calls += 1; return { text: good, costMicros: 7 }; };
  await runWorld(dir, strong, model, 1_000_000);
  assert.equal(calls, 2);
  assert.deepEqual(await runWorld(dir, strong, model, 1_000_000), { finished: true, spentMicros: 14 });
  assert.equal(calls, 2);
  appendFileSync(file, '{"claim_id":"auto-');
  assert.equal(readResults(file).length, 2);
  cpSync("data/claims/auto-03", join(dir, "claims", "auto-03"), { recursive: true });
  await runWorld(dir, strong, model, 1_000_000);
  assert.deepEqual(readResults(file).map((r) => r.claim_id), ["auto-01", "auto-02", "auto-03"]);
});

test("bad answers get one retry, then count as failed with their cost", async (t) => {
  const dir = world(t, ["auto-01"]);
  await runWorld(dir, strong, async () => ({ text: "no idea", costMicros: 5 }), 1_000_000);
  const [result] = readResults(join(dir, "results.jsonl"));
  assert.deepEqual([result?.status, result?.attempts, result?.cost_micros], ["failed", 2, 10]);
});

test("a call the model never saw is not held against the model", async (t) => {
  const dir = world(t, ["auto-01"]);
  const waits: number[] = [];
  const pause = async (ms: number) => { waits.push(ms); };
  const noCredit = await runWorld(dir, strong, async () => { throw new NotBilled("402: no credit", false); }, 1_000_000, MODELS, pause);
  assert.deepEqual([noCredit.finished, noCredit.problem, noCredit.spentMicros, waits.length], [false, "402: no credit", 0, 0]);
  assert.deepEqual(readResults(join(dir, "results.jsonl")), []);
  let calls = 0;
  const busyTwice: CallModel = async () => { if (++calls < 3) throw new NotBilled("429", true); return { text: good, costMicros: 5 }; };
  assert.equal((await runWorld(dir, strong, busyTwice, 1_000_000, MODELS, pause)).finished, true);
  assert.deepEqual([waits.length, readResults(join(dir, "results.jsonl"))[0]?.attempts], [2, 1]);
  const always = await runWorld(world(t, ["auto-01"]), strong, async () => { throw new NotBilled("503", true); }, 1_000_000, MODELS, pause);
  assert.equal(always.finished, false);
});

test("a broken connection is counted in full", async (t) => {
  const { spentMicros } = await runWorld(world(t, ["auto-01"]), strong, async () => { throw new Error("socket closed"); }, 1_000_000);
  assert.ok(spentMicros > 0);
});

test("five greedy worlds together never pass the limit", async (t) => {
  const limit = 1_000_000;
  const budget = new Budget(limit);
  let billed = 0;
  // Every call costs exactly the worst case, and every answer is bad, so each world also retries.
  const greedy: CallModel = async (r) => { const costMicros = worstCaseMicros(r); billed += costMicros; return { text: "", costMicros }; };
  await Promise.all(STRATEGIES.map(async (s) => {
    const share = budget.allocate(s.name, limit / 5);
    const { spentMicros } = await runWorld(world(t), s, greedy, share);
    budget.settle(s.name, spentMicros);
  }));
  assert.ok(billed > 0 && billed <= limit, String(billed));
  assert.equal(budget.availableMicros, limit - billed);
});

test("the budget refuses a share that does not fit", () => {
  const budget = new Budget(100, 40);
  budget.allocate("a", 50);
  assert.throws(() => budget.allocate("b", 11));
  assert.throws(() => budget.settle("a", 51));
  budget.settle("a", 20);
  assert.equal(budget.availableMicros, 40);
});

test("world 4 sends simple files to the cheap model and the rest to the strong one", () => {
  const mixed = STRATEGIES[3]!;
  assert.equal(pickModel(mixed, ["policy.txt", "claim-form.txt", "invoice-1.txt"]), MODELS.cheap);
  assert.equal(pickModel(mixed, ["policy.txt", "claim-form.txt", "invoice-1.txt", "letter.txt"]), MODELS.strong);
});

test("worlds 2 and 5 differ only in their instructions", () => {
  const files = { "policy.txt": "x" };
  assert.equal(buildPrompt("current", files).user, buildPrompt("updated", files).user);
  assert.notEqual(buildPrompt("current", files).system, buildPrompt("updated", files).system);
});

test("the gateway call carries no credential and prices real usage", async () => {
  let seen: RequestInit | undefined;
  const fake = (async (_url: unknown, init?: RequestInit) => { seen = init; return Response.json({ choices: [{ message: { content: good } }], usage: { prompt_tokens: 1000, completion_tokens: 100 } }); }) as typeof fetch;
  const reply = await gatewayModel("http://gateway.test/chat", fake)({ model: MODELS.strong, system: "s", user: "u" });
  assert.equal(reply.costMicros, 6000);
  assert.ok(!Object.keys(seen?.headers ?? {}).some((h) => /auth|key/i.test(h)));
  const refuse = (async () => new Response("", { status: 429 })) as typeof fetch;
  await assert.rejects(gatewayModel("http://gateway.test/chat", refuse)({ model: MODELS.cheap, system: "s", user: "u" }), NotBilled);
});
