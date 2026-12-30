# Claims, rules and scoring

## The set

24 synthetic claims: 8 auto, 8 property, 8 medical. Each claim is a folder of text documents: policy extract, claim form, and one to four of repair estimate, invoice, police or incident report, medical bill, correspondence.

Each type has 4 **calibration** claims and 4 **holdout** claims, assigned before any model runs.

## Difficulty

Every type includes at least one of each:

- a plain claim that should be paid in full
- a deductible plus a sub-limit
- an exclusion hidden in the policy wording
- a duplicate or non-covered invoice line
- two documents that disagree, where the policy says which one wins
- a claim that should be denied

Source: `src/claims/set.ts`. `npm run claims` writes the documents and the key.

Do not tune claims after seeing model results. If a claim is wrong or ambiguous, fix it, note it in `data/CHANGELOG.md`, and rerun every world.

## Answer key

`data/key/` is produced by deterministic rules in code from structured facts. The documents are written from the same facts. A test recomputes every payout. A person reads all 24 claims once before the measured run.

## What a world returns

```json
{"claim_id":"auto-03","decision":"pay","payout_cents":184250,"reasons":["deductible 50000","exclusion 4.2"],"sources":["policy.txt","invoice-1.txt"]}
```

`decision` is `pay` or `deny`; a denied claim has a payout of 0. Invalid output gets one retry, then counts as a failed claim. Failures are shown, never dropped.

## Scoring

For each claim, against the key:

- `overpaid = max(0, payout - correct)`
- `underpaid = max(0, correct - payout)`
- `exact = decision matches and payout matches to the cent`
- a failed claim is reported separately and charged as the full correct amount underpaid

For a world and claim type: `error_cost = overpaid + underpaid + model_cost`.

Overpaid and underpaid are always shown separately. Underpaying a customer is not a saving.

## Decision per claim type

1. On **calibration** claims, pick the strategy with the lowest error cost.
2. If that is world 1, the decision is **keep**.
3. Otherwise check it on **holdout** claims, which played no part in the choice. If it has a lower error cost than world 1 and no more failed claims, the decision is **switch**.
4. If calibration and holdout disagree, or it fails on more claims than world 1 in either half, the decision is **not enough evidence**. A tie keeps world 1.

## Report card

The owner's first question is simpler: is the new model a plus or a minus? `src/score/card.ts` compares world 2 with world 1 for each claim type, in money. If the two halves point in different directions, the answer is **unclear**. The agent keeps every card, so the owner builds up a history of models on their own claims.

The page always shows the sample size. Four claims per split is a demonstration, not proof, and we say so.
