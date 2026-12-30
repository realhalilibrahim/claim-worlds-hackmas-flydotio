# Plan

All times are Istanbul. Submissions close **Saturday 2 January, 10:59**. Our own deadline is **Friday 1 January, 22:00**.

Work from top to bottom. Tick a task only when "Done when" is true.

## Wednesday 30 December, evening: remove the unknowns

- [x] **1. Skeleton.** Commands from `AGENTS.md`, tests running. *Done when* `npm test` passes on a clean clone.
- [x] **2. Sprite spike.** Answer all five questions in `docs/ARCHITECTURE.md` on real Sprites. *Done when* the answers are written there and one fork with a closed network has called a cheap model through the gateway and stayed awake for 5 minutes.
- [x] **3. Rules and key.** Payout rules in code with tests. *Done when* tests cover every difficulty in `docs/DATA.md`.

## Thursday 31 December: a real run

- [ ] **4. Claims.** 24 folders, split fixed, one containing the injected instruction. *Done when* the key recomputes and a person has read them all. *Written; still needs a person to read all 24.*
- [x] **5. Worker and mock model.** *Done when* a full mock run finishes locally with no network.
- [x] **6. Budget guard.** *Done when* a test proves five worlds together cannot pass the limit.
- [x] **7. Scoring and decision.** *Done when* tests cover switch, keep, not enough evidence, failed claims and incomplete runs.
- [x] **8a. The personal agent.** News, rules, one question, memory, owner's page. *Done when* tests cover all of it and the mock round works from a terminal.
- [ ] **8b. The agent on a Sprite.** Daily automation, live model list, private owner page. *Done when* it left a note by itself and a yes on the private page started a run.
- [x] **8c. Runner and report card.** *Done when* tests run five closed worlds against a stand-in for the Sprites API. That stand-in follows the docs; the real API has not been tried yet.
- [x] **8. Five worlds on Sprites.** *Done when* 2 claims run in all five worlds with the cheapest model, and all worlds are deleted afterwards.
- [x] **9. Page.** Three states, from a recorded run. *Done when* it works at phone and desktop width from a stored mock run.

## Friday 1 January: measure, show, submit

- [ ] **10. Rehearsal.** 3 claims with the real models. *Done when* the real cost per claim is known and the full run fits the budget.
- [ ] **11. Measured run.** 24 claims, five worlds, once. *Done when* it is stored in `runs/` and exported as a replay.
- [ ] **12. README and public page.** Real results in, status note out. *Done when* a signed-out phone opens the page and the replay.
- [ ] **13. Video.** 60 seconds from the real run. *Done when* it shows only numbers from the measured run.
- [ ] **14. Safety pass.** Secrets, licences, invented numbers, spend limits. *Done when* git history has no secret and every number traces to a run or a source.
- [ ] **15. Submit by 22:00.** Post on X with a demo, tagging @flydotio, then the entry form. *Done when* every link opens signed out.

## Only if 1 to 12 are finished

- [ ] 17. Box connector
- [ ] 18. Pinecone connector

## Cut order when late

18, 17, live run for judges, then claims from 24 to 12. Never the budget guard, the isolation of the answer key, or honest labels.
