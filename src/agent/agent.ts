import type { CardRow } from "../score/card.ts";
import type { ModelNews } from "./catalog.ts";
import type { Entry, Memory } from "./memory.ts";
import { mostInteresting, triage, type Watch } from "./triage.ts";

export interface MorningNote {
  on: string;
  /** How many new models came out since the last look. */
  news: number;
  skipped: { name: string; reason: string }[];
  question: { modelId: string; name: string; estimateMicros: number; limitMicros: number } | null;
  text: string;
}

const usd = (micros: number): string => `$${(micros / 1e6).toFixed(2)}`;
const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
const entries = (memory: Memory, status: Entry["status"]): Entry[] => Object.values(memory.models).filter((e) => e.status === status);

/** The morning round: read all the news, leave out the noise, and ask at most one question. */
export function morning(memory: Memory, catalog: ModelNews[], watch: Watch, on: string, estimate: (m: ModelNews) => number, limitMicros: number): { memory: Memory; note: MorningNote } {
  const next = structuredClone(memory);
  const fresh = catalog.filter((m) => m.released >= memory.since && m.id !== watch.today.id && !Object.hasOwn(memory.models, m.id));
  const skipped: MorningNote["skipped"] = [];
  for (const model of fresh) {
    const result = triage(model, watch);
    next.models[model.id] = result.worth ? { model, status: "waiting", on } : { model, status: "skipped", on, reason: result.reason };
    if (!result.worth) skipped.push({ name: model.name, reason: result.reason });
  }

  // An open question or a running test comes first. A new question would only pile up.
  const open = entries(next, "asked")[0];
  const busy = entries(next, "approved")[0];
  const model = open?.model ?? (busy ? undefined : mostInteresting(entries(next, "waiting").map((e) => e.model)));
  if (model) next.models[model.id] = { model, status: "asked", on: open?.on ?? on };
  const question = model ? { modelId: model.id, name: model.name, estimateMicros: estimate(model), limitMicros } : null;

  const heard = fresh.length === 0 ? "No new models since yesterday." : `${count(fresh.length, "new model", "new models")} since I last looked.`;
  let ask: string;
  if (question && open) ask = `I am still waiting for your answer about ${question.name}.`;
  else if (question) ask = `${question.name} is worth a test on your claims. It should cost about ${usd(question.estimateMicros)}, and never more than ${usd(limitMicros)}. Shall I start?`;
  else if (busy) ask = `I am testing ${busy.model.name}. You do not need to do anything.`;
  else ask = "Nothing needs you today.";
  return { memory: next, note: { on, news: fresh.length, skipped, question, text: `Good morning. ${heard} ${ask}` } };
}

/** The owner's answer. Only an open question can be answered, and only once. */
export function answer(memory: Memory, modelId: string, yes: boolean, on: string): Memory {
  const entry = Object.hasOwn(memory.models, modelId) ? memory.models[modelId] : undefined;
  // A test that broke off may be started again, but only by the owner.
  if (entry?.status !== "asked" && !(entry?.status === "stopped" && yes)) throw new Error(`there is no open question about ${modelId}`);
  return { ...memory, models: { ...memory.models, [modelId]: { ...entry, status: yes ? "approved" : "declined", on } } };
}

/** Writes down what a test showed, and says it in a few words. */
export function finish(memory: Memory, modelId: string, card: CardRow[], costMicros: number, on: string): { memory: Memory; text: string } {
  const entry = approved(memory, modelId);
  const lines = card.map((row) => `${row.type}: ${inWords(row)}`).join("; ");
  return {
    memory: { ...memory, models: { ...memory.models, [modelId]: { ...entry, status: "tested", on, card, costMicros } } },
    text: `I tested ${entry.model.name} on your settled claims for ${usd(costMicros)}. ${lines[0]?.toUpperCase() ?? ""}${lines.slice(1)}. Nothing has been changed; that is up to you.`,
  };
}

/** The model as it comes, then the advice, which may be another way of using it. */
export function inWords(row: CardRow): string {
  const amount = usd(Math.abs(row.saved_cents) * 10_000);
  const sign = { plus: `a plus, ${amount} less paid wrongly`, minus: row.saved_cents < 0 ? `a minus, ${amount} more paid wrongly` : "a minus, it failed more often", same: "no difference in payouts", unclear: "unclear, the two halves disagree" }[row.sign];
  const advice = { switch: `switch to world ${row.world}`, keep: "keep today's setup", "not enough evidence": "not enough evidence to switch" }[row.verdict];
  return `${sign}, so ${advice}`.replace("disagree, so", "disagree, and").replace(/, so (?=not enough)/, ", but ");
}

/** A test that did not finish gives no advice. The model is not asked about again by itself. */
export function stop(memory: Memory, modelId: string, reason: string, on: string): { memory: Memory; text: string } {
  const entry = approved(memory, modelId);
  return {
    memory: { ...memory, models: { ...memory.models, [modelId]: { ...entry, status: "stopped", on, reason } } },
    text: `The test of ${entry.model.name} did not finish (${reason}), so I have no advice to give.`,
  };
}

function approved(memory: Memory, modelId: string): Entry {
  const entry = Object.hasOwn(memory.models, modelId) ? memory.models[modelId] : undefined;
  if (entry?.status !== "approved") throw new Error(`${modelId} was not approved`);
  return entry;
}
