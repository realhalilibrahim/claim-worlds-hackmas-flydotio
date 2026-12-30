import { readFile } from "node:fs/promises";
import { createServer, type OutgoingHttpHeaders, type Server, type ServerResponse } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".woff2": "font/woff2" };

export async function sendFile(res: ServerResponse, file: string, headers: OutgoingHttpHeaders): Promise<void> {
  const body = await readFile(file);
  res.writeHead(200, { ...headers, "Content-Type": TYPES[extname(file)] }).end(body);
}

/** Serves the page and one replay. It reads two places only and has no action a visitor could trigger. */
export function pageServer(webDir: string, replayFile: string): Server {
  const root = resolve(webDir);
  return createServer(async (req, res) => {
    const headers = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Content-Security-Policy": "default-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'" };
    if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405, headers).end(); return; }
    try {
      const path = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname);
      const file = path === "/replay.json" ? resolve(replayFile) : join(root, normalize(path === "/" ? "/index.html" : path));
      const type = TYPES[extname(file)];
      if (!type || (path !== "/replay.json" && !file.startsWith(root + sep))) throw new Error("not served");
      const body = await readFile(file);
      res.writeHead(200, { ...headers, "Content-Type": type, "Cache-Control": extname(file) === ".woff2" ? "public, max-age=604800" : "no-cache" }).end(req.method === "HEAD" ? undefined : body);
    } catch {
      res.writeHead(404, { ...headers, "Content-Type": "text/plain" }).end("Not found");
    }
  });
}
