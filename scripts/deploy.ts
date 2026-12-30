/**
 * Puts the agent on its own Sprite: the public page, the owner's private page and the morning round.
 * Safe to run again: it replaces the code and keeps the agent's memory and runs.
 *
 * Without options the agent gets no token: it reads the news and shows the last test, but cannot open
 * Sprites or spend on models. A token from an earlier deploy is revoked and removed.
 *   --tests-on         give the agent a token for three days, so the owner can start a test
 *   --replace-replay   show the run on this computer instead of the one stored on the Sprite
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { spritesFromEnv } from "../src/run/measure.ts";

const NAME = "cw-live";
const HOME = "/home/sprite/app";
const STATE = "/home/sprite/state";
const SHIPPED = ["package.json", "src", "scripts", "web", "data"];
const sprites = spritesFromEnv();

const files: Record<string, string> = {};
const add = (path: string, as = path): void => {
  if (statSync(path).isDirectory()) { for (const name of readdirSync(path)) add(join(path, name), join(as, name)); return; }
  files[as] = readFileSync(path).toString("base64");
};
SHIPPED.forEach((path) => add(path));
const first = existsSync("runs/latest/replay.json") ? "runs/latest/replay.json" : "results/2026-12-30/full-test/replay.json";
add(first, "first-replay.json");

const run = async (command: string, env?: Record<string, string>): Promise<string> => {
  const result = await sprites.exec(NAME, ["sh", "-lc", command], { ...(env ? { env } : {}), timeoutMs: 120_000 });
  if (result.exitStatus !== 0) throw new Error(`on ${NAME}: ${result.stderr.slice(-400)}`);
  return result.stdout.trim();
};

if (!(await sprites.info(NAME))) { console.log(`Creating ${NAME}`); await sprites.create(NAME); }
await sprites.write(NAME, "/home/sprite/bundle.json", JSON.stringify(files));
await run(`node -e '${UNPACK()}'`, { HOME_DIR: HOME });
// The page reads runs/, which lives with the state so that a new version of the code never touches it.
await run(`mkdir -p ${STATE}/runs/latest ${STATE}/agent && ln -sfn ${STATE}/runs ${HOME}/runs`);
await run(process.argv.includes("--replace-replay") ? `cp ${HOME}/first-replay.json ${STATE}/runs/latest/replay.json` : `test -f ${STATE}/runs/latest/replay.json || cp ${HOME}/first-replay.json ${STATE}/runs/latest/replay.json`);

const gateway = await run(`sprite-env connectors find openrouter | node -e 'let t="";process.stdin.on("data",d=>t+=d).on("end",()=>{const c=JSON.parse(t);if(c.match!=="connected")process.exit(1);console.log(c.connector.gateway_base_url)})'`);
// The old token goes in every case, so there is never more than one.
const old = await run(`test -s ${STATE}/token && curl -s https://api.sprites.dev/v1/tokens/self -H "Authorization: Bearer $(cat ${STATE}/token)" -H "Sprites-Api-Version: 2026-12-01" || echo "{}"`);
const { id } = JSON.parse(old) as { id?: string };
if (id) { await sprites.revoke(id); console.log("The agent's earlier token is revoked"); }
await run(`umask 077 && : > ${STATE}/token && chmod 600 ${STATE}/token`);
if (process.argv.includes("--tests-on")) {
  console.log("Giving the agent a token: three days, at most 60 Sprites");
  await sprites.write(NAME, `${STATE}/token`, await sprites.mint("claimworlds agent", 3 * 86_400, 60));
}
await run(`sudo chown -R sprite:sprite ${STATE} ${HOME} && chmod 600 ${STATE}/token && chmod 700 ${STATE}/agent`);
await sprites.write(NAME, `${STATE}/env.sh`, [
  `export AGENT_DIR=${STATE}/agent`, `export SPRITES_TOKEN_FILE=${STATE}/token`, `export REPLAY=${HOME}/runs/latest/replay.json`,
  `export CATALOG_URL=${gateway.replace(/\/$/, "")}/v1/models`, "export SINCE=2026-12-18", "export HOST=0.0.0.0", "",
].join("\n"));

const start = (script: string): string[] => ["sh", "-lc", `. ${STATE}/env.sh && cd ${HOME} && exec node ${script}`];
await sprites.service(NAME, "http", 8080, start("scripts/dev.ts"));
await sprites.service(NAME, "owner", 8081, start("scripts/agent.ts serve"));
for (const service of ["http", "owner"]) await sprites.restartService(NAME, service);
// $3 a month, and no more hardware than two small web pages need.
await sprites.restrain(NAME, 300, 1, 2);
await sprites.openHttp(NAME);
await sprites.everyMorning(NAME, "morning-round", "7 8 * * *", "Europe/Istanbul", start("scripts/agent.ts check"));
console.log(JSON.stringify({ url: (await sprites.info(NAME))?.url }, null, 2));

function UNPACK(): string {
  return 'const fs=require("fs"),p=require("path"),h=process.env.HOME_DIR,b="/home/sprite/bundle.json";for(const[n,t]of Object.entries(JSON.parse(fs.readFileSync(b,"utf8")))){const f=p.join(h,n);fs.mkdirSync(p.dirname(f),{recursive:true});fs.writeFileSync(f,Buffer.from(t,"base64"))}';
}
