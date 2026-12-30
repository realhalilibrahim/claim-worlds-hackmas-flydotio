import assert from "node:assert/strict";
import { test } from "node:test";
import { isSample, parseClaims, sampleFiles, sampleSet } from "../src/claims/files.ts";
import { boxStore } from "../src/claims/store.ts";

test("an upload of the sample claims gives back exactly the sample", () => {
  const set = parseClaims(sampleFiles());
  assert.deepEqual(set.files, sampleSet().files);
  const plain = sampleSet().key.map(({ claim_id, type, split, decision, payout_cents }) => ({ claim_id, type, split, decision, payout_cents }));
  assert.deepEqual([...set.key].sort((a, b) => a.claim_id.localeCompare(b.claim_id)), plain.sort((a, b) => a.claim_id.localeCompare(b.claim_id)));
});

test("an owner's own claims are never taken for the sample, so they are never shown in public", () => {
  assert.equal(isSample(parseClaims(sampleFiles())), true);
  const changed = sampleFiles();
  changed["auto-01/policy.txt"] += " ";
  assert.equal(isSample(parseClaims(changed)), false);
  const extra = { ...sampleFiles(), "auto-01/letter.txt": "private" };
  assert.equal(isSample(parseClaims(extra)), false);
  assert.equal(isSample(parseClaims({ "settled.csv": "claim,settled\nauto-1,1\nauto-2,2", "auto-1/a.txt": "x", "auto-2/a.txt": "x" })), false);
});

test("a bad upload is refused in plain words", () => {
  const ok = { "settled.csv": "claim,settled\nauto-1,10.50\nauto-2,0", "auto-1/a.txt": "x", "auto-2/a.txt": "x" };
  assert.deepEqual(parseClaims(ok).key.map((k) => [k.split, k.decision, k.payout_cents]), [["calibration", "pay", 1050], ["holdout", "deny", 0]]);
  assert.throws(() => parseClaims({ "auto-1/a.txt": "x" }), /settled\.csv/);
  assert.throws(() => parseClaims({ ...ok, "auto-3/a.txt": "x" }), /no amount for auto-3/);
  assert.throws(() => parseClaims({ ...ok, "../../etc/passwd": "x" }), /does not fit/);
  assert.throws(() => parseClaims({ "settled.csv": "claim,settled\nauto-1,1", "auto-1/a.txt": "x" }), /only one auto claim/);
  assert.throws(() => parseClaims({ ...ok, "auto-1/a.txt": "x".repeat(20_001) }), /too long/);
});

test("claims go to Box and come back the same, also when Box is busy", async () => {
  const items = new Map<string, { id: string; type: string; name: string; parent: string; text?: string }>();
  let n = 0;
  const box = (async (input: unknown, init?: RequestInit) => {
    const { pathname } = new URL(String(input));
    if (++n % 9 === 0) return new Response("", { status: 429 });
    const make = (type: string, a: { name: string; parent: { id: string } }, text?: string) => { const id = String(items.size + 1); items.set(id, { id, type, name: a.name, parent: a.parent.id, ...(text === undefined ? {} : { text }) }); return Response.json({ id, type, name: a.name }, { status: 201 }); };
    if (pathname === "/box/2.0/folders") return make("folder", JSON.parse(String(init?.body)));
    if (pathname === "/box/upload/files/content") { const form = init?.body as FormData; return make("file", JSON.parse(String(form.get("attributes"))), await (form.get("file") as Blob).text()); }
    const [, folder] = /folders\/(\d+)\/items/.exec(pathname) ?? [];
    if (folder) return Response.json({ entries: [...items.values()].filter((i) => i.parent === folder) });
    return new Response(items.get(/files\/(\d+)\/content/.exec(pathname)![1]!)!.text);
  }) as typeof fetch;
  const store = boxStore("http://sprite.internal/box/", box, async () => {});
  const seen: number[] = [];
  const folder = await store.save("Claims", sampleFiles(), (done) => seen.push(done));
  assert.equal(seen.at(-1), Object.keys(sampleFiles()).length);
  await store.add(folder, "Report.md", "x");
  assert.deepEqual(await store.load(folder), sampleFiles());
});
