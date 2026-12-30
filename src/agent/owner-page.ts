import { createServer, type Server } from "node:http";
import { inWords, type MorningNote } from "./agent.ts";
import type { Entry } from "./memory.ts";

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export interface OwnerPage { note: () => MorningNote | null; status: () => string; tested: () => Entry[]; answer: (modelId: string, yes: boolean) => void }

/**
 * The one place where the owner can say yes. It has no login of its own: it must run as a separate
 * Sprite service whose URL stays private, never on the public page.
 */
export function ownerServer(page: OwnerPage): Server {
  return createServer(async (req, res) => {
    const headers = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'" };
    const fail = (code: number, text: string): void => { res.writeHead(code, headers).end(`<p>${esc(text)}</p>`); };
    if (req.method === "GET" && req.url === "/") { res.writeHead(200, headers).end(render(page)); return; }
    if (req.method !== "POST" || req.url !== "/answer") { fail(404, "Not found"); return; }
    // Another site must not be able to say yes in the owner's browser.
    if (req.headers["sec-fetch-site"] !== "same-origin") { fail(403, "Answer from the page itself."); return; }
    let body = "";
    for await (const chunk of req) { body += String(chunk); if (body.length > 1000) { fail(413, "Too long"); return; } }
    const form = new URLSearchParams(body);
    const choice = form.get("answer");
    if (choice !== "yes" && choice !== "no") { fail(400, "Choose yes or no."); return; }
    try { page.answer(form.get("model") ?? "", choice === "yes"); } catch { fail(409, "This question was already answered. Go back and reload the page."); return; }
    res.writeHead(303, { Location: "/" }).end();
  });
}

function render(page: OwnerPage): string {
  const note = page.note();
  const q = note?.question;
  const form = q ? `<form method="post" action="/answer"><input type="hidden" name="model" value="${esc(q.modelId)}"><button name="answer" value="yes">Yes, start the test</button> <button name="answer" value="no">No, leave it</button></form>` : "";
  const skipped = note?.skipped.length ? `<h2>Left out</h2><ul>${note.skipped.map((s) => `<li>${esc(s.name)}: ${esc(s.reason)}</li>`).join("")}</ul>` : "";
  const cards = page.tested().map((e) => `<h3>${esc(e.model.name)}, tested ${esc(e.on)}</h3><ul>${(e.card ?? []).map((row) => `<li>${esc(row.type)}: ${esc(inWords(row))}</li>`).join("")}</ul>`).join("");
  const history = cards ? `<h2>Model report card</h2>${cards}` : "";
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Claimworlds, for the owner</title><style>body{font:18px/1.55 system-ui;background:#C6D5EF;color:#0C3B42;max-width:40em;margin:8vh auto;padding:0 20px}h1{font:400 1.7em/1.35 Georgia,serif}button{font:inherit;font-weight:700;padding:12px 20px;border:2px solid #0C3B42;border-radius:6px;background:none;color:inherit;cursor:pointer}button:first-of-type{background:#0C3B42;color:#fff}</style><h1>${esc(note?.text ?? "I have not looked at the news yet.")}</h1><p>${esc(page.status())}</p>${form}${history}${skipped}</html>`;
}
