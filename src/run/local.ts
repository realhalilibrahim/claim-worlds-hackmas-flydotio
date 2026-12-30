import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { claimFiles, type ClaimSet } from "../claims/files.ts";
import type { CallModel } from "../world/models.ts";
import { MODELS, STRATEGIES, type Models } from "../world/strategies.ts";
import { readResults, runWorld, type Result } from "../world/worker.ts";
import type { Progress } from "./sprites.ts";

/** Folders in place of Sprites. Good for development, and only ever used with the stand-in model. MOCK_PACE_MS slows it down, to look at the page. */
export async function runLocally(callModel: CallModel, models: Models = MODELS, onProgress: (progress: Progress) => void = () => {}, claims: ClaimSet["files"] = claimFiles()): Promise<Map<number, Result[]>> {
  const root = mkdtempSync(join(tmpdir(), "claimworlds-"));
  const pace = Number(process.env.MOCK_PACE_MS ?? 0);
  const worlds = new Map<number, Result[]>();
  const progress: Progress = { runId: "mock", sprites: STRATEGIES.map((s) => ({ world: s.world, name: `mock-w${s.world}`, state: "working" })), results: {} };
  const show = (): void => { for (const { world } of STRATEGIES) progress.results[world] = readResults(join(root, `w${world}`, "results.jsonl")); onProgress(progress); };
  const timer = pace > 0 ? setInterval(show, 500) : undefined;
  try {
    await Promise.all(STRATEGIES.map(async (strategy) => {
      const dir = join(root, `w${strategy.world}`);
      for (const [id, docs] of Object.entries(claims)) { mkdirSync(join(dir, "claims", id), { recursive: true }); for (const [name, text] of Object.entries(docs)) writeFileSync(join(dir, "claims", id, name), text); }
      const slow: CallModel = async (request) => { if (pace > 0) await sleep(pace * (0.6 + 0.8 * Math.random())); return callModel(request); };
      const outcome = await runWorld(dir, strategy, slow, 10_000_000, models);
      if (!outcome.finished) throw new Error(`world ${strategy.world} did not finish`);
      worlds.set(strategy.world, readResults(join(dir, "results.jsonl")));
      progress.sprites.find((s) => s.world === strategy.world)!.state = "finished";
    }));
    show();
    return worlds;
  } finally {
    clearInterval(timer);
    rmSync(root, { recursive: true, force: true });
  }
}
