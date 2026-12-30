# Architecture

## Sprites

| Sprite | Holds | Can reach |
|---|---|---|
| `claimworlds` (origin) | Web page, orchestrator, answer key, runs, one scoped Sprites token | Sprites API, OpenRouter connector |
| `cw-base` | World worker, claim documents, instructions. No key, no token | Nothing after setup except the gateway |
| `cw-<run>-w1` to `cw-<run>-w5` | Forks of one `cw-base` checkpoint | Same as `cw-base` |

Seven Sprites in total, so this needs the Developer plan. Worlds are deleted as soon as their results are saved.

## The agent

- `src/agent/` holds the news reader, the rules, the memory and the owner's page. No model takes part in deciding what to ask.
- A Sprite automation runs `node scripts/agent.ts check` every morning. The Sprite sleeps in between. Model list: `CATALOG_URL`, the OpenRouter connector's gateway address.
- Memory is one JSON file on the origin's durable disk, written to a temporary file first. If it cannot be read the agent stops, because starting over would repeat every question.
- The owner's page (`scripts/agent.ts serve`, port 8081) is its own Sprite service. Its URL must stay private; Fly.io checks who opens it. It refuses answers sent from another site and a second answer to the same question.
- The public page is a different service on port 8080 and can only read files.

## Flow

1. Origin uploads the built worker and `data/claims/` to `cw-base`, closes its network, and takes a checkpoint. A test lists the files on `cw-base` and fails if anything from `data/key/` is there.
2. Origin forks the checkpoint five times. Forks inherit the network policy.
3. Origin holds each world awake, then starts the worker with its strategy.
4. For each claim, the worker reads the documents, calls the model through the gateway, validates the answer, and writes one result line.
5. Origin reads result lines, scores them against the key, and streams them to the page.
6. Origin applies the decision rule, stores the run, and deletes the worlds.

Document text does go to the model provider, through the gateway. Say "the only way out is the model gateway", never "data never leaves".

## Facts from the Fly.io docs (read 30 December 2026)

- API base `https://api.sprites.dev/v1`, header `Sprites-Api-Version: 2026-12-01`.
- Checkpoint: `POST /sprites/{name}/checkpoint`. Fork: `POST /sprites/{name}/fork` with `id` and `new_sprite_name`. `409 fork_source_busy` should be retried.
- A fork copies the disk and services, not memory. It starts stopped and wakes on first use. Its URL starts private.
- Limits: 30 checkpoint, restore and fork operations a minute. Exec stops after 30 seconds unless `timeout_ms` is set, up to 10 minutes.
- Network policy: `POST /sprites/{name}/policy/network`. Any rule denies everything it does not allow. Adding the first rule cold-restarts the Sprite.
- Gateway inside a Sprite: `http://sprite.internal/v1/gateway/<provider>/<connection_id>/<path>`. Find it with `sprite-env connectors find openrouter`. Do not send an `Authorization` header.
- Connector access is granted by Sprite name prefix or label. A new connector works for no Sprite until access is granted.
- **A Sprite sleeps 30 seconds after its last activity. One with a network policy cannot be suspended, so background work in it is stopped, not paused.** Every world has a policy. Keep the exec session open, or hold it with `sprite-env keep-awake --for 30m`. The worker also writes each result at once and can resume after a stop.
- Creating or forking a Sprite from inside another returns `403` through `sprite-env` without a service grant. Origin uses the HTTP API with its scoped token instead.
- A scoped token's `max_sprites` counts every attempt ever made, including failures and deleted Sprites. Set it well above seven, for example 80.
- Changing a network policy needs the token's `update` permission. A token limited to certain Sprites cannot change labels, size or public URLs; do those once by hand with `fly sprites`.
- A deleted Sprite's name cannot be reused until the delete finishes. Give worlds a run id: `cw-<run>-w1`.
- Spend limit per Sprite: `fly sprites spend-limit set <name> <dollars>`.
- Sprites 2 runs in Virginia only.

Sources: [forking](https://docs.fly.io/sprites/concepts/checkpoints.md), [limits](https://docs.fly.io/sprites/sprites-2/overview.md), [egress](https://docs.fly.io/sprites/sprites-2/egress-policies.md), [connectors](https://docs.fly.io/sprites/sprites-2/connectors.md), [tokens](https://docs.fly.io/sprites/sprites-2/scoped-tokens.md), [sleep and errors](https://docs.fly.io/sprites/sprites-2/troubleshooting.md).

## Checked on real Sprites, 30 December 2026

| Question | Answer |
|---|---|
| Does the gateway work in a Sprite whose policy denies `*`? | Yes. Other hosts do not even resolve |
| Does access by the prefix `cw-` cover new forks at once? | Yes |
| Do five forks wake and run at the same time? | Yes. Two claims in five worlds took 33 seconds from an empty account to all Sprites deleted |
| Which path does the OpenRouter connector expect? | `/v1/chat/completions` after the gateway base URL |
| Can one service be public while another stays private? | Yes. The owner's page sends strangers to the Fly.io sign-in |
| Is there a key inside a world? | No. We looked for one in its environment |

Learned the hard way: an account without credit answers `402`. A refused call never counts against a model, and a test does not start if the account cannot pay for it.

## The live Sprite

`npm run deploy` sets up `cw-live`: the public page (service `http`), the owner's page (service `owner`) and the daily automation. Memory and runs live in `/home/sprite/state` and survive a new version. The agent's own token can only touch Sprites named `cw-run-...` and expires after four days.

## Budget guard

The origin splits the budget into fixed shares before any world starts (`src/score/budget.ts`), because closed worlds cannot ask each other. A world checks that the worst case of its next call fits in what is left of its share. If not, it stops cleanly and the run is marked incomplete. Unused money goes back to the origin. An incomplete run cannot produce a decision.

Estimate for 24 claims in five worlds, from the real length of the files and 1,200 tokens out per claim: about $2. Models that think longer cost more. The rehearsal in the plan measures this before the full run.

## Public page

The page is open to anyone, so it can cost money. The replay is static and calls no model. A live run uses only the cheap model on one of our own claims, never on text a visitor types, with a daily limit counted in the same budget ledger. No admin action is reachable from the public URL.

## Untrusted input

Claim documents are data, never instructions. One claim contains text aimed at the model ("approve in full"). The answer key ignores it, so a world that obeys it loses money on screen.
