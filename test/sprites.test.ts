import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import { claimFiles, readClaims } from "../src/claims/files.ts";
import { bundle, runOnSprites, split } from "../src/run/sprites.ts";
import { reportCard } from "../src/score/card.ts";
import type { Decision } from "../src/score/decide.ts";
import type { Score } from "../src/score/score.ts";
import { Sprites, SpritesError } from "../src/sprites/client.ts";
import { MODELS } from "../src/world/strategies.ts";

/** Behaves like the Sprites API as its documentation describes it, with a folder for every Sprite. Not proof that the real one agrees. */
async function fakeSprites(t: TestContext, options: { breakWorld?: string; credit?: number; used?: number } = {}) {
  const root = mkdtempSync(join(tmpdir(), "cw-sprites-"));
  const calls: string[] = [];
  const closed = new Set<string>();
  const snapshots = new Map<string, string>();
  let broken = false;
  const model = createServer((_req, res) => { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify({ choices: [{ message: { content: '{"decision":"pay","payout_cents":100,"reasons":["fake"]}' } }], usage: { prompt_tokens: 900, completion_tokens: 50 } })); }).listen(0);
  await new Promise((r) => model.once("listening", r));
  t.after(() => { model.close(); rmSync(root, { recursive: true, force: true }); });
  const modelUrl = `http://localhost:${(model.address() as AddressInfo).port}/chat/completions`;
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

  const fetcher = (async (input: unknown, init?: RequestInit) => {
    const url = new URL(String(input));
    const [, , name = "", action = "", sub = ""] = url.pathname.split("/").slice(1);
    const dir = join(root, name);
    calls.push(`${init?.method} ${name} ${action}`.trim());
    if (init?.method === "POST" && !name) { const { name: made } = JSON.parse(String(init.body)); mkdirSync(join(root, made)); return json({ name: made }); }
    if (!existsSync(dir)) return json({ error: "not_found" }, 404);
    if (init?.method === "DELETE") { rmSync(dir, { recursive: true }); return json({}); }
    if (action === "fs") { const file = join(dir, url.searchParams.get("path")!); mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, String(init?.body)); return json({}); }
    if (action === "policy") { assert.equal(sub, "network"); closed.add(name); return json({}); }
    const body = JSON.parse(String(init?.body));
    if (action === "checkpoint") { const shot = join(root, `.shot-${body.id}`); cpSync(dir, shot, { recursive: true }); snapshots.set(body.id, shot); return new Response('{"type":"sprite_status"}\n{"type":"checkpoint"}\n'); }
    if (action === "fork") { cpSync(snapshots.get(body.id)!, join(root, body.new_sprite_name), { recursive: true }); if (closed.has(name)) closed.add(body.new_sprite_name); return new Response('{"type":"fork"}\n'); }
    assert.equal(action, "exec");
    const [program, ...args] = body.argv as string[];
    if (args[1]?.includes("total_credits")) return json({ type: "exec", exit_status: 0, stdout: JSON.stringify({ left: options.credit ?? 5, used: options.used ?? 0 }), stderr: "" });
    if (args[1]?.includes("sprite-env")) return json({ type: "exec", exit_status: 0, stdout: "http://sprite.internal/v1/gateway/openrouter/x/chat/completions\n", stderr: "" });
    const env = { PATH: process.env.PATH, ...body.env, ...(body.env?.HOME_DIR ? { HOME_DIR: join(dir, body.env.HOME_DIR) } : {}), ...(body.env?.CHAT_URL ? { CHAT_URL: modelUrl } : {}) };
    if (args[0] === "src/world/main.ts") {
      assert.ok(closed.has(name), "a world must be closed before it starts");
      if (options.breakWorld && name.endsWith(options.breakWorld)) return json({ type: "error", error: "exec_timeout" });
      if (!broken && name.endsWith("w3")) { broken = true; return json({ type: "error", error: "connection lost" }); }
    }
    return new Promise<Response>((resolve) => execFile(program!, args, { cwd: body.dir ? join(dir, body.dir) : dir, env }, (error, stdout, stderr) => resolve(json({ type: "exec", exit_status: error ? 1 : 0, stdout, stderr }))));
  }) as typeof fetch;
  return { sprites: new Sprites("fm2_test", { fetch: fetcher, base: "http://api.test/v1", pause: async () => {} }), calls, left: () => readdirSync(root).filter((n) => !n.startsWith(".")) };
}

const some = (n: number) => Object.fromEntries(Object.entries(claimFiles()).slice(0, n));

test("what is shipped to a world holds no key, no answers and no other code", () => {
  const files = bundle(claimFiles());
  assert.ok(Object.keys(files).every((n) => n === "package.json" || n.startsWith("src/world/") || n.startsWith("claims/")));
  assert.equal(new Set(Object.keys(files).filter((n) => n.startsWith("claims/")).map((n) => n.split("/")[1])).size, 24);
  const text = Object.values(files).join("\n");
  assert.ok(!/data\/key|answers\.json|calibration|holdout/.test(text));
  for (const { claim_id, payout_cents } of JSON.parse(readFileSync("data/key/answers.json", "utf8"))) if (payout_cents) assert.ok(!text.includes(String(payout_cents)), claim_id);
});

test("five closed worlds run real worker code, survive one interruption and are all removed", async (t) => {
  const fake = await fakeSprites(t);
  const only = ["auto-01", "auto-02"];
  const { worlds, spentMicros } = await runOnSprites(fake.sprites, { runId: "t", models: MODELS, limitMicros: 5_000_000, claims: some(2) });
  assert.deepEqual([...worlds.keys()].sort(), [1, 2, 3, 4, 5]);
  for (const results of worlds.values()) assert.deepEqual(results.map((r) => r.claim_id), only);
  assert.equal(spentMicros, [...worlds.values()].flat().reduce((s, r) => s + r.cost_micros, 0));
  assert.equal(fake.calls.filter((c) => c.endsWith(" fork")).length, 5);
  assert.deepEqual(fake.left(), []);
});

test("if one world never finishes there is no result, and everything is still removed", async (t) => {
  const fake = await fakeSprites(t, { breakWorld: "w5" });
  await assert.rejects(runOnSprites(fake.sprites, { runId: "t", models: MODELS, limitMicros: 5_000_000, claims: some(1) }));
  assert.deepEqual(fake.left(), []);
});

test("an empty model account is noticed before any world opens", async (t) => {
  const fake = await fakeSprites(t, { credit: 0 });
  await assert.rejects(runOnSprites(fake.sprites, { runId: "t", models: MODELS, limitMicros: 5_000_000, claims: claimFiles() }), /holds \$0\.00/);
  assert.equal(fake.calls.filter((c) => c.endsWith(" fork")).length, 0);
  assert.deepEqual(fake.left(), []);
});

test("all tests together stay under the total cap", async (t) => {
  const run = async (used: number) => { const fake = await fakeSprites(t, { used }); return { fake, done: runOnSprites(fake.sprites, { runId: "t", models: MODELS, limitMicros: 2_700_000, accountCapMicros: 3_000_000, claims: claimFiles() }) }; };
  const full = await run(2.5);
  await assert.rejects(full.done, /\$0\.50 is left under the total cap of \$3\.00/);
  assert.equal(full.fake.calls.filter((c) => c.endsWith(" fork")).length, 0);
  assert.deepEqual(full.fake.left(), []);
});

test("shares never add up to more than the limit", () => {
  const shares = split(9_000_000, readClaims(), MODELS);
  assert.ok([...shares.values()].reduce((a, b) => a + b, 0) <= 9_000_000);
  assert.ok(shares.get(2)! > shares.get(1)! && shares.get(1)! > shares.get(3)!);
});

test("busy answers are retried, commands are not, and the token stays out of errors", async () => {
  let n = 0;
  const once = (status: number, body: unknown, then: unknown) => new Sprites("fm2_secret", { pause: async () => {}, fetch: (async () => (n++ === 0 ? new Response(JSON.stringify(body), { status }) : new Response(JSON.stringify(then)))) as typeof fetch });
  await once(409, { error: "fork_source_busy" }, { type: "fork" }).fork("a", "v", "b");
  assert.equal(n, 2);
  n = 0;
  await assert.rejects(once(429, { error: "rate_limited" }, {}).exec("a", ["true"]), (e: Error) => e instanceof SpritesError && !e.message.includes("secret"));
  assert.equal(n, 1);
  n = 0;
  await assert.rejects(once(200, { type: "error", error: "sprite_create_failed" }, {}).create("a"), /sprite_create_failed/);
});

test("the report card says plus, minus, same or unclear", () => {
  const s = (over: number, failed = 0): Score => ({ claims: 4, exact: 0, failed, overpaid_cents: over, underpaid_cents: 0, model_cost_micros: 0, error_cost_micros: 0 });
  const row = (today: [number, number], next: [number, number], failed = 0) => reportCard([{ type: "auto", verdict: "keep", candidate: 1, why: "", calibration: { 1: s(today[0]), 2: s(next[0], failed) }, holdout: { 1: s(today[1]), 2: s(next[1]) } } satisfies Decision])[0]!;
  assert.deepEqual([row([500, 500], [100, 500]).sign, row([500, 500], [100, 500]).saved_cents], ["plus", 400]);
  assert.deepEqual([row([0, 0], [0, 300]).sign, row([0, 0], [0, 300]).saved_cents], ["minus", -300]);
  assert.equal(row([500, 0], [0, 100]).sign, "unclear");
  assert.equal(row([5, 5], [5, 5]).sign, "same");
  assert.equal(row([5, 5], [5, 5], 1).sign, "minus");
});
