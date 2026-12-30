import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { estimateMicros } from "../agent/estimate.ts";
import { Budget } from "../score/budget.ts";
import type { Sprites } from "../sprites/client.ts";
import { STRATEGIES, type Models } from "../world/strategies.ts";
import type { Result, WorldOutcome } from "../world/worker.ts";

const HOME = "/home/sprite/claimworlds";
const NODE_TS = "process.exit(process.features.typescript ? 0 : 1)";
/** The only things a world ever receives. The answer key is not among them, and a test keeps it that way. */
const SHIPPED = ["src/world", "data/claims"];

export function bundle(only?: string[]): Record<string, string> {
  const files: Record<string, string> = { "package.json": '{"type":"module"}' };
  const walk = (path: string): void => {
    if (statSync(path).isDirectory()) { for (const name of readdirSync(path).sort()) walk(join(path, name)); return; }
    const target = path.startsWith("data/claims/") ? path.slice("data/".length) : path;
    if (only && target.startsWith("claims/") && !only.includes(target.split("/")[1] ?? "")) return;
    files[target] = readFileSync(path, "utf8");
  };
  SHIPPED.forEach(walk);
  return files;
}

export interface SpritesRun { worlds: Map<number, Result[]>; spentMicros: number }
export interface Options { runId: string; models: Models; limitMicros: number; claims: Record<string, string>[]; only?: string[]; log?: (line: string) => void; keepBase?: boolean; onProgress?: (progress: Progress) => void }
export type SpriteState = "preparing" | "ready" | "working" | "finished" | "closed";
export interface Progress { runId: string; sprites: { world: number; name: string; state: SpriteState }[]; results: Record<number, Result[]> }

/** Prepares one Sprite, forks it into five closed worlds, runs them side by side and removes them all again. */
export async function runOnSprites(sprites: Sprites, { runId, models, limitMicros, claims, only, log = () => {}, keepBase = false, onProgress = () => {} }: Options): Promise<SpritesRun> {
  const base = `cw-${runId}-base`;
  const names = new Map(STRATEGIES.map((s) => [s.world, `cw-${runId}-w${s.world}`]));
  const progress: Progress = { runId, sprites: [{ world: 0, name: base, state: "preparing" }], results: {} };
  const mark = (world: number, name: string, state: SpriteState): void => {
    const known = progress.sprites.find((s) => s.world === world);
    if (known) known.state = state; else progress.sprites.push({ world, name, state });
    onProgress(progress);
  };
  const node = (name: string, code: string, env?: Record<string, string>) => sprites.exec(name, ["node", "-e", code], { ...(env ? { env } : {}), timeoutMs: 120_000 });
  const read = async (name: string): Promise<Result[]> => {
    const { stdout } = await sprites.exec(name, ["sh", "-c", "cat results.jsonl 2>/dev/null || true"], { dir: HOME });
    return stdout.slice(0, stdout.lastIndexOf("\n") + 1).split("\n").filter(Boolean).map((l) => JSON.parse(l) as Result);
  };
  try {
    log(`Preparing ${base}`);
    onProgress(progress);
    await sprites.create(base);
    if ((await node(base, NODE_TS)).exitStatus !== 0) throw new Error("the Sprite needs Node 22.18 or later");
    await sprites.write(base, `${HOME}/bundle.json`, JSON.stringify(bundle(only)));
    const unpacked = await node(base, UNPACK, { HOME_DIR: HOME });
    if (unpacked.exitStatus !== 0) throw new Error(`unpacking failed: ${unpacked.stderr.slice(-300)}`);
    await sprites.closeNetwork(base);

    const found = await node(base, FIND_CHAT_URL);
    const chatUrl = found.stdout.trim();
    if (found.exitStatus !== 0 || !chatUrl.startsWith("http://sprite.internal/")) throw new Error(`no model connector for ${base}: ${found.stderr.slice(-300)}`);
    // Better to find an empty account now than halfway through five worlds.
    const credit = Number((await node(base, CREDIT, { CHAT_URL: chatUrl })).stdout);
    const needed = estimateMicros(claims, models) / 1e6;
    if (Number.isFinite(credit) && credit < needed) throw new Error(`the model account holds $${credit.toFixed(2)}, and this test needs about $${needed.toFixed(2)}`);
    await sprites.checkpoint(base, "ready");

    const budget = new Budget(limitMicros);
    const shares = split(limitMicros, claims, models);
    const worlds = new Map<number, Result[]>();
    log("Forking five worlds");
    mark(0, base, "ready");
    // One after another: a source Sprite takes one fork at a time.
    for (const [world, name] of names) { await sprites.fork(base, "ready", name); mark(world, name, "ready"); }
    await Promise.all(STRATEGIES.map(async ({ world, name: label }) => {
      const name = names.get(world)!;
      const share = budget.allocate(name, shares.get(world)!);
      const env = { WORLD: String(world), SHARE_MICROS: String(share), CHAT_URL: chatUrl, MODELS_JSON: JSON.stringify(models) };
      // One command may last ten minutes. The worker carries on where it stopped, so a long run just takes more turns.
      mark(world, name, "working");
      // Looking at the results now and then is only for the page. If it fails, the test goes on.
      const look = setInterval(() => void read(name).then((r) => { progress.results[world] = r; onProgress(progress); }, () => {}), 3_000);
      let finished = false;
      let problem = "";
      for (let turn = 0; turn < 4 && !finished; turn++) {
        try {
          const run = await sprites.exec(name, ["node", "src/world/main.ts"], { dir: HOME, env, timeoutMs: 590_000 });
          if (run.exitStatus !== 0) throw new Error(run.stderr.slice(-300));
          const outcome = JSON.parse(run.stdout) as WorldOutcome;
          finished = outcome.finished;
          if (!finished) { problem = outcome.problem ?? ""; break; }
        } catch (error) { log(`World ${world} was interrupted: ${error instanceof Error ? error.message : "unknown"}`); }
      }
      clearInterval(look);
      const results = await read(name);
      progress.results[world] = results;
      budget.settle(name, results.reduce((sum, r) => sum + r.cost_micros, 0));
      if (!finished) throw new Error(`world ${world} (${label}) did not finish${problem ? `: ${problem}` : ""}`);
      worlds.set(world, results);
      mark(world, name, "finished");
      log(`World ${world} finished`);
    }));
    return { worlds, spentMicros: limitMicros - budget.availableMicros };
  } finally {
    const all = keepBase ? [...names.values()] : [...names.values(), base];
    const failed = (await Promise.allSettled(all.map((n) => sprites.destroy(n)))).flatMap((r, i) => (r.status === "rejected" ? [all[i]] : []));
    for (const s of progress.sprites) if (!failed.includes(s.name)) s.state = "closed";
    onProgress(progress);
    log(failed.length ? `Delete these by hand, they may still cost money: ${failed.join(", ")}` : "All worlds are closed");
  }
}

/** Each world gets a part of the budget in line with what its models cost. */
export function split(limitMicros: number, claims: Record<string, string>[], models: Models): Map<number, number> {
  const weights = STRATEGIES.map((s) => ({ world: s.world, weight: estimateMicros(claims, models, [s]) }));
  const total = weights.reduce((sum, w) => sum + w.weight, 0);
  return new Map(weights.map((w) => [w.world, Math.floor((limitMicros * w.weight) / total)]));
}

const UNPACK = `const fs=require("fs"),p=require("path"),h=process.env.HOME_DIR;for(const[n,t]of Object.entries(JSON.parse(fs.readFileSync(h+"/bundle.json","utf8")))){const f=p.join(h,n);fs.mkdirSync(p.dirname(f),{recursive:true});fs.writeFileSync(f,t)}fs.rmSync(h+"/bundle.json")`;
/** Asks the Sprite which connector it may use, then tries the usual addresses. Listing models costs nothing. */
const FIND_CHAT_URL = `const c=JSON.parse(require("child_process").execFileSync("sprite-env",["connectors","find","openrouter"],{encoding:"utf8"}));if(c.match!=="connected"){console.error(c.match+" "+JSON.stringify(c.next_step??""));process.exit(1)}const b=c.connector.gateway_base_url.replace(/\\/$/,"");(async()=>{for(const p of["","/v1","/api/v1"]){const r=await fetch(b+p+"/models").catch(()=>null);const j=r&&r.ok?await r.json().catch(()=>null):null;if(j&&Array.isArray(j.data)){console.log(b+p+"/chat/completions");return}}console.error("no address answered with a model list");process.exit(1)})()`;
/** Prints what is left on the model account, or a word if the account does not say. */
const CREDIT = `fetch(process.env.CHAT_URL.replace("chat/completions","credits")).then(r=>r.json()).then(j=>console.log(j.data.total_credits-j.data.total_usage)).catch(()=>console.log("unknown"))`;
