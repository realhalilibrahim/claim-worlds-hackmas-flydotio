/** Runs inside one world on a Sprite. It knows its strategy, its share of the budget and the gateway address, and nothing else. */
import { gatewayModel } from "./models.ts";
import { STRATEGIES, type Models } from "./strategies.ts";
import { runWorld } from "./worker.ts";

const { WORLD, SHARE_MICROS, CHAT_URL, MODELS_JSON } = process.env;
const strategy = STRATEGIES.find((s) => s.world === Number(WORLD));
if (!strategy || !CHAT_URL || !MODELS_JSON || !Number.isSafeInteger(Number(SHARE_MICROS))) throw new Error("this world was started without its settings");
const outcome = await runWorld(".", strategy, gatewayModel(CHAT_URL), Number(SHARE_MICROS), JSON.parse(MODELS_JSON) as Models);
console.log(JSON.stringify(outcome));
