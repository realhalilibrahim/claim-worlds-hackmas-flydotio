import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { FlatFiles } from "../claims/files.ts";
import { sendFile } from "../server.ts";

export interface OwnerPage {
  /** Everything the page shows, as plain data. */
  state: () => unknown;
  answer: (modelId: string, yes: boolean) => void;
  /** Takes an upload, or throws with a sentence for the owner. */
  claims: (files: FlatFiles | "sample") => void;
}

const FILES = new Set(["/app.js", "/draw.js", "/style.css", "/assets/asleep.jpg", "/assets/awake.jpg", "/assets/mark.svg", "/assets/young-serif.woff2", "/assets/instrument-sans.woff2"]);
const HEADERS = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin", "Content-Security-Policy": "default-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'" };

/**
 * The one place where the owner can say yes. It has no login of its own: it must run as a separate
 * Sprite service whose URL stays private, never on the public page.
 */
export function ownerServer(page: OwnerPage, webDir = "web"): Server {
  return createServer(async (req, res) => {
    const reply = (code: number, text: string, type = "text/plain; charset=utf-8"): void => { res.writeHead(code, { ...HEADERS, "Content-Type": type }).end(text); };
    try {
      if (req.method === "GET") {
        if (req.url === "/") reply(200, (await readFile(`${webDir}/index.html`, "utf8")).replace("<html", "<html data-live"), "text/html; charset=utf-8");
        else if (req.url === "/state.json") reply(200, JSON.stringify(page.state()), "application/json");
        else if (FILES.has(req.url ?? "")) await sendFile(res, webDir + req.url, HEADERS);
        else reply(404, "Not found");
        return;
      }
      if (req.method !== "POST" || (req.url !== "/answer" && req.url !== "/claims")) { reply(404, "Not found"); return; }
      // Another site must not be able to say yes in the owner's browser.
      if (req.headers["sec-fetch-site"] !== "same-origin") { reply(403, "Answer from the page itself."); return; }
      let body = "";
      const most = req.url === "/claims" ? 4_000_000 : 1_000;
      for await (const chunk of req.setEncoding("utf8")) { body += String(chunk); if (body.length > most) { reply(413, "Too long"); return; } }
      if (req.url === "/claims") {
        try { const sent = JSON.parse(body) as { sample?: boolean; files?: FlatFiles }; page.claims(sent.sample ? "sample" : sent.files ?? {}); reply(202, "Saving"); } catch (error) { reply(400, error instanceof Error ? error.message : "This upload could not be read."); }
        return;
      }
      const form = new URLSearchParams(body);
      const choice = form.get("answer");
      if (choice !== "yes" && choice !== "no") { reply(400, "Choose yes or no."); return; }
      try { page.answer(form.get("model") ?? "", choice === "yes"); } catch { reply(409, "This question was already answered. Go back and reload the page."); return; }
      reply(202, "Thank you");
    } catch (error) {
      console.error(error);
      if (!res.headersSent) reply(500, "Something went wrong. The agent's log says more.");
    }
  });
}
