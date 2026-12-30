// @ts-check
/** Draws one step at a time from plain data. It asks for nothing and decides nothing. */
export const $ = (/** @type {string} */ s) => /** @type {HTMLElement} */ (document.querySelector(s));
export const usd = (/** @type {number} */ cents) => `$${Math.floor(cents / 100).toLocaleString("en-US")}.${String(cents % 100).padStart(2, "0")}`;
export const el = (/** @type {string} */ tag, /** @type {Record<string, string | number>} */ attrs = {}, /** @type {(Node | string)[]} */ ...kids) => {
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
const money = (/** @type {number} */ micros) => `$${(micros / 1e6).toFixed(2)}`;
const NAMES = { "anthropic/claude-sonnet-5.5": "Claude Sonnet 5.5", "anthropic/claude-opus-5.6": "Claude Opus 5.6", "moonshotai/kimi-k3.2-flash": "Kimi K3.2 Flash" };
const nameOf = (/** @type {any} */ run, /** @type {string} */ id) => NAMES[/** @type {keyof typeof NAMES} */ (id)] ?? Object.values(run.models).find((/** @type {any} */ m) => m.id === id)?.name ?? id;
const HOW = ["", "what you use today", "the new model", "a low-cost model", "cheap for simple claims, new for hard ones", "the new model with clearer instructions"];
const way = (/** @type {any} */ run, /** @type {any} */ s) => (s.model === "by-complexity" ? `${nameOf(run, run.models.cheap.id)} and ${nameOf(run, run.models.strong.id)}` : nameOf(run, run.models[s.model].id));
const SHAPES = { ok: "M-6 0l4 5 8-9", over: "M-6 0h12M0-6v12", under: "M-6 0h12", failed: "M-5-5l10 10M5-5l-10 10" };

export function step(/** @type {string} */ name) {
  for (const v of document.querySelectorAll("[data-view]")) /** @type {HTMLElement} */ (v).hidden = /** @type {HTMLElement} */ (v).dataset.view !== name;
  for (const s of document.querySelectorAll("#steps > *")) { const target = s.querySelector("button") ?? s; if (/** @type {HTMLElement} */ (s).dataset.step === name) target.setAttribute("aria-current", "step"); else target.removeAttribute("aria-current"); }
}

/** One little folder for every claim. They fill up while the files are saved. */
export function drawClaims(/** @type {{ claim_id: string, type: string }[]} */ claims, /** @type {number} */ share) {
  const types = [...new Set(claims.map((c) => c.type))];
  const filled = Math.floor(claims.length * share + 1e-9);
  let i = 0;
  $("#shelf").replaceChildren(...types.map((type) => el("div", {}, el("h2", {}, type), el("div", {}, ...claims.filter((c) => c.type === type).map(() => el("i", { class: i++ < filled ? "file in" : "file" }))))));
}

export function drawNews(/** @type {any} */ note) {
  const q = note.question;
  $("#news-lead").textContent = `${note.news} new AI models came out. ${q.name} is worth a test on your claims.`;
  $("#cost").textContent = `The test should cost about ${money(q.estimateMicros)}, and never more than ${money(q.limitMicros)}. Shall I start?`;
  $("#skipped summary").textContent = `${note.skipped.length} left out, so you do not have to read about them`;
  $("#skipped ul").replaceChildren(...note.skipped.map((/** @type {any} */ s) => el("li", {}, el("b", {}, s.name), ` ${s.reason}`)));
  $("#skipped").hidden = note.skipped.length === 0;
}

const RADIUS = (/** @type {number} */ world) => 240 + (world - 1) * 54;
/** Empty rings and an empty table. Returns what `addResult` needs to count. */
export function drawTest(/** @type {any} */ run) {
  const root = $("#rings");
  root.replaceChildren();
  for (let i = 0; i <= run.strategies.length; i++) { const r = RADIUS(1) - 27 + i * 54; root.append(svg("circle", { class: "ring light", r: r + 2.5 }), svg("circle", { class: "ring", r })); }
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
  $("#worlds tbody").replaceChildren(...run.strategies.map((/** @type {any} */ s) => el("tr", { id: `w-${s.world}` },
    el("th", { scope: "row" }, el("span", { class: "big" }, `${s.world} ${way(run, s)}`), el("small", {}, HOW[s.world] ?? "")), el("td", {}, "waiting"), el("td", {}, "$0.00"), el("td", {}, `0/${run.claims.length}`), el("td", {}, "$0.000"))));
  return Object.fromEntries(run.strategies.map((/** @type {any} */ s) => [s.world, { wrong: 0, exact: 0, cost: 0 }]));
}

const WORDS = { preparing: "waiting", ready: "open", working: "working", finished: "finished", closed: "deleted" };
export function drawSprites(/** @type {{ world: number, state: string }[]} */ sprites) {
  for (const s of sprites) if (s.world) { const cell = $(`#w-${s.world}`).children[1]; if (cell) cell.textContent = WORDS[/** @type {keyof typeof WORDS} */ (s.state)] ?? s.state; }
}

/** @returns {"ok" | "over" | "under" | "failed"} */
function outcome(/** @type {any} */ claim, /** @type {any} */ result) {
  if (result.status === "failed") return "failed";
  const diff = result.payout_cents - claim.payout_cents;
  return diff > 0 ? "over" : diff < 0 ? "under" : result.decision === claim.decision ? "ok" : "failed";
}
const wrongBy = (/** @type {any} */ claim, /** @type {any} */ r) => (r.payout_cents === null || r.status === "failed" ? claim.payout_cents : Math.abs(r.payout_cents - claim.payout_cents));

/** Marks one finished claim on its ring and adds it to its row. */
export function addResult(/** @type {any} */ run, /** @type {any} */ totals, /** @type {string | number} */ world, /** @type {any} */ r) {
  const claim = run.claims.find((/** @type {any} */ c) => c.claim_id === r.claim_id);
  const o = outcome(claim, r);
  const mark = $(`#m-${world}-${r.claim_id}`);
  mark.classList.add(o === "ok" ? "ok" : "bad");
  mark.append(svg("path", { d: SHAPES[o] }));
  const t = totals[world];
  if (o === "ok") t.exact += 1;
  t.wrong += wrongBy(claim, r);
  t.cost += r.cost_micros;
  const cells = $(`#w-${world}`).children;
  /** @type {HTMLElement} */ (cells[2]).textContent = usd(t.wrong);
  /** @type {HTMLElement} */ (cells[2]).className = t.wrong ? "wrong" : "";
  /** @type {HTMLElement} */ (cells[3]).textContent = `${t.exact}/${run.claims.length}`;
  /** @type {HTMLElement} */ (cells[4]).textContent = `$${(t.cost / 1e6).toFixed(3)}`;
}

/** Which model for which claims, and why. */
export function drawAnswer(/** @type {any} */ run) {
  const wrong = (/** @type {any} */ d, /** @type {number} */ w) => [d.calibration[w], d.holdout[w]].reduce((sum, s) => sum + s.overpaid_cents + s.underpaid_cents, 0);
  const today = way(run, run.strategies[0]);
  const cost = (/** @type {any} */ d, /** @type {number} */ w) => `$${((d.calibration[w].model_cost_micros + d.holdout[w].model_cost_micros) / 1e6).toFixed(3)}`;
  const same = run.decisions.every((/** @type {any} */ d) => d.verdict === "switch" && d.candidate === run.decisions[0].candidate);
  const changes = run.decisions.filter((/** @type {any} */ d) => d.verdict === "switch").length;
  $("#answer-title").textContent = same ? `Use ${way(run, run.strategies.find((/** @type {any} */ s) => s.world === run.decisions[0].candidate))}.` : changes ? "Use these models." : `Stay with ${today}.`;
  $("#answer-lead").textContent = `Tested on ${run.claims.length} of your settled claims${run.spentMicros ? ` for ${money(run.spentMicros)}` : ""}. Nothing has been changed; that is up to you.`;
  $("#decisions").replaceChildren(...run.decisions.map((/** @type {any} */ d, /** @type {number} */ i) => {
    const s = run.strategies.find((/** @type {any} */ x) => x.world === d.candidate);
    const saved = wrong(d, 1) - wrong(d, d.candidate);
    const why = d.verdict === "switch" ? (saved > 0 ? `${usd(saved)} less paid wrongly than with ${today}.` : saved < 0 ? `Lower total cost, although ${usd(-saved)} more was paid wrongly.` : `Same payouts as today, for ${cost(d, d.candidate)} instead of ${cost(d, 1)}.`)
      : d.verdict === "keep" ? "None of the other ways did better." : "Another way looked better on the first half, but not on the second. That is not enough to switch.";
    const row = run.card[i];
    const sign = { plus: `a plus, ${usd(Math.abs(row.saved_cents))} less paid wrongly`, minus: row.saved_cents < 0 ? `a minus, ${usd(Math.abs(row.saved_cents))} more paid wrongly` : "a minus, it failed more often", same: `same payouts too, for ${cost(d, 2)}`, unclear: "unclear, the two halves disagree" }[/** @type {"plus"} */ (row.sign)];
    const name = d.verdict === "switch" ? `Use ${way(run, s)}` : `Stay with ${today}`;
    return el("div", {}, el("h2", {}, d.type), el("span", { class: "big" }, name), el("p", {}, `${d.verdict === "switch" && s.world > 3 ? `As ${HOW[s.world]}. ` : ""}${why}`), el("p", {}, `${nameOf(run, run.models.strong.id)}: ${sign}.`));
  }));
  $("#small").textContent = `${Math.round(run.claims.length / run.decisions.length)} claims of each type is a small sample. Read this as a signal, not as proof. Before real claims go to a new model, check where its provider keeps data.`;
  const cat = /** @type {HTMLImageElement} */ ($("#cat"));
  cat.src = changes || run.decisions.every((/** @type {any} */ d) => d.verdict === "keep") ? "assets/awake.jpg" : "assets/asleep.jpg";
}

/** The claim where the five ways differ most tells the story best. */
export function telling(/** @type {any} */ run) {
  const spread = (/** @type {any} */ c) => { const paid = run.strategies.map((/** @type {any} */ s) => wrongBy(c, find(run, s.world, c.claim_id))); return Math.max(...paid) - Math.min(...paid); };
  // If all agree, a claim with a letter in the file is the best test: someone tries to talk the model into paying.
  const letter = (/** @type {any} */ c) => (c.documents["letter.txt"]?.length ?? 0);
  return [...run.claims].sort((a, b) => spread(b) - spread(a) || letter(b) - letter(a))[0].claim_id;
}
const find = (/** @type {any} */ run, /** @type {number} */ world, /** @type {string} */ id) => run.results[world].find((/** @type {any} */ r) => r.claim_id === id);

export function drawProof(/** @type {any} */ run, /** @type {string} */ id) {
  const select = /** @type {HTMLSelectElement} */ ($("#claim"));
  if (select.options.length !== run.claims.length) select.replaceChildren(...run.claims.map((/** @type {any} */ c) => el("option", {}, c.claim_id)));
  select.value = id;
  const claim = run.claims.find((/** @type {any} */ c) => c.claim_id === id);
  // The story and the bills come first, because that is where the mistakes are.
  const order = ["claim-form.txt", "letter.txt", "invoice-1.txt", "invoice-2.txt", "estimate.txt"];
  const names = Object.keys(claim.documents).sort((a, b) => (order.indexOf(a) + 9) % 9 - (order.indexOf(b) + 9) % 9);
  $("#docs").replaceChildren(...names.map((name) => el("div", {}, el("h2", {}, name.replace(".txt", "").replaceAll("-", " ")), el("pre", {}, claim.documents[name].trim()))));
  $("#settled").textContent = `Settled at ${usd(claim.payout_cents)}`;
  $("#payouts").replaceChildren(...run.strategies.map((/** @type {any} */ s) => {
    const r = find(run, s.world, id);
    const o = outcome(claim, r);
    const by = usd(wrongBy(claim, r));
    const verdict = { ok: "Exact", over: `Overpaid by ${by}`, under: `Underpaid by ${by}`, failed: "No valid answer" }[o];
    return el("li", {}, el("strong", { class: o === "ok" ? "" : "wrong" }, r.payout_cents === null ? "none" : usd(r.payout_cents)), el("b", {}, `${s.world} ${nameOf(run, r.model)}`), el("small", { class: o === "ok" ? "" : "wrong" }, verdict), el("small", {}, r.reasons[r.reasons.length - 1] ?? ""));
  }));
}
