// @ts-check
import { $, addResult, drawAnswer, drawRings, drawSkipped, drawWorlds, el, modelName, newTotals, outcome, usd } from "./shared.js";

const PLAY_MS = 16000;

/** @type {any} */
let run;

function play() {
  $("#open").hidden = true;
  $("#skipped").hidden = true;
  $("#title").textContent = "Same claims. Five worlds.";
  $("#lead").textContent = "Every payout is checked against the amount that was already settled.";
  $("#worlds").hidden = false;
  drawWorlds(run);
  const totals = newTotals(run);
  const all = Object.entries(run.results).flatMap(([world, list]) => /** @type {any[]} */ (list).map((r, i) => ({ world, r, i })));
  const last = Math.max(...all.map((x) => x.r.finished_ms));
  // A mock run takes no time at all, so its results are spread evenly instead.
  const at = (/** @type {any} */ x) => (last > 1000 ? x.r.finished_ms / last : (x.i + Number(x.world) / 6) / run.claims.length) * PLAY_MS;
  const queue = all.sort((a, b) => at(a) - at(b));
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const start = performance.now();
  const step = () => {
    const now = still ? Infinity : performance.now() - start;
    while (queue.length && at(queue[0]) <= now) {
      const { world, r } = /** @type {any} */ (queue.shift());
      addResult(run, totals, world, r);
    }
    if (queue.length) requestAnimationFrame(step); else setTimeout(finish, still ? 0 : 1200);
  };
  step();
}

function finish() {
  drawAnswer(run);
  drawEvidence();
  $("#evidence").hidden = false;
}

function drawEvidence() {
  $("#grid thead").replaceChildren(el("tr", {}, el("th", { scope: "col" }, "Claim"), el("th", { scope: "col" }, "Used to"), el("th", { scope: "col" }, "Settled"), ...run.strategies.map((/** @type {any} */ s) => el("th", { scope: "col" }, `${s.world} ${s.name}`))));
  const rows = [];
  let type = "";
  for (const claim of run.claims) {
    if (claim.type !== type) { type = claim.type; rows.push(el("tr", { class: "group" }, el("th", { colspan: 8, scope: "rowgroup" }, type))); }
    const open = el("button", { type: "button" }, claim.claim_id);
    open.addEventListener("click", () => showClaim(claim));
    rows.push(el("tr", {}, el("td", {}, open), el("td", { class: "half" }, claim.split === "calibration" ? "choose" : "check"), el("td", {}, usd(claim.payout_cents)),
      ...run.strategies.map((/** @type {any} */ s) => {
        const r = find(s.world, claim.claim_id);
        const o = outcome(claim, r);
        return el("td", {}, el("i", { class: o === "ok" ? "ok" : "bad" }, { ok: "✓", over: "+", under: "−", failed: "×" }[o]), o === "failed" ? "none" : usd(r.payout_cents));
      })));
  }
  $("#grid tbody").replaceChildren(...rows);
}

const find = (/** @type {number} */ world, /** @type {string} */ id) => run.results[world].find((/** @type {any} */ r) => r.claim_id === id);

function showClaim(/** @type {any} */ claim) {
  // The story and the bills come first, because that is where the mistakes are.
  const order = ["claim-form.txt", "invoice-1.txt", "invoice-2.txt", "estimate.txt", "letter.txt", "policy.txt"];
  const docs = order.filter((name) => claim.documents[name]).map((name) => [name, claim.documents[name]]).map(([name, text]) => el("div", {}, el("h3", {}, name.replace(".txt", "").replaceAll("-", " ")), el("pre", {}, String(text))));
  const list = el("ul", { class: "payouts" }, ...run.strategies.map((/** @type {any} */ s) => {
    const r = find(s.world, claim.claim_id);
    const o = outcome(claim, r);
    const diff = Math.abs((r.payout_cents ?? 0) - claim.payout_cents);
    const note = { ok: "Exact", over: `Overpaid by ${usd(diff)}`, under: `Underpaid by ${usd(diff)}`, failed: "No valid answer" }[o];
    return el("li", {}, el("strong", {}, r.payout_cents === null ? "none" : usd(r.payout_cents)), `${s.world} ${s.name}`, el("small", { class: o === "ok" ? "" : "wrong" }, note), el("small", {}, `${modelName(r.model)}: ${r.reasons.join("; ") || "no reasons given"}`));
  }));
  $("#claim-body").replaceChildren(el("h2", { id: "claim-title" }, claim.claim_id), el("p", { class: "settled" }, `Settled at ${usd(claim.payout_cents)}. Synthetic claim.`), el("div", { class: "two" }, el("div", {}, ...docs), el("div", {}, el("h3", {}, "What each world paid"), list)));
  /** @type {HTMLDialogElement} */ ($("#claim")).showModal();
}

try {
  const response = await fetch("replay.json");
  if (!response.ok) throw new Error();
  run = await response.json();
  if (run.note?.question) {
    $("#title").textContent = "Good morning.";
    $("#lead").textContent = run.note.text.replace(/^Good morning\. /, "");
    $("#open").textContent = "Yes, start the test";
    drawSkipped(run.note.skipped);
  } else {
    $("#title").textContent = `${modelName(run.models.strong.id)} is out. Should your claims switch?`;
    $("#lead").textContent = `Claimworlds runs ${run.claims.length} settled claims again in five parallel worlds, one for each way you could use the new model.`;
  }
  $("#notice").hidden = false;
  $("#notice").textContent = run.mock ? "Mock run. These results come from a stand-in model and mean nothing." : `Recorded run, measured on ${run.measuredOn}. Replaying it calls no model.`;
  drawRings(run);
  $("#open").hidden = false;
  $("#open").addEventListener("click", play);
} catch {
  $("#title").textContent = "The run could not be loaded";
  $("#lead").textContent = "Reload the page. If it still fails, the recorded run is missing on the server.";
}
