import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { documents } from "../src/claims/documents.ts";
import { settle } from "../src/claims/rules.ts";
import { CLAIMS } from "../src/claims/set.ts";

rmSync("data/claims", { recursive: true, force: true });
rmSync("data/key", { recursive: true, force: true });
mkdirSync("data/key", { recursive: true });
for (const claim of CLAIMS) {
  const dir = `data/claims/${claim.id}`;
  mkdirSync(dir, { recursive: true });
  for (const [name, text] of Object.entries(documents(claim))) writeFileSync(`${dir}/${name}`, text);
}
const key = CLAIMS.map((c) => ({ claim_id: c.id, type: c.type, split: c.split, tests: c.tests, ...settle(c) }));
writeFileSync("data/key/answers.json", `${JSON.stringify(key, null, 2)}\n`);
console.log(`${key.length} claims written`);
