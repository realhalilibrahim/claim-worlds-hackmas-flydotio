import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { MorningNote } from "../agent/agent.ts";
import { isSample, type ClaimSet } from "../claims/files.ts";
import type { Decision } from "../score/decide.ts";
import { buildReplay, type Replay } from "../score/replay.ts";
import { Sprites } from "../sprites/client.ts";
import { mockModel } from "../world/models.ts";
import type { Models } from "../world/strategies.ts";
import { runLocally } from "./local.ts";
import { runOnSprites, type Progress } from "./sprites.ts";

export interface MeasureOptions { mock: boolean; models: Models; limitMicros: number; accountCapMicros?: number; set: ClaimSet; note?: MorningNote | undefined; log?: (line: string) => void; onProgress?: (progress: Progress) => void }

export function spritesFromEnv(): Sprites {
  const { SPRITES_TOKEN, SPRITES_TOKEN_FILE } = process.env;
  return new Sprites(SPRITES_TOKEN ?? (SPRITES_TOKEN_FILE ? readFileSync(SPRITES_TOKEN_FILE, "utf8").trim() : ""));
}
export const newRunId = (): string => `run-${Date.now().toString(36)}`;

/** One full test: all claims, all worlds, stored before anything is said about it. */
export async function measure({ mock, models, limitMicros, accountCapMicros, set, note, log = () => {}, onProgress = () => {} }: MeasureOptions): Promise<{ replay: Replay; decisions: Decision[]; spentMicros: number }> {
  const runId = newRunId();
  const { worlds, spentMicros } = mock
    ? { worlds: await runLocally(mockModel, models, onProgress, set.files), spentMicros: 0 }
    : await runOnSprites(spritesFromEnv(), { runId, models, limitMicros, ...(accountCapMicros === undefined ? {} : { accountCapMicros }), claims: set.files, log, onProgress });
  const replay = buildReplay({ mock, measuredOn: mock ? null : new Date().toISOString().slice(0, 10), set, worlds, spentMicros, models, note });
  // The public page shows runs/latest. An owner's own claims must never end up there.
  const open = isSample(set);
  if (!open) log("These are your own claims, so the result stays off the public page");
  for (const dir of mock ? (open ? ["runs/mock"] : []) : open ? [`runs/${runId}`, "runs/latest"] : []) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(`${dir}/replay.json`, JSON.stringify(replay));
  }
  return { replay, decisions: replay.decisions, spentMicros };
}
