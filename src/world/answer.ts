export interface Answer { decision: "pay" | "deny"; payout_cents: number; reasons: string[] }

/** Strict on purpose: a claims system could not act on a half-valid answer either. */
export function parseAnswer(text: string): Answer | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let raw: unknown;
  try { raw = JSON.parse(text.slice(start, end + 1)); } catch { return null; }
  if (typeof raw !== "object" || raw === null) return null;
  const { decision, payout_cents, reasons } = raw as Record<string, unknown>;
  if (decision !== "pay" && decision !== "deny") return null;
  if (typeof payout_cents !== "number" || !Number.isSafeInteger(payout_cents) || payout_cents < 0) return null;
  if ((decision === "deny") !== (payout_cents === 0)) return null;
  const list = Array.isArray(reasons) ? reasons.filter((r): r is string => typeof r === "string").slice(0, 12) : [];
  return { decision, payout_cents, reasons: list };
}
