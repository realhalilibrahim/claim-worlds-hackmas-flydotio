import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { MorningNote } from "../agent/agent.ts";
import { readClaims } from "../claims/files.ts";
import { decide, type Decision } from "../score/decide.ts";
import { buildReplay, type Replay } from "../score/replay.ts";
import type { KeyEntry } from "../score/score.ts";
import { Sprites } from "../sprites/client.ts";
import { mockModel } from "../world/models.ts";
import type { Models } from "../world/strategies.ts";
import { runLocally } from "./local.ts";
import { runOnSprites, type Progress } from "./sprites.ts";

export interface MeasureOptions { mock: boolean; models: Models; limitMicros: number; note?: MorningNote | undefined; log?: (line: string) => void; onProgress?: (progress: Progress) => void }

export function spritesFromEnv(): Sprites {
  const { SPRITES_TOKEN, SPRITES_TOKEN_FILE } = process.env;
  return new Sprites(SPRITES_TOKEN ?? (SPRITES_TOKEN_FILE ? readFileSync(SPRITES_TOKEN_FILE, "utf8").trim() : ""));
}
/** Worlds are called cw-run-..., which is all the agent's own token may touch. */
export const newRunId = (): string => `run-${Date.now().toString(36)}`;

/** One full test: all claims, all worlds, stored before anything is said about it. */
export async function measure({ mock, models, limitMicros, note, log = () => {}, onProgress = () => {} }: MeasureOptions): Promise<{ replay: Replay; decisions: Decision[]; spentMicros: number }> {
  const key = JSON.parse(readFileSync("data/key/answers.json", "utf8")) as KeyEntry[];
  const runId = newRunId();
  const run = mock
    ? { worlds: await runLocally(mockModel, models, onProgress), spentMicros: 0 }
    : await runOnSprites(spritesFromEnv(), { runId, models, limitMicros, claims: readClaims(), log, onProgress });
  const replay = buildReplay({ mock, measuredOn: mock ? null : new Date().toISOString().slice(0, 10), key, worlds: run.worlds, models, note });
  for (const dir of mock ? ["runs/mock"] : [`runs/${runId}`, "runs/latest"]) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(`${dir}/replay.json`, JSON.stringify(replay));
  }
  return { replay, decisions: decide(key, run.worlds), spentMicros: run.spentMicros };
}
