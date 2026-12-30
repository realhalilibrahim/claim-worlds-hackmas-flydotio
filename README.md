<p align="center"><img src="brand/lockup.svg" alt="Claimworlds" width="380"></p>

**A new AI model ships. Claimworlds re-runs your settled claims in parallel worlds and tells you which ones should switch.**

![One claim box in the snow with five rings around it. In each ring the same cat walks past the same six claims, and the payouts differ.](brand/five-worlds.jpg)

*Illustration, not a measured result. [Watch the 26 second intro](brand/intro.mp4).*

> **Status:** being built during [Fly.io Hack-mas 2026](https://fly.io/hackmas/). There are no measured results yet. When there are, they will appear here with the run that produced them.

## The problem

Companies that process insurance claims with AI face the same question every time a model is released: switch or stay? Switching blindly can mean wrong payouts. Waiting can mean missing a real improvement. And the answer can differ by claim type, so one overall accuracy score hides it.

The sources behind this, and their limits, are in [docs/EVIDENCE.md](docs/EVIDENCE.md).

## What it does

1. Notices a new model.
2. Takes claims that are already settled, so the right payout is known.
3. Forks one prepared computer into five worlds. Each world handles every claim with a different strategy.
4. Compares every payout with the settled amount: overpaid, underpaid, model cost.
5. Gives one decision per claim type: switch, keep, or not enough evidence.

## Why it needs Sprites

- **Forks:** every world starts from the same checkpoint, so the strategy is the only difference.
- **Isolation:** claim files are sensitive. A world can reach the model through the Sprites gateway and nothing else.
- **Connectors:** no world ever holds a model key.
- **Sleep:** the agent costs almost nothing until a new model appears.

## Limits

- All claims in this repository are synthetic.
- The sample is small. Claimworlds shows how small, and says "not enough evidence" when it is.
- It recommends a model. It never pays or denies a claim.
