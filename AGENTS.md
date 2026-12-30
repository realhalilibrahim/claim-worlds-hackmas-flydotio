# Claimworlds: instructions for coding agents

Read this first, whichever agent you are (Claude Code, Codex, or another). `CLAUDE.md` only points here.

## What we are building

Claimworlds is a personal agent for the owner of a company that processes insurance claims with AI. Every morning it reads the news about new models and leaves out the noise. If one matters, it asks. After a yes, it re-runs already settled claims in parallel copies of the same computer, one per strategy, and says which claim types should switch, which should stay, and what that is worth in money.

- **User:** the company owner. Too much AI news is their problem; peace of mind is what we sell.
- **Contest:** Fly.io Hack-mas 2026. Submissions close 1 January 2027, 23:59 Pacific (2 January, 10:59 Istanbul).
- **Hard requirements:** runs on a Fly.io Sprite, uses at least one Sprites connector, all code written 26 December to 1 January.

## Read before you work

| File | When |
|---|---|
| `docs/PLAN.md` | Always. Take the first unchecked task, in order |
| `docs/PRODUCT.md` | Before touching behaviour or copy |
| `docs/ARCHITECTURE.md` | Before touching Sprites, models or data flow |
| `docs/DATA.md` | Before touching claims, rules or scoring |
| `docs/BRAND.md` | Before touching anything visible |
| `docs/EVIDENCE.md` | Before writing any factual statement |

## Rules that are never broken

1. **No invented results.** Every number shown as a result comes from a stored run in `runs/`. Mock output is labelled "Mock" on screen. If a new model turns out worse, or nothing should switch, that is the result we show.
2. **The answer key never enters a world.** `data/key/` stays on the origin Sprite. Never `git clone` this repository on `cw-base`: it contains the key. Upload only the built worker, the instructions and `data/claims/`.
3. **Code decides, the model does not.** Scoring and the final recommendation are deterministic code with tests. No model grades another model.
4. **One test stops at $2.70, all tests together at $3.00** (`src/agent/setup.ts`). It is enforced before each call, using a worst-case estimate, across all worlds together. Develop with the mock model, then with the cheapest model on 2 claims.
5. **This repository is public. No secrets in git, prompts, logs, screenshots or worlds.** Model access goes through a Sprites connector. The one scoped Sprites token lives only on the origin, outside the project folder. No personal names, email addresses, account or organisation names in files. A committed secret counts as leaked: revoke it, do not only delete it.
6. **All claims are synthetic and say so.** No real people, insurers, policies or logos.
7. **Claimworlds never pays, denies or changes a real claim.** It recommends which model to use.
8. **Nothing is spent without the owner's yes.** Approval lives only on the private owner page and in the terminal, never on the public page. At most one open question at a time.
9. **Do not copy code or design from other Hack-mas entries.**

## Stack

- Node 22.18+ runs the TypeScript files directly, so there is no build step. ES modules. Prefer the standard library; ask before adding a runtime dependency.
- `node:test` for tests. Plain HTML, CSS and TypeScript for the web page, served by the same process on port 8080.
- Money is integer cents everywhere. Never use floats for money.

## Commands

```sh
npm test            # rules, world, budget, scoring, decision; no network
npm run typecheck
npm run claims      # rebuild data/ after changing src/claims/
npm run mock        # all five worlds on this machine with a stand-in model
npm run agent -- check --mock   # the morning round; also approve, decline, serve
npm run dev         # the page on port 8080, showing runs/latest or the mock run

# real money below: only with the owner's yes. Needs SPRITES_TOKEN or SPRITES_TOKEN_FILE
npm run measure -- --try 2 --cheap --limit 0.5   # real Sprites, a few cents; add --yes to start
npm run deploy      # puts a new version on the live Sprite, keeps its memory
npm run measure     # the full run; shows the plan and cost, --yes starts it
```

## Working style

- One task from `docs/PLAN.md` at a time. Tick it only when its "Done when" line is true, and commit then.
- Small commits, present tense, on `main`. If two agents work at once, each takes a different task and its own branch.
- If a fact about Fly.io is marked "to verify", test it on a real Sprite before building on it, then write the answer into `docs/ARCHITECTURE.md`.
- User-facing text is English, plain and short.
- When time runs short, cut from the bottom of the plan. Never cut rules 1 to 5.
