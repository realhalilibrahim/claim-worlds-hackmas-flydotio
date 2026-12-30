import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const readClaims = (dir = "data/claims"): Record<string, string>[] =>
  readdirSync(dir).sort().map((id) => Object.fromEntries(readdirSync(join(dir, id)).map((n) => [n, readFileSync(join(dir, id, n), "utf8")])));
