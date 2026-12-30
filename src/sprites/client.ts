import { setTimeout as sleep } from "node:timers/promises";

const VERSION = "2026-12-01";
const RETRY_CODES = /fork_source_busy|storage_busy|rate_limited|concurrency_limited|control_plane_unavailable/;

export interface ExecResult { exitStatus: number; stdout: string; stderr: string }
export class SpritesError extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

/** The few Sprites 2 calls we need. The token stays on the origin and never appears in an error message. */
export class Sprites {
  readonly #token: string;
  readonly #fetch: typeof fetch;
  readonly #base: string;
  readonly #pause: (ms: number) => Promise<unknown>;

  constructor(token: string, options: { fetch?: typeof fetch; base?: string; pause?: (ms: number) => Promise<unknown> } = {}) {
    if (!token) throw new Error("a Sprites token is needed");
    this.#token = token;
    this.#fetch = options.fetch ?? fetch;
    this.#base = options.base ?? "https://api.sprites.dev/v1";
    this.#pause = options.pause ?? sleep;
  }

  async create(name: string): Promise<void> { await this.#call("POST", "/sprites", { name }); }
  async write(name: string, path: string, content: string): Promise<void> {
    await this.#call("PUT", `/sprites/${enc(name)}/fs/write?path=${encodeURIComponent(path)}`, content);
  }
  async checkpoint(name: string, id: string): Promise<void> { await this.#call("POST", `/sprites/${enc(name)}/checkpoint`, { id }); }
  async fork(from: string, checkpoint: string, name: string): Promise<void> { await this.#call("POST", `/sprites/${enc(from)}/fork`, { id: checkpoint, new_sprite_name: name }); }
  /** Any rule closes everything it does not allow, so this one rule closes the Sprite. */
  async closeNetwork(name: string): Promise<void> { await this.#call("POST", `/sprites/${enc(name)}/policy/network`, { rules: [{ domain: "*", action: "deny" }] }); }
  async destroy(name: string): Promise<void> {
    try { await this.#call("DELETE", `/sprites/${enc(name)}`); } catch (error) { if (!(error instanceof SpritesError && error.status === 404)) throw error; }
  }

  async info(name: string): Promise<Record<string, unknown> | null> {
    try { return (await this.#call("GET", `/sprites/${enc(name)}`))[0] ?? null; } catch (error) { if (error instanceof SpritesError && error.status === 404) return null; throw error; }
  }
  async service(name: string, service: string, port: number, argv: string[]): Promise<void> {
    await this.#call("PUT", `/sprites/${enc(name)}/services/${enc(service)}`, { endpoint: { port, protocol: "http" }, restart: "always", process: { argv } });
  }
  async restartService(name: string, service: string): Promise<void> { await this.#call("POST", `/sprites/${enc(name)}/services/${enc(service)}/restart`); }
  /** Opens only the service named `http`. Every other service keeps its private URL. */
  async openHttp(name: string): Promise<void> { await this.#call("PUT", `/sprites/${enc(name)}`, { url_settings: { auth: "public" } }); }
  /** A monthly limit in US cents. Fly.io stops the Sprite when it is reached. Smaller hardware applies at the next cold start. */
  async restrain(name: string, monthlyCents: number, maxCpus: number, maxRamGb: number): Promise<void> {
    // Two calls, because the API refuses them together.
    await this.#call("PUT", `/sprites/${enc(name)}`, { spend_limit: { amount_cents: monthlyCents } });
    await this.#call("PUT", `/sprites/${enc(name)}`, { config: { max_cpus: maxCpus, max_ram_gb: maxRamGb } });
  }
  async everyMorning(name: string, automation: string, cron: string, timezone: string, argv: string[]): Promise<void> {
    await this.#call("PUT", `/sprites/${enc(name)}/automations/${enc(automation)}`, { when: { type: "cron", expression: cron, timezone }, action: { type: "exec", argv, timeout: 300 } });
  }
  /**
   * A token for the agent's own Sprite. Fly.io lets only an administrator open Sprites whose names a connector
   * policy covers, so this one cannot be narrower. It is limited in time and in how many Sprites it may open.
   */
  async mint(description: string, ttlSeconds: number, maxSprites: number): Promise<string> {
    const [made] = await this.#call("POST", "/tokens", { description, ttl: ttlSeconds, max_sprites: maxSprites }, false);
    if (typeof made?.token !== "string") throw new SpritesError(200, "no token came back");
    return made.token;
  }

  async revoke(tokenId: string): Promise<void> { await this.#call("DELETE", `/tokens/${enc(tokenId)}`); }

  /** Never sent twice, because the command may already have started. */
  async exec(name: string, argv: string[], options: { dir?: string; env?: Record<string, string>; timeoutMs?: number } = {}): Promise<ExecResult> {
    const timeout = options.timeoutMs ?? 60_000;
    const events = await this.#call("POST", `/sprites/${enc(name)}/exec`, { argv, dir: options.dir, env: options.env, timeout_ms: timeout, stream: false, max_output_bytes: 1_000_000 }, false, timeout + 60_000);
    const last = events.at(-1);
    if (last?.type !== "exec" || typeof last.exit_status !== "number") throw new SpritesError(200, "exec ended without a result");
    if (last.truncated === true) throw new SpritesError(200, "exec output was cut off");
    return { exitStatus: last.exit_status, stdout: String(last.stdout ?? ""), stderr: String(last.stderr ?? "") };
  }

  async #call(method: string, path: string, body?: object | string, retry = true, timeoutMs = 180_000): Promise<Record<string, unknown>[]> {
    for (let attempt = 1; ; attempt++) {
      const response = await this.#fetch(this.#base + path, {
        method,
        headers: { Authorization: `Bearer ${this.#token}`, "Sprites-Api-Version": VERSION, "Content-Type": typeof body === "string" ? "application/octet-stream" : "application/json" },
        signal: AbortSignal.timeout(timeoutMs),
        ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
      });
      const text = await response.text();
      const events = parse(text);
      // Long operations answer 200 first and may still end in an error line.
      const failure = response.ok ? events.find((e) => e.type === "error") : (events[0] ?? {});
      if (!failure) return events;
      const message = describe(failure) || `status ${response.status}`;
      if (!retry || attempt >= 6 || !(response.status === 429 || response.status === 503 || RETRY_CODES.test(message))) throw new SpritesError(response.status, `${method} ${path.split("?")[0]}: ${message}`);
      const wait = Number(response.headers.get("retry-after"));
      await this.#pause(Number.isFinite(wait) && wait > 0 ? Math.min(wait, 60) * 1000 : attempt * 2000);
    }
  }
}

const enc = encodeURIComponent;
/** Answers are one JSON object, or one per line. */
function parse(text: string): Record<string, unknown>[] {
  try { return [JSON.parse(text) as Record<string, unknown>]; } catch { /* more than one line */ }
  return text.split("\n").filter((l) => l.trim()).flatMap((l) => { try { return [JSON.parse(l) as Record<string, unknown>]; } catch { return []; } });
}
function describe(event: Record<string, unknown>): string {
  const error = event.error as string | { code?: string; message?: string } | undefined;
  const parts = typeof error === "object" && error ? [error.code, error.message] : [event.code, error, event.message];
  return parts.filter((p) => typeof p === "string").join(" ").slice(0, 300);
}
