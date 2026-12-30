import { existsSync } from "node:fs";
import { pageServer } from "../src/server.ts";

const replay = process.env.REPLAY ?? (existsSync("runs/latest/replay.json") ? "runs/latest/replay.json" : existsSync("runs/mock/replay.json") ? "runs/mock/replay.json" : "results/2026-12-30/full-test/replay.json");
if (!existsSync(replay)) { console.error("No run to show yet. Run `npm run mock` first."); process.exit(1); }
const port = Number(process.env.PORT ?? 8080);
pageServer("web", replay).listen(port, process.env.HOST ?? "localhost", () => console.log(`http://localhost:${port} showing ${replay}`));
