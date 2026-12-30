<p align="center"><img src="brand/lockup.svg" alt="Claimworlds" width="380"></p>

**Your personal agent for AI news. It reads every model release, asks before it tests one on your settled claims, and tells you which claims should switch.**

![One claim box in the snow with five rings around it. In each ring the same cat walks past the same six claims, and the payouts differ.](brand/five-worlds.jpg)

*Illustration, not a measured result. [Watch the 26 second intro](brand/intro.mp4).*

**Live: [cw-live-catsq.sprites.app](https://cw-live-catsq.sprites.app)**

> **Status:** being built during [Fly.io Hack-mas 2026](https://fly.io/hackmas/). There are no measured results yet. When there are, they will appear here with the run that produced them.

## The problem

You own a company that processes insurance claims with AI. New models come out almost every day: OpenRouter alone listed 90 between 1 October and 24 December 2026. Following the news is a job in itself, and each release asks the same question: switch or stay? Switching blindly can mean wrong payouts. Waiting can mean missing a real improvement. And the answer can differ by claim type, so one overall score hides it.

The sources behind this, and their limits, are in [docs/EVIDENCE.md](docs/EVIDENCE.md).

## What it does

1. **Reads the news every morning.** Fixed rules leave out what does not matter, and say why.
2. **Asks at most one question.** "Claude Opus 5.6 is worth a test. It should cost about $2. Shall I start?" Nothing is spent without a yes.
3. **Opens five worlds.** One prepared computer is forked five times. Each world handles the same settled claims with a different strategy.
4. **Counts the money.** Every payout is compared with the settled amount: overpaid, underpaid, model cost.
5. **Fills in a report card.** For each claim type: is the new model a plus or a minus, how much money is that, and should you switch, keep, or wait for more evidence.
6. **Remembers.** It never asks about the same model twice, and it never changes anything by itself.

## Try it

Node 22.18 or later. No account, no key and no cost, because this uses a stand-in model.

```sh
npm install
npm run agent -- check --mock
npm run agent -- approve anthropic/claude-opus-5.6 --mock
npm run mock && npm run dev     # the page, on http://localhost:8080
```

## Why it needs Sprites

- **Forks:** every world starts from the same checkpoint, so the strategy is the only difference.
- **Isolation:** claim files are sensitive. A world can reach the model through the Sprites gateway and nothing else.
- **Connectors:** no world ever holds a model key.
- **Sleep:** the agent costs almost nothing until a new model appears.

## Limits

- All claims in this repository are synthetic.
- The sample is small. Claimworlds shows how small, and says "not enough evidence" when it is.
- It recommends a model. It never pays or denies a claim.
