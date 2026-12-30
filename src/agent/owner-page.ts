import { createServer, type Server } from "node:http";
import { sendFile } from "../server.ts";

export interface OwnerPage {
  /** Everything the page shows, as plain data. */
  state: () => unknown;
  answer: (modelId: string, yes: boolean) => void;
}

const FILES = new Set(["/owner.js", "/shared.js", "/style.css", "/assets/asleep.jpg", "/assets/awake.jpg", "/assets/mark.svg", "/assets/young-serif.woff2", "/assets/instrument-sans.woff2"]);
const HEADERS = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin", "Content-Security-Policy": "default-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'" };

/**
 * The one place where the owner can say yes. It has no login of its own: it must run as a separate
 * Sprite service whose URL stays private, never on the public page.
 */
export function ownerServer(page: OwnerPage, webDir = "web"): Server {
  return createServer(async (req, res) => {
    const reply = (code: number, text: string, type = "text/plain; charset=utf-8"): void => { res.writeHead(code, { ...HEADERS, "Content-Type": type }).end(text); };
    try {
      if (req.method === "GET") {
        if (req.url === "/") await sendFile(res, `${webDir}/owner.html`, HEADERS);
        else if (req.url === "/state.json") reply(200, JSON.stringify(page.state()), "application/json");
        else if (FILES.has(req.url ?? "")) await sendFile(res, webDir + req.url, HEADERS);
        else reply(404, "Not found");
        return;
      }
      if (req.method !== "POST" || req.url !== "/answer") { reply(404, "Not found"); return; }
      // Another site must not be able to say yes in the owner's browser.
      if (req.headers["sec-fetch-site"] !== "same-origin") { reply(403, "Answer from the page itself."); return; }
      let body = "";
      for await (const chunk of req) { body += String(chunk); if (body.length > 1000) { reply(413, "Too long"); return; } }
      const form = new URLSearchParams(body);
      const choice = form.get("answer");
      if (choice !== "yes" && choice !== "no") { reply(400, "Choose yes or no."); return; }
      try { page.answer(form.get("model") ?? "", choice === "yes"); } catch { reply(409, "This question was already answered. Go back and reload the page."); return; }
      res.writeHead(303, { ...HEADERS, Location: "/" }).end();
    } catch (error) {
      console.error(error);
      if (!res.headersSent) reply(500, "Something went wrong. The agent's log says more.");
    }
  });
}
