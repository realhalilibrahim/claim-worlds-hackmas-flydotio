# Product

## One sentence

When a new AI model ships, Claimworlds re-runs settled claims in parallel worlds and says which claim types should switch, with the money behind the answer.

## Who it is for

- **User:** the claims operations lead at a company that processes claims with AI. Claimworlds is their personal agent.

## The five worlds

| World | Strategy | Question it answers |
|---|---|---|
| 1 Stay | Today's model, today's instructions | What are we comparing with? |
| 2 Strong | The new strong model | Is the best model worth its price? |
| 3 Cheap | A low-cost model | Can we pay less without paying wrongly? |
| 4 Mixed | Simple claims to cheap, complex claims to strong | Is one model the wrong question? |
| 5 Rewritten | The new strong model with updated instructions | Is the model the problem, or the instructions? |

World 4 routes by a rule fixed before the run (number of documents and exclusions), never by looking at results.

Starting models, all to be confirmed on OpenRouter before the first run:

| Role | Model | List price per million tokens, in / out |
|---|---|---|
| Today | `anthropic/claude-sonnet-5.5` | $2 / $10 |
| New strong | `anthropic/claude-opus-5.6` | $4 / $20 |
| Cheap | `moonshotai/kimi-k3.2-flash` | $0.30 / $1.20 |

The two non-baseline models were released on 21 and 22 December 2026, so the demo question is a real one.

## The page

One page, three states.

1. **Before:** "Claude Opus 5.6 is out. Should your claims switch?" One button: "Open five worlds".
2. **Running:** five worlds side by side. Each fills in claim by claim, with overpaid, underpaid and model cost counting up.
3. **Decision:** one summary with a line per claim type: switch, keep, or not enough evidence. Every line opens the claims behind it, so a judge can see the document, the payout and the settled amount.

Judges get the recorded replay by default, because it is instant and wakes nothing. A live run of one claim is available with a cheap model and a daily limit.

## Must have

- Five worlds on five real Sprites, forked from one checkpoint
- A stored, replayable run over 24 claims
- The decision slip with claim-level evidence
- Public URL that works on a phone

## Should have, in this order

1. Daily automation that checks the model list and prepares a morning note
2. Box connector: read claim files from a Box folder and write the decision back
3. Pinecone connector: remember past decisions

## Will not have

Accounts, payments, real claim data, automatic switching, more than one industry.
