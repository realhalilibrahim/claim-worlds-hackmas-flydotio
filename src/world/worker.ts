import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseAnswer } from "./answer.ts";
import { NotBilled, worstCaseMicros, type CallModel } from "./models.ts";
import { buildPrompt } from "./prompt.ts";
import { MODELS, pickModel, type Models, type Strategy } from "./strategies.ts";

export interface Result {
  claim_id: string;
  world: number;
  model: string;
  status: "answered" | "failed";
  decision: "pay" | "deny" | null;
  payout_cents: number | null;
  reasons: string[];
  cost_micros: number;
  attempts: number;
  /** Time since the world started, so a run can be replayed at its real pace. */
  finished_ms: number;
}

export interface WorldOutcome { finished: boolean; spentMicros: number; problem?: string }

const PAUSES_MS = [2_000, 8_000, 20_000, 40_000];

/**
 * Works through every claim in one world. Each result is written at once, so a world that is
 * stopped can start again and carry on. `allowanceMicros` is this world's fixed share of the budget.
 */
export async function runWorld(dir: string, strategy: Strategy, callModel: CallModel, allowanceMicros: number, models: Models = MODELS, pause: (ms: number) => Promise<unknown> = sleep): Promise<WorldOutcome> {
  const file = join(dir, "results.jsonl");
  const done = readResults(file);
  // Rewrite what we could read, so new lines never join a line that was cut off.
  writeFileSync(file, done.map((r) => `${JSON.stringify(r)}\n`).join(""));
  const started = Date.now() - (done.at(-1)?.finished_ms ?? 0);
  const elapsed = (): number => Date.now() - started;
  let spent = done.reduce((sum, r) => sum + r.cost_micros, 0);
  const finishedIds = new Set(done.map((r) => r.claim_id));

  for (const id of readdirSync(join(dir, "claims")).sort()) {
    if (finishedIds.has(id)) continue;
    const names = readdirSync(join(dir, "claims", id));
    const files = Object.fromEntries(names.map((n) => [n, readFileSync(join(dir, "claims", id, n), "utf8")]));
    const model = pickModel(strategy, names, models);
    const request = { model, ...buildPrompt(strategy.instructions, files) };

    let cost = 0;
    let attempts = 0;
    let refusals = 0;
    let answer = null;
    while (!answer && attempts < 2) {
      if (spent + cost + worstCaseMicros(request) > allowanceMicros) {
        // Keep what a first attempt already cost, or a restart would forget it.
        if (attempts > 0) write(file, { claim_id: id, world: strategy.world, model: model.id, status: "failed", decision: null, payout_cents: null, reasons: ["budget reached"], cost_micros: cost, attempts, finished_ms: elapsed() });
        return { finished: false, spentMicros: spent + cost, problem: "budget reached" };
      }
      attempts += 1;
      try {
        const reply = await callModel(request);
        cost += reply.costMicros;
        answer = parseAnswer(reply.text);
      } catch (error) {
        if (error instanceof NotBilled) {
          // The model never saw this claim, so it must not count against the model.
          attempts -= 1;
          const wait = PAUSES_MS[refusals++];
          if (!error.temporary || wait === undefined) return { finished: false, spentMicros: spent + cost, problem: error.message };
          await pause(wait);
          continue;
        }
        // A broken connection may still have been billed, so count it in full.
        cost += worstCaseMicros(request);
      }
    }
    write(file, {
      claim_id: id, world: strategy.world, model: model.id, status: answer ? "answered" : "failed",
      decision: answer?.decision ?? null, payout_cents: answer?.payout_cents ?? null,
      reasons: answer?.reasons ?? ["no valid answer after two attempts"], cost_micros: cost, attempts, finished_ms: elapsed(),
    });
    spent += cost;
  }
  return { finished: true, spentMicros: spent };
}

const write = (file: string, result: Result): void => appendFileSync(file, `${JSON.stringify(result)}\n`);

export function readResults(file: string): Result[] {
  if (!existsSync(file)) return [];
  const text = readFileSync(file, "utf8");
  // A line without its newline was cut off mid-write.
  return text.slice(0, text.lastIndexOf("\n") + 1).split("\n").filter(Boolean).map((l) => JSON.parse(l) as Result);
}
