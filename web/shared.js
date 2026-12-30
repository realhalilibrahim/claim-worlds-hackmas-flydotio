// @ts-check
export const $ = (/** @type {string} */ s) => /** @type {HTMLElement} */ (document.querySelector(s));
export const usd = (/** @type {number} */ cents) => `$${Math.floor(cents / 100).toLocaleString("en-US")}.${String(cents % 100).padStart(2, "0")}`;
export const modelCost = (/** @type {number} */ micros) => `$${(micros / 1e6).toFixed(micros < 1e5 && micros > 0 ? 3 : 2)}`;
export const el = (/** @type {string} */ tag, /** @type {Record<string, string | number>} */ attrs = {}, /** @type {(Node | string)[]} */ ...kids) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  node.append(...kids);
  return node;
};
export const svg = (/** @type {string} */ tag, /** @type {Record<string, string | number>} */ attrs = {}) => {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
};
const NAMES = { "anthropic/claude-sonnet-5.5": "Claude Sonnet 5.5", "anthropic/claude-opus-5.6": "Claude Opus 5.6", "moonshotai/kimi-k3.2-flash": "Kimi K3.2 Flash" };
export const modelName = (/** @type {string} */ id) => NAMES[/** @type {keyof typeof NAMES} */ (id)] ?? id;
const RADIUS = (/** @type {number} */ world) => 240 + (world - 1) * 54;
export const SHAPES = { ok: "M-6 0l4 5 8-9", over: "M-6 0h12M0-6v12", under: "M-6 0h12", failed: "M-5-5l10 10M5-5l-10 10" };

/** @returns {"ok" | "over" | "under" | "failed"} */
export function outcome(/** @type {any} */ claim, /** @type {any} */ result) {
  if (result.status === "failed") return "failed";
  const diff = result.payout_cents - claim.payout_cents;
  return diff > 0 ? "over" : diff < 0 ? "under" : result.decision === claim.decision ? "ok" : "failed";
}

export function strategyText(/** @type {any} */ run, /** @type {any} */ s) {
  if (s.model === "by-complexity") return `${modelName(run.models.cheap.id)} or ${modelName(run.models.strong.id)}, by claim`;
  return modelName(run.models[s.model].id) + (s.instructions === "updated" ? ", new instructions" : "");
}

export function drawRings(/** @type {any} */ run) {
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

export function drawWorlds(/** @type {any} */ run) {
  const body = $("#worlds tbody");
  body.replaceChildren(...run.strategies.map((/** @type {any} */ s) => el("tr", { id: `w-${s.world}` },
    el("th", { scope: "row" }, el("b", {}, `${s.world} ${s.name}`), el("small", {}, strategyText(run, s))),
    el("td", {}, "$0.00"), el("td", {}, "$0.00"), el("td", {}, `0/${run.claims.length}`), el("td", {}, "$0.00"))));
}

export const newTotals = (/** @type {any} */ run) => Object.fromEntries(run.strategies.map((/** @type {any} */ s) => [s.world, { over: 0, under: 0, exact: 0, cost: 0 }]));

/** Marks one finished claim on its ring and adds it to its world's row. */
export function addResult(/** @type {any} */ run, /** @type {any} */ totals, /** @type {string | number} */ world, /** @type {any} */ r) {
  const claim = run.claims.find((/** @type {any} */ c) => c.claim_id === r.claim_id);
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

/** The title, the cat, the decisions and the report card. */
export function drawAnswer(/** @type {any} */ run) {
  const settled = run.decisions.some((/** @type {any} */ d) => d.verdict !== "not enough evidence");
  $("#title").textContent = settled ? "Now you know." : "Do not switch yet.";
  $("#lead").textContent = "One answer for each claim type.";
  if (settled) { const cat = /** @type {HTMLImageElement} */ ($("#cat")); cat.src = "assets/awake.jpg"; cat.alt = "The cat is awake and looks at you"; }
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
  $("#card").hidden = false;
  for (const d of run.decisions) if (d.verdict !== "not enough evidence") $(`#band-${d.candidate}`).classList.add("chosen");
}

export function drawSkipped(/** @type {any[]} */ skipped) {
  $("#skipped summary").textContent = `${skipped.length} left out, so you do not have to read about them`;
  $("#skipped ul").replaceChildren(...skipped.map((/** @type {any} */ s) => el("li", {}, el("b", {}, s.name), ` ${s.reason}`)));
  $("#skipped").hidden = skipped.length === 0;
}
