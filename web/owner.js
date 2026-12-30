// @ts-check
import { $, addResult, drawAnswer, drawRings, drawSkipped, drawWorlds, el, newTotals } from "./shared.js";

/** @type {string} */
let shownRun = "";
/** @type {any} */
let totals;
/** @type {Set<string>} */
let seen = new Set();

function openRun(/** @type {any} */ live) {
  shownRun = live.runId;
  totals = newTotals(live);
  seen = new Set();
  drawRings(live);
  drawWorlds(live);
}

function showLive(/** @type {any} */ live) {
  if (live.runId !== shownRun) openRun(live);
  $("#worlds").hidden = false;
  $("#sprites").hidden = false;
  $("#sprites").replaceChildren(...live.sprites.map((/** @type {any} */ s) => el("li", { class: s.state }, el("b", {}, s.name), ` ${s.state}`)));
  for (const [world, list] of Object.entries(live.results)) for (const r of /** @type {any[]} */ (list)) {
    const id = `${world}/${r.claim_id}`;
    if (!seen.has(id)) { seen.add(id); addResult(live, totals, world, r); }
  }
}

function show(/** @type {any} */ state) {
  const { note, status, phase, live, answer, tested } = state;
  $("#notice").hidden = !state.mock;
  $("#notice").textContent = "Mock run. These results come from a stand-in model and mean nothing.";
  $("#question").hidden = phase !== "question";
  $("#skipped").hidden = true;
  if (live && phase !== "question") showLive(live);
  else drawRings({ strategies: state.strategies, claims: state.claims });

  if (phase === "testing") {
    $("#title").textContent = "Testing now.";
    $("#lead").textContent = live ? "The same settled claims, in five closed Fly.io Sprites." : "Preparing one Sprite. It will be copied five times.";
  } else if (phase === "done") {
    drawAnswer(answer);
    $("#lead").textContent = "One answer for each claim type. Nothing has been changed; that is up to you.";
    $("#sprites").hidden = true;
  } else {
    $("#title").textContent = "Good morning.";
    $("#lead").textContent = (status || note?.text || "I have not looked at the news yet.").replace(/^Good morning\. /, "");
    if (phase === "question") {
      /** @type {HTMLInputElement} */ ($("#model")).value = note.question.modelId;
      drawSkipped(note.skipped);
    }
  }
  $("#history").hidden = tested.length === 0 || phase === "testing";
  $("#history div").replaceChildren(...tested.map((/** @type {any} */ t) => el("article", {}, el("h3", {}, `${t.name}, ${t.on}`), el("ul", {}, ...t.lines.map((/** @type {string} */ l) => el("li", {}, l))))));
}

async function refresh() {
  try {
    const response = await fetch("state.json", { cache: "no-store" });
    if (!response.ok) throw new Error();
    const state = await response.json();
    // Drawing again would close an open list, so a waiting page stays as it is.
    if (state.phase === "testing" || state.phase !== document.body.dataset.phase) show(state);
    document.body.dataset.phase = state.phase;
  } catch {
    $("#lead").textContent = "The agent does not answer right now. This page keeps trying.";
  }
  setTimeout(refresh, document.body.dataset.phase === "testing" ? 1000 : 5000);
}
refresh();
