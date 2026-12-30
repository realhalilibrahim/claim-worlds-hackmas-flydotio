# Claimworlds: instructions for coding agents

Read this first, whichever agent you are (Claude Code, Codex, or another). `CLAUDE.md` only points here.

## What we are building

When a new AI model ships, Claimworlds re-runs a company's already settled insurance claims in parallel copies of the same computer, one per strategy, and says which claim types should switch, which should stay, and what that is worth in money.

- **User:** the claims operations lead at a company that processes claims with AI. It is their personal agent.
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
4. **Spending stops at $9.** Total model budget is $10. `BUDGET_USD=9` is enforced before each call, using a worst-case estimate, across all worlds together. Develop with the mock model, then with the cheapest model on 2 claims.
5. **This repository is public. No secrets in git, prompts, logs, screenshots or worlds.** Model access goes through a Sprites connector. The one scoped Sprites token lives only on the origin, outside the project folder. No personal names, email addresses, account or organisation names in files. A committed secret counts as leaked: revoke it, do not only delete it.
6. **All claims are synthetic and say so.** No real people, insurers, policies or logos.
7. **Claimworlds never pays, denies or changes a real claim.** It recommends which model to use.
8. **Do not copy code or design from other Hack-mas entries.**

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
npm run dev         # the page on port 8080, showing runs/latest or the mock run

# still to build, see docs/PLAN.md
npm run measure     # full run on Sprites; prints the cost estimate and asks first
npm run export      # writes a finished run as a static replay
```

## Working style

- One task from `docs/PLAN.md` at a time. Tick it only when its "Done when" line is true, and commit then.
- Small commits, present tense, on `main`. If two agents work at once, each takes a different task and its own branch.
- If a fact about Fly.io is marked "to verify", test it on a real Sprite before building on it, then write the answer into `docs/ARCHITECTURE.md`.
- User-facing text is English, plain and short.
- When time runs short, cut from the bottom of the plan. Never cut rules 1 to 5.
