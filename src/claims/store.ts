import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import type { FlatFiles } from "./files.ts";

/** Where the owner's claims live. The agent keeps the name of the folder. Only the last test keeps the claim texts, for the proof. */
export interface ClaimStore {
  kind: "Box" | "folder";
  save(title: string, files: FlatFiles, progress: (done: number, total: number) => void): Promise<string>;
  load(folder: string): Promise<FlatFiles>;
  /** Puts one more file next to the claims. */
  add(folder: string, name: string, text: string): Promise<void>;
}

/** For development, when no Box connector is there. */
export function folderStore(root: string): ClaimStore {
  const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));
  return {
    kind: "folder",
    async save(title, files, progress) {
      const folder = join(root, title.replace(/[^a-z0-9]+/gi, "-"));
      const all = Object.entries(files);
      for (const [i, [path, text]] of all.entries()) {
        mkdirSync(dirname(join(folder, path)), { recursive: true });
        writeFileSync(join(folder, path), text);
        progress(i + 1, all.length);
        const pace = Number(process.env.MOCK_PACE_MS ?? 0);
        if (pace > 0) await sleep(pace / 20);
      }
      return folder;
    },
    async load(folder) { return Object.fromEntries(walk(folder).filter((f) => !f.endsWith(".md")).map((f) => [relative(folder, f), readFileSync(f, "utf8")])); },
    async add(folder, name, text) { writeFileSync(join(folder, name), text); },
  };
}

interface BoxItem { id: string; type: string; name: string }

/** The Box connector. The gateway adds the credential, so this code never sees one. */
export function boxStore(gateway: string, fetcher: typeof fetch = fetch, pause: (ms: number) => Promise<unknown> = sleep): ClaimStore {
  const base = gateway.replace(/\/$/, "");
  const call = async (path: string, init: () => RequestInit = () => ({})): Promise<Response> => {
    for (let attempt = 0; ; attempt++) {
      const response = await fetcher(base + path, { signal: AbortSignal.timeout(30_000), ...init() });
      if (response.ok) return response;
      if ((response.status === 429 || response.status >= 500) && attempt < 5) { await pause(1_000 * 2 ** attempt); continue; }
      throw new Error(`Box answered ${response.status}: ${(await response.text().catch(() => "")).slice(0, 160)}`);
    }
  };
  const makeFolder = async (name: string, parent: string): Promise<string> =>
    ((await (await call("/2.0/folders", () => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, parent: { id: parent } }) }))).json()) as BoxItem).id;
  const upload = async (name: string, parent: string, text: string): Promise<void> => {
    await call("/upload/files/content", () => {
      const form = new FormData();
      form.append("attributes", JSON.stringify({ name, parent: { id: parent } }));
      form.append("file", new Blob([text]), name);
      return { method: "POST", body: form };
    });
  };
  const list = async (folder: string): Promise<BoxItem[]> => ((await (await call(`/2.0/folders/${folder}/items?limit=1000&fields=id,type,name`)).json()) as { entries: BoxItem[] }).entries;
  const read = async (id: string): Promise<string> => (await call(`/2.0/files/${id}/content`)).text();

  return {
    kind: "Box",
    async save(title, files, progress) {
      const folder = await makeFolder(title, "0");
      const all = Object.entries(files);
      const inside = [...new Set(all.map(([path]) => path).filter((p) => p.includes("/")).map((p) => p.split("/")[0]!))];
      const ids = new Map(await inTurns(inside, 4, async (name) => [name, await makeFolder(name, folder)] as const));
      let done = 0;
      await inTurns(all, 4, async ([path, text]) => {
        const [first, second] = path.split("/") as [string, string?];
        await upload(second ?? first, second ? ids.get(first)! : folder, text);
        progress(++done, all.length);
      });
      return folder;
    },
    async load(folder) {
      const top = await list(folder);
      const files: FlatFiles = {};
      const wanted = [...top.filter((i) => i.name === "settled.csv").map((i) => ({ path: i.name, id: i.id })),
        ...(await inTurns(top.filter((i) => i.type === "folder"), 4, async (sub) => (await list(sub.id)).filter((i) => i.type === "file").map((i) => ({ path: `${sub.name}/${i.name}`, id: i.id })))).flat()];
      await inTurns(wanted, 6, async ({ path, id }) => { files[path] = await read(id); });
      return files;
    },
    add: (folder, name, text) => upload(name, folder, text),
  };
}

/** Does the work a few at a time, because Box allows only so many calls a second. */
async function inTurns<T, R>(items: T[], width: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length) as R[];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(width, items.length) }, async () => { while (next < items.length) { const i = next++; results[i] = await work(items[i]!); } }));
  return results;
}
