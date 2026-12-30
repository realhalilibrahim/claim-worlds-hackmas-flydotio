import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { connect, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildReplay } from "../src/score/replay.ts";
import type { KeyEntry } from "../src/score/score.ts";
import { pageServer } from "../src/server.ts";
import type { Result } from "../src/world/worker.ts";

test("the server shows the page and the replay, and nothing else", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "cw-server-"));
  const replay = join(dir, "replay.json");
  writeFileSync(replay, "{}");
  const server = pageServer("web", replay).listen(0);
  await new Promise((r) => server.once("listening", r));
  t.after(() => { server.close(); rmSync(dir, { recursive: true, force: true }); });
  const { port } = server.address() as AddressInfo;
  const base = `http://localhost:${port}`;
  assert.equal((await fetch(`${base}/`)).status, 200);
  assert.equal((await fetch(`${base}/replay.json`)).status, 200);
  assert.equal((await fetch(`${base}/`, { method: "POST" })).status, 405);
  // Sent raw, because fetch would tidy the path up before sending it.
  const raw = (path: string) => new Promise<string>((resolve, reject) => {
    let text = "";
    const socket = connect(port, "localhost", () => socket.write(`GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`));
    socket.on("data", (d) => { text += String(d); }).on("end", () => resolve(text)).on("error", reject);
  });
  for (const path of ["/../data/key/answers.json", "/%2e%2e/data/key/answers.json", "/..%2fpackage.json", "/%", "/missing.html", "/owner.html", "/owner.js"])
    assert.match(await raw(path), /^HTTP\/1\.1 404/, path);
});

test("a replay holds every claim, its file and its decision", () => {
  const key = JSON.parse(readFileSync("data/key/answers.json", "utf8")) as KeyEntry[];
  const results: Result[] = key.map((k) => ({ claim_id: k.claim_id, world: 1, model: "m", status: "answered", decision: k.decision, payout_cents: k.payout_cents, reasons: [], cost_micros: 0, attempts: 1, finished_ms: 0 }));
  const replay = buildReplay({ mock: true, measuredOn: null, key, worlds: new Map([[1, results], [2, results]]) });
  assert.equal(replay.claims.length, 24);
  assert.ok(replay.claims.every((c) => c.documents["policy.txt"]));
  assert.deepEqual(replay.decisions.map((d) => d.verdict), ["keep", "keep", "keep"]);
});
