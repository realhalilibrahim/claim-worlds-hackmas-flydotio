import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { KeyEntry } from "../score/score.ts";
import type { ClaimType } from "./types.ts";

/** Path to text, such as "auto-01/policy.txt", plus "settled.csv" with what was really paid. */
export type FlatFiles = Record<string, string>;
export interface ClaimSet { files: Record<string, Record<string, string>>; key: KeyEntry[] }

const TYPES: ClaimType[] = ["auto", "property", "medical"];
const MAX_CLAIMS = 60;
const MAX_CHARS = 20_000;

export const readClaims = (dir = "data/claims"): Record<string, string>[] => Object.values(claimFiles(dir));

export const claimFiles = (dir = "data/claims"): ClaimSet["files"] =>
  Object.fromEntries(readdirSync(dir).sort().map((id) => [id, Object.fromEntries(readdirSync(join(dir, id)).map((n) => [n, readFileSync(join(dir, id, n), "utf8")]))]));

export const sampleSet = (): ClaimSet => ({ files: claimFiles(), key: JSON.parse(readFileSync("data/key/answers.json", "utf8")) as KeyEntry[] });

/** The sample claims in the form an owner would upload them. */
export function sampleFiles(): FlatFiles {
  const { files, key } = sampleSet();
  const flat: FlatFiles = { "settled.csv": ["claim,settled", ...key.map((k) => `${k.claim_id},${(k.payout_cents / 100).toFixed(2)}`)].join("\n") + "\n" };
  for (const [id, docs] of Object.entries(files)) for (const [name, text] of Object.entries(docs)) flat[`${id}/${name}`] = text;
  return flat;
}

/** Checks an upload and says in plain words what is wrong with it. The first half of each type chooses, the second half checks. */
export function parseClaims(flat: FlatFiles): ClaimSet {
  const csv = flat["settled.csv"];
  if (csv === undefined) throw new Error("The folder needs a file called settled.csv, with the columns claim and settled.");
  const files: ClaimSet["files"] = {};
  for (const [path, text] of Object.entries(flat)) {
    if (path === "settled.csv") continue;
    const match = /^([a-z]+-[a-z0-9]+)\/([a-z0-9-]+\.txt)$/.exec(path);
    if (!match) throw new Error(`"${path.slice(0, 80)}" does not fit. Use one folder per claim, such as auto-01, with .txt files inside.`);
    if (typeof text !== "string" || text.length > MAX_CHARS) throw new Error(`"${path}" is too long.`);
    (files[match[1]!] ??= {})[match[2]!] = text;
  }
  const settled = new Map(csv.trim().split(/\r?\n/).slice(1).map((line) => { const [id, amount] = line.split(","); return [id?.trim() ?? "", amount?.trim() ?? ""] as const; }));
  const ids = Object.keys(files).sort();
  if (ids.length === 0 || ids.length > MAX_CLAIMS) throw new Error(`Add between 1 and ${MAX_CLAIMS} claims.`);
  const key: KeyEntry[] = [];
  for (const type of TYPES) {
    const same = ids.filter((id) => id.startsWith(`${type}-`));
    if (same.length === 1) throw new Error(`There is only one ${type} claim. Each type needs at least two.`);
    same.forEach((id, i) => {
      const amount = settled.get(id);
      if (!amount || !/^\d+(\.\d{1,2})?$/.test(amount)) throw new Error(`settled.csv has no amount for ${id}.`);
      const cents = Math.round(Number(amount) * 100);
      key.push({ claim_id: id, type, split: i < Math.ceil(same.length / 2) ? "calibration" : "holdout", decision: cents > 0 ? "pay" : "deny", payout_cents: cents });
    });
  }
  if (key.length !== ids.length) throw new Error("Claim folders must start with auto-, property- or medical-.");
  return { files, key };
}

/** Only the claims in this repository may ever appear on the public page. */
export function isSample(set: ClaimSet): boolean {
  const sample = sampleFiles();
  const ids = Object.keys(set.files);
  return ids.length === new Set(Object.keys(sample).filter((p) => p !== "settled.csv").map((p) => p.split("/")[0])).size
    && ids.every((id) => Object.entries(set.files[id]!).every(([name, text]) => sample[`${id}/${name}`] === text));
}
