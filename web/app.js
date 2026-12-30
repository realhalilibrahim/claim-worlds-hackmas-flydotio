// @ts-check
/** The same five steps twice: live on the owner's private page, and as a recording on the public page. */
import { $, addResult, drawAnswer, drawClaims, drawNews, drawProof, drawSprites, drawTest, el, step, telling } from "./draw.js";

const MOCK = "Mock run. These results come from a stand-in model and mean nothing.";
const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

function openProof(/** @type {any} */ run, /** @type {string} */ id = telling(run)) { drawProof(run, id); step("proof"); scrollTo(0, 0); }

// ---- the public recording: no action here reaches a model ----

async function recording() {
  const response = await fetch("replay.json");
  if (!response.ok) throw new Error();
  const run = await response.json();
  $("#notice").hidden = false;
  $("#notice").textContent = run.mock ? MOCK : `A recording of a real test on ${run.measuredOn}, with made-up claims. Nothing you click here costs money.`;
  $("#pick").hidden = true;
  $("#sample").classList.add("main");
  $("#sample").textContent = `Use the ${run.claims.length} sample claims`;
  $("#claims-lead").textContent = "One folder per claim, and what you really paid. The owner keeps them in Box; here you use made-up ones.";
  let turn = 0;
  const show = {
    claims: () => { drawClaims(run.claims, 0); $("#add").hidden = false; $("#saving").hidden = true; },
    news: () => drawNews(run.note),
    test: () => void play(++turn),
    answer: () => drawAnswer(run),
    proof: () => drawProof(run, telling(run)),
  };
  const go = (/** @type {keyof typeof show} */ name) => { turn++; show[name](); step(name); scrollTo(0, 0); };
  async function play(/** @type {number} */ mine) {
    const totals = drawTest(run);
    const all = Object.entries(run.results).flatMap(([world, list]) => /** @type {any[]} */ (list).map((r, i) => ({ world, r, i })));
    const last = Math.max(...all.map((x) => x.r.finished_ms));
    const real = last > 1000;
    const at = (/** @type {any} */ x) => (real ? x.r.finished_ms / last : (x.i + Number(x.world) / 6) / run.claims.length);
    all.sort((a, b) => at(a) - at(b));
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const left = Object.fromEntries(Object.entries(run.results).map(([w, l]) => [w, /** @type {any[]} */ (l).length]));
    drawSprites(run.strategies.map((/** @type {any} */ s) => ({ world: s.world, state: "working" })));
    const start = performance.now();
    for (const x of all) {
      const due = still ? 0 : at(x) * 14_000 - (performance.now() - start);
      if (due > 0) await wait(due);
      if (mine !== turn) return;
      addResult(run, totals, x.world, x.r);
      if (--left[x.world] === 0) drawSprites([{ world: Number(x.world), state: "finished" }]);
    }
    await wait(still ? 0 : 2_000);
    if (mine === turn) go("answer");
  }
  $("#sample").addEventListener("click", async () => {
    $("#add").hidden = true;
    $("#saving").hidden = false;
    for (let i = 1; i <= run.claims.length; i++) { drawClaims(run.claims, i / run.claims.length); $("#saving").textContent = `${i} of ${run.claims.length} claims`; await wait(45); }
    await wait(700);
    go("news");
  });
  $("#yes").addEventListener("click", () => go("test"));
  $("#no").hidden = true;
  $("#to-proof").addEventListener("click", () => go("proof"));
  $("#claim").addEventListener("change", (e) => drawProof(run, /** @type {HTMLSelectElement} */ (e.target).value));
  for (const item of document.querySelectorAll("#steps li")) {
    const button = el("button", { type: "button" }, item.textContent ?? "");
    button.addEventListener("click", () => go(/** @type {any} */ (/** @type {HTMLElement} */ (item).dataset.step)));
    item.replaceChildren(button);
  }
  go("claims");
}

// ---- the owner's page: real files, real Sprites, real money ----

function owner(/** @type {any} */ first) {
  let state = first;
  let shown = "";
  let drawnRun = "";
  /** @type {any} */
  let totals;
  /** @type {Set<string>} */
  let seen = new Set();

  function show() {
    const { phase, note, run } = state;
    $("#notice").hidden = !state.mock;
    $("#notice").textContent = MOCK;
    if (phase === "claims" || phase === "uploading") {
      const up = state.upload;
      $("#claims-lead").textContent = "One folder per claim, and what you really paid. They are kept in your own Box.";
      $("#add").hidden = phase === "uploading";
      $("#saving").hidden = phase !== "uploading";
      if (up) $("#saving").textContent = up.done < up.total ? `Saving ${up.done} of ${up.total} files` : "Saved. Reading the AI news.";
      $("#problem").hidden = !state.problem;
      $("#problem").textContent = state.problem;
      if (up) drawClaims(up.claims, up.done / up.total);
      else if (phase !== shown) drawClaims(["auto", "property", "medical"].flatMap((type) => Array.from({ length: 8 }, () => ({ claim_id: "", type }))), 0);
      step("claims");
    } else if (phase === "testing") {
      if (run) {
        if (run.runId !== drawnRun) { drawnRun = run.runId; seen = new Set(); totals = drawTest(run); }
        drawSprites(run.sprites);
        for (const [world, list] of Object.entries(run.results)) for (const r of /** @type {any[]} */ (list)) {
          const id = `${world}/${r.claim_id}`;
          if (!seen.has(id)) { seen.add(id); addResult(run, totals, world, r); }
        }
      } else if (phase !== shown) drawTest(state);
      step("test");
    } else if (phase === shown) {
      // Drawing again would close an open list, so a waiting page stays as it is.
    } else if (phase === "done") { drawAnswer(run); step("answer"); } else {
      if (phase === "question") drawNews(note);
      else {
        $("#news-lead").textContent = state.status || (note ? "Nothing needs you today." : "I have not looked at the news yet.");
        $("#cost").textContent = "";
        $("#skipped").hidden = true;
      }
      $("#question").hidden = phase === "quiet" || !state.canTest;
      if (!state.canTest) $("#cost").textContent = "Tests are switched off on this Sprite, so nothing can be spent.";
      $("#no").hidden = phase !== "question";
      $("#yes").textContent = phase === "stopped" ? "Try again" : "Yes, start the test";
      step("news");
    }
    shown = phase;
  }

  async function send(/** @type {string} */ path, /** @type {BodyInit} */ body, type = "application/json") {
    const response = await fetch(path, { method: "POST", headers: { "Content-Type": type }, body });
    $("#problem").hidden = response.ok;
    if (!response.ok) $("#problem").textContent = await response.text();
    await refresh();
  }
  const reply = (/** @type {string} */ yes) => send("answer", new URLSearchParams({ model: state.note?.question?.modelId ?? state.retry, answer: yes }), "application/x-www-form-urlencoded");
  $("#yes").addEventListener("click", () => reply("yes"));
  $("#no").addEventListener("click", () => reply("no"));
  $("#sample").addEventListener("click", () => send("claims", JSON.stringify({ sample: true })));
  $("#folder").addEventListener("change", async (e) => {
    const files = [.../** @type {HTMLInputElement} */ (e.target).files ?? []].filter((f) => /\.(txt|csv)$/.test(f.name));
    const texts = await Promise.all(files.map(async (f) => [f.webkitRelativePath.split("/").slice(1).join("/"), await f.text()]));
    await send("claims", JSON.stringify({ files: Object.fromEntries(texts) }));
  });
  $("#to-proof").addEventListener("click", () => openProof(state.run));
  $("#claim").addEventListener("change", (e) => drawProof(state.run, /** @type {HTMLSelectElement} */ (e.target).value));

  async function refresh() {
    const response = await fetch("state.json", { cache: "no-store" });
    if (!response.ok) throw new Error();
    state = await response.json();
    show();
  }
  async function watch() {
    for (let idle = 1; ; idle++) {
      // Quick while something runs. The owner's own click must not wait for a slow turn to end.
      await wait(500);
      if (!["testing", "uploading"].includes(state.phase) && idle % 10) continue;
      await refresh().catch(() => { $("#notice").hidden = false; $("#notice").textContent = "The agent does not answer right now. This page keeps trying."; });
    }
  }
  show();
  void watch();
}

try {
  if (document.documentElement.dataset.live === undefined) await recording();
  else owner(await (await fetch("state.json", { cache: "no-store" })).json());
} catch {
  $("#notice").hidden = false;
  $("#notice").textContent = "The page could not be loaded. Reload it. If it still fails, the recording is missing on the server.";
}
