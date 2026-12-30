<p align="center"><img src="brand/lockup.svg" alt="Claimworlds" width="380"></p>

**Which AI model should handle your insurance claims? Claimworlds is a personal agent for the owner of a claims company. It tests models on claims you already settled, in closed Fly.io Sprites, and tells you which model to use for which claims.**

**Try it: [cw-live-catsq.sprites.app](https://cw-live-catsq.sprites.app)**. It opens without an account, and nothing you click there costs money.

![One claim box in the snow with five rings around it. In each ring the same cat walks past the same six claims, and the payouts differ.](brand/five-worlds.jpg)

*Illustration, not a measured result.*

> **Status:** built during [Fly.io Hack-mas 2026](https://fly.io/hackmas/). There are no measured results yet. When there are, they will appear here with the run that produced them.

## The problem

You own a company that processes insurance claims with AI. New models come out almost every day: OpenRouter alone listed 90 between 1 October and 24 December 2026. Following the news is a job in itself, and each release asks the same question: switch or stay? Switching blindly can mean wrong payouts. Waiting can mean missing a real improvement. And the answer can differ by claim type, so one overall score hides it.

The sources behind this, and their limits, are in [docs/EVIDENCE.md](docs/EVIDENCE.md).

## What it does

1. **Takes your settled claims.** One folder per claim, plus what you really paid. They are kept in your own Box, and the agent keeps no copy.
2. **Reads the AI news every morning.** Fixed rules leave out what does not matter, and say why. It asks at most one question.
3. **Tests five ways to work, after your yes.** What you use today, the new model, a low-cost model, a mix, and the new model with clearer instructions. Each runs in its own closed Sprite.
4. **Counts the money.** Every payout is compared with the settled amount.
5. **Tells you which model to use** for each type of claim, with the money behind it. If the evidence is thin, it says to stay.
6. **Shows the proof.** Open any claim and see the documents, every payout and the settled amount. It never changes anything by itself.

## Connectors

| Connector | What for | Who may use it |
|---|---|---|
| **Box** | Keeps the settled claims, and receives the report after a test | Only the agent's Sprite |
| **OpenRouter** | Reaches every model that is tested, and lists new ones each morning | The agent and the five test Sprites |

No key is stored in the code or in a test Sprite. The Sprites gateway adds it on the way out.

## Try it

Node 22.18 or later. No account, no key and no cost, because this uses a stand-in model.

```sh
npm install
npm run agent -- serve --mock   # the owner's page, on http://localhost:8081
npm run mock && npm run dev      # the public page, on http://localhost:8080
```

## Why it needs Sprites

Claim files hold private details about real people. That shaped everything:

- **Closed:** a test Sprite can send a claim to the model being tested and to nothing else. Other addresses do not even resolve.
- **Separate:** test Sprites cannot reach Box, the settled amounts or each other.
- **Forked:** all five start from the same checkpoint, so the way of working is the only difference.
- **Gone afterwards:** every test Sprite is deleted when its results are in.
- **Asleep:** the agent's own Sprite sleeps until the morning round or a visit.

Spending has two limits in the code: $2.70 for one test and $3.00 for all tests together, checked against the model account before a test starts.

## Limits

- All claims in this repository are synthetic.
- The sample is small. Claimworlds shows how small, and says "not enough evidence" when it is.
- It recommends a model. It never pays or denies a claim.
