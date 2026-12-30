import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import type { Verdict } from "../score/decide.ts";
import type { ModelNews } from "./catalog.ts";

export type Status = "skipped" | "waiting" | "asked" | "approved" | "declined" | "tested" | "stopped";
export interface Entry {
  model: ModelNews;
  status: Status;
  on: string;
  reason?: string;
  verdicts?: { type: string; verdict: Verdict; world: number }[];
  costMicros?: number;
}
export interface Memory {
  version: 1;
  /** Models released before this day are old news. */
  since: string;
  models: Record<string, Entry>;
}

export const emptyMemory = (since: string): Memory => ({ version: 1, since, models: {} });

export function loadMemory(file: string, since: string): Memory {
  if (!existsSync(file)) return emptyMemory(since);
  const memory = JSON.parse(readFileSync(file, "utf8")) as Memory;
  // Starting over would ask every old question again, so a file we cannot read is an error.
  if (memory.version !== 1 || typeof memory.models !== "object") throw new Error(`${file} is not a memory this version can read`);
  return memory;
}

export function saveMemory(file: string, memory: Memory): void {
  writeFileSync(`${file}.tmp`, `${JSON.stringify(memory, null, 2)}\n`, { mode: 0o600 });
  renameSync(`${file}.tmp`, file);
}
