import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CallModel } from "../world/models.ts";
import { MODELS, STRATEGIES, type Models } from "../world/strategies.ts";
import { readResults, runWorld, type Result } from "../world/worker.ts";

/** Folders in place of Sprites. Good for development, and only ever used with the stand-in model. */
export async function runLocally(callModel: CallModel, models: Models = MODELS): Promise<Map<number, Result[]>> {
  const root = mkdtempSync(join(tmpdir(), "claimworlds-"));
  const worlds = new Map<number, Result[]>();
  try {
    await Promise.all(STRATEGIES.map(async (strategy) => {
      const dir = join(root, `w${strategy.world}`);
      cpSync("data/claims", join(dir, "claims"), { recursive: true });
      const outcome = await runWorld(dir, strategy, callModel, 10_000_000, models);
      if (!outcome.finished) throw new Error(`world ${strategy.world} did not finish`);
      worlds.set(strategy.world, readResults(join(dir, "results.jsonl")));
    }));
    return worlds;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
