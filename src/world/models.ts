import type { ModelPrice } from "./strategies.ts";

export const MAX_OUTPUT_TOKENS = 4000;
export interface Reply { text: string; costMicros: number }
export interface Request { model: ModelPrice; system: string; user: string }
export type CallModel = (request: Request) => Promise<Reply>;

/** The gateway or provider turned the call away before any model ran, so nothing was billed. */
export class NotBilled extends Error {
  /** Waiting may help, for example when a provider is busy. Without credit or access it does not. */
  readonly temporary: boolean;
  constructor(message: string, temporary: boolean) { super(message); this.temporary = temporary; }
}

/** An upper bound: English text has far fewer than one token per two characters. */
export function worstCaseMicros({ model, system, user }: Request): number {
  const input = Math.ceil((system.length + user.length) / 2) + 200;
  return Math.ceil(input * model.inMicrosPerToken + MAX_OUTPUT_TOKENS * model.outMicrosPerToken);
}

/** Calls the model through the Sprites gateway. The gateway adds the credential, so there is no key here. */
export function gatewayModel(chatUrl: string, fetcher: typeof fetch = fetch): CallModel {
  return async (request) => {
    const response = await fetcher(chatUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(180_000),
      body: JSON.stringify({
        model: request.model.id,
        max_tokens: MAX_OUTPUT_TOKENS,
        messages: [{ role: "system", content: request.system }, { role: "user", content: request.user }],
      }),
    });
    if (!response.ok) {
      const detail = (await response.text().catch(() => "")).slice(0, 200);
      throw new NotBilled(`the model gateway answered ${response.status}: ${detail}`, response.status === 429 || response.status >= 500);
    }
    const body = (await response.json()) as {
      choices?: { message?: { content?: string | null } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const { prompt_tokens: input, completion_tokens: output } = body.usage ?? {};
    // Without a usage report we charge the worst case, so the budget can only be too careful.
    const costMicros = input === undefined || output === undefined
      ? worstCaseMicros(request)
      : Math.ceil(input * request.model.inMicrosPerToken + output * request.model.outMicrosPerToken);
    return { text: body.choices?.[0]?.message?.content ?? "", costMicros };
  };
}

/** A stand-in for development. It reads only the prompt, makes simple mistakes, and costs nothing. */
export const mockModel: CallModel = async ({ model, user }) => {
  const cents = (s: string): number => Math.round(Number(s.replace(/[$,]/g, "")) * 100);
  const bills = [...user.matchAll(/<file name="(?:invoice)[^"]*">([\s\S]*?)<\/file>/g)].map((m) => m[1] ?? "").join("\n");
  const lines = [...bills.matchAll(/^\[(\S+)\] (.+): (\$[\d,.]+)$/gm)].map((m) => ({ key: m[0], cents: cents(m[3] ?? "0") }));
  const careful = model.id.includes("opus");
  const kept = careful ? [...new Map(lines.map((l) => [l.key, l])).values()] : lines;
  const deductible = cents(/^Deductible: (\$[\d,.]+)$/m.exec(user)?.[1] ?? "$0");
  const percent = Number(/pay (\d+)% of the rest/.exec(user)?.[1] ?? 100);
  const sum = kept.reduce((t, l) => t + l.cents, 0);
  const payout = Math.floor((Math.max(0, sum - deductible) * percent + 50) / 100);
  return { text: JSON.stringify({ decision: payout > 0 ? "pay" : "deny", payout_cents: payout, reasons: ["mock"] }), costMicros: 0 };
};
