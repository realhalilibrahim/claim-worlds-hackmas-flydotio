// @ts-check
const $ = (/** @type {string} */ s) => /** @type {HTMLElement} */ (document.querySelector(s));
const usd = (/** @type {number} */ cents) => `$${Math.floor(cents / 100).toLocaleString("en-US")}.${String(cents % 100).padStart(2, "0")}`;
const modelCost = (/** @type {number} */ micros) => `$${(micros / 1e6).toFixed(micros < 1e5 && micros > 0 ? 3 : 2)}`;
const el = (/** @type {string} */ tag, /** @type {Record<string, string | number>} */ attrs = {}, /** @type {(Node | string)[]} */ ...kids) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  node.append(...kids);
  return node;
};
const svg = (/** @type {string} */ tag, /** @type {Record<string, string | number>} */ attrs = {}) => {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
};
const NAMES = { "anthropic/claude-sonnet-5.5": "Claude Sonnet 5.5", "anthropic/claude-opus-5.6": "Claude Opus 5.6", "moonshotai/kimi-k3.2-flash": "Kimi K3.2 Flash" };
const modelName = (/** @type {string} */ id) => NAMES[/** @type {keyof typeof NAMES} */ (id)] ?? id;
const RADIUS = (/** @type {number} */ world) => 240 + (world - 1) * 54;
const SHAPES = { ok: "M-6 0l4 5 8-9", over: "M-6 0h12M0-6v12", under: "M-6 0h12", failed: "M-5-5l10 10M5-5l-10 10" };
const PLAY_MS = 16000;

/** @type {any} */
let run;

/** @returns {"ok" | "over" | "under" | "failed"} */
function outcome(/** @type {any} */ claim, /** @type {any} */ result) {
  if (result.status === "failed") return "failed";
  const diff = result.payout_cents - claim.payout_cents;
  return diff > 0 ? "over" : diff < 0 ? "under" : result.decision === claim.decision ? "ok" : "failed";
}

function strategyText(/** @type {any} */ s) {
  if (s.model === "by-complexity") return `${modelName(run.models.cheap.id)} or ${modelName(run.models.strong.id)}, by claim`;
  return modelName(run.models[s.model].id) + (s.instructions === "updated" ? ", new instructions" : "");
}

function drawRings() {
  const root = $("#rings");
  root.replaceChildren();
  for (const { world } of run.strategies) root.append(svg("circle", { class: "band", id: `band-${world}`, r: RADIUS(world) }));
  for (let i = 0; i <= run.strategies.length; i++) {
    const r = RADIUS(1) - 27 + i * 54;
    root.append(svg("circle", { class: "ring light", r: r + 2.5 }), svg("circle", { class: "ring", r }));
  }
  for (const { world } of run.strategies) {
    run.claims.forEach((/** @type {any} */ claim, /** @type {number} */ i) => {
      const a = -Math.PI / 2 + ((i + 1) / (run.claims.length + 1)) * Math.PI * 2;
      const g = svg("g", { class: "mark", id: `m-${world}-${claim.claim_id}`, transform: `translate(${Math.cos(a) * RADIUS(world)} ${Math.sin(a) * RADIUS(world)})` });
      g.append(svg("rect", { x: -13, y: -10, width: 26, height: 20 }));
      root.append(g);
    });
    const n = svg("g", { class: "num", transform: `translate(0 ${-RADIUS(world)})` });
    const t = svg("text", { y: 5.5 });
    t.textContent = String(world);
    n.append(svg("circle", { r: 14 }), t);
    root.append(n);
  }
}

function drawWorlds() {
  const body = $("#worlds tbody");
  body.replaceChildren(...run.strategies.map((/** @type {any} */ s) => el("tr", { id: `w-${s.world}` },
    el("th", { scope: "row" }, el("b", {}, `${s.world} ${s.name}`), el("small", {}, strategyText(s))),
    el("td", {}, "$0.00"), el("td", {}, "$0.00"), el("td", {}, `0/${run.claims.length}`), el("td", {}, "$0.00"))));
}

function play() {
  $("#open").hidden = true;
  $("#skipped").hidden = true;
  $("#title").textContent = "Same claims. Five worlds.";
  $("#lead").textContent = "Every payout is checked against the amount that was already settled.";
  $("#worlds").hidden = false;
  drawWorlds();
  const totals = Object.fromEntries(run.strategies.map((/** @type {any} */ s) => [s.world, { over: 0, under: 0, exact: 0, cost: 0 }]));
  const byId = new Map(run.claims.map((/** @type {any} */ c) => [c.claim_id, c]));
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
      const claim = /** @type {any} */ (byId.get(r.claim_id));
      const o = outcome(claim, r);
      const mark = $(`#m-${world}-${r.claim_id}`);
      mark.classList.add(o === "ok" ? "ok" : "bad");
      mark.append(svg("path", { d: SHAPES[o] }));
      const t = totals[world];
      t.cost += r.cost_micros;
      if (o === "ok") t.exact += 1;
      if (o === "failed") t.under += claim.payout_cents;
      if (o === "over") t.over += r.payout_cents - claim.payout_cents;
      if (o === "under") t.under += claim.payout_cents - r.payout_cents;
      const cells = $(`#w-${world}`).querySelectorAll("td");
      [usd(t.over), usd(t.under), `${t.exact}/${run.claims.length}`, modelCost(t.cost)].forEach((text, i) => { cells[i].textContent = text; });
      cells[0].className = t.over ? "wrong" : "";
      cells[1].className = t.under ? "wrong" : "";
    }
    if (queue.length) requestAnimationFrame(step); else setTimeout(finish, still ? 0 : 1200);
  };
  step();
}

function finish() {
  const settled = run.decisions.some((/** @type {any} */ d) => d.verdict !== "not enough evidence");
  $("#title").textContent = settled ? "Now you know." : "Do not switch yet.";
  $("#lead").textContent = "One answer for each claim type.";
  const cat = /** @type {HTMLImageElement} */ ($("#cat"));
  if (settled) { cat.src = "assets/awake.jpg"; cat.alt = "The cat is awake and looks at you"; }
  $("#card-title").textContent = `Is ${modelName(run.models.strong.id)} a plus or a minus?`;
  $("#card tbody").replaceChildren(...run.card.map((/** @type {any} */ row) => {
    const sign = { plus: "Plus", minus: "Minus", same: "No difference", unclear: "Unclear" }[/** @type {"plus"} */ (row.sign)];
    const money = row.saved_cents === 0 ? "No change" : `${usd(Math.abs(row.saved_cents))} ${row.saved_cents > 0 ? "less" : "more"} paid wrongly`;
    const cost = row.model_cost_micros;
    return el("tr", {}, el("th", { scope: "row" }, row.type), el("td", { class: `sign ${row.sign}` }, sign), el("td", {}, money), el("td", {}, cost === 0 ? "No change" : `${modelCost(Math.abs(cost))} ${cost > 0 ? "more" : "less"}`));
  }));
  $("#decisions").replaceChildren(...run.decisions.map((/** @type {any} */ d) => {
    const s = run.strategies.find((/** @type {any} */ x) => x.world === d.candidate);
    const text = d.verdict === "switch" ? `Switch to world ${s.world}, ${s.name}` : d.verdict === "keep" ? "Keep today's setup" : "Not enough evidence";
    return el("div", {}, el("span", {}, d.type), el("b", {}, text), el("p", {}, d.why));
  }));
  $("#decisions").hidden = false;
  for (const d of run.decisions) if (d.verdict !== "not enough evidence") $(`#band-${d.candidate}`).classList.add("chosen");
  drawEvidence();
  $("#card").hidden = false;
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
    $("#skipped summary").textContent = `${run.note.skipped.length} left out, so you do not have to read about them`;
    $("#skipped ul").replaceChildren(...run.note.skipped.map((/** @type {any} */ s) => el("li", {}, el("b", {}, s.name), ` ${s.reason}`)));
    $("#skipped").hidden = false;
  } else {
    $("#title").textContent = `${modelName(run.models.strong.id)} is out. Should your claims switch?`;
    $("#lead").textContent = `Claimworlds runs ${run.claims.length} settled claims again in five parallel worlds, one for each way you could use the new model.`;
  }
  $("#notice").hidden = false;
  $("#notice").textContent = run.mock ? "Mock run. These results come from a stand-in model and mean nothing." : `Recorded run, measured on ${run.measuredOn}. Replaying it calls no model.`;
  drawRings();
  $("#open").hidden = false;
  $("#open").addEventListener("click", play);
} catch {
  $("#title").textContent = "The run could not be loaded";
  $("#lead").textContent = "Reload the page. If it still fails, the recorded run is missing on the server.";
}
