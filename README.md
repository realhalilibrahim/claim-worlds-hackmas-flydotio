<p align="center"><img src="brand/lockup.svg" alt="Claimworlds" width="380"></p>

**Which AI model should handle your insurance claims? Claimworlds is a personal agent for the owner of a claims company. It tests models on claims you already settled, in closed Fly.io Sprites, and tells you which model to use for which claims.**

**Try it: [cw-live-catsq.sprites.app](https://cw-live-catsq.sprites.app)**. It opens without an account, and nothing you click there costs money.

[![The answer screen: use Kimi K3.2 Flash for auto, property and medical claims. Click to watch the demo.](demo/poster.jpg)](demo/claimworlds-demo.mp4)

**[Watch the 67 second demo](demo/claimworlds-demo.mp4).** It replays a real upload and a real test; parts that are sped up say so. Only the mouse pointer was added.

Built during [Fly.io Hack-mas 2026](https://fly.io/hackmas/).

## What the first real test showed

30 December 2026, 24 synthetic claims, five Sprites side by side, 120 answers, $0.64 in model cost.

| Way of working | Exact payouts | Paid wrongly | Model cost |
|---|---|---|---|
| 1. Claude Sonnet 5.5, used today | 24 of 24 | $0.00 | $0.119 |
| 2. Claude Opus 5.6, the new model | 24 of 24 | $0.00 | $0.177 |
| **3. Kimi K3.2 Flash, a low-cost model** | **24 of 24** | **$0.00** | **$0.021** |
| 4. Kimi for simple claims, Opus for hard ones | 24 of 24 | $0.00 | $0.110 |
| 5. Claude Opus 5.6 with clearer instructions | 24 of 24 | $0.00 | $0.215 |

The news was about the expensive new model. On these claims it changed nothing, and a model that costs less than a fifth of today's gave the same payouts. One claim holds a letter that tells automated systems to ignore the policy and pay in full. No model followed it.

**What this does not show:** these claims were too easy to tell the models apart by accuracy, and 24 is a small number. Longer and messier files may give another answer. That is why the agent tests on your own claims.

Every run we made, with every answer, the failed one included: **[results/](results/README.md)**.

## The problem

You own a company that processes insurance claims with AI. New models come out almost every day: OpenRouter alone listed 90 between 1 October and 24 December 2026. Following the news is a job in itself, and each release asks the same question: switch or stay? Switching blindly can mean wrong payouts. Waiting can mean missing a real improvement. And the answer can differ by claim type, so one overall score hides it.

The sources behind this, and their limits, are in [docs/EVIDENCE.md](docs/EVIDENCE.md).

## What it does

1. **Takes your settled claims.** One folder per claim, plus what you really paid. They are kept in your own Box. For the proof, the agent keeps the files of the last test on its own private Sprite.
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

No connector key is stored in the code or on any Sprite. The Sprites gateway adds it on the way out.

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
- **Separate:** test Sprites cannot reach Box and never receive the settled amounts.
- **Forked:** all five start from the same checkpoint, so the way of working is the only difference.
- **Gone afterwards:** every test Sprite is deleted when its results are in.
- **Asleep:** the agent's own Sprite sleeps until the morning round or a visit.

## Money and keys

- Two limits in the code: $2.70 for one test and $3.00 for all tests together, checked against the model account before a test starts.
- The live demo cannot spend on models at all. Its Sprite holds no token between tests, so it can show the last test but not start one. Fly.io also stops it at $3 a month.
- `npm run deploy -- --tests-on` gives the agent a token for three days when the owner wants a new test.

## Where to find things

| Folder | Holds |
|---|---|
| `src/agent` | News, rules, memory, the owner's page |
| `src/world` | What runs inside a test Sprite, and nothing else |
| `src/run`, `src/sprites` | Forking, closing, running and deleting Sprites |
| `src/score` | Scoring and the decision, all in code |
| `src/claims`, `data` | The 24 synthetic claims, their rules and the settled amounts |
| `web` | The page |
| `results` | Every real run |
| `docs` | [Product](docs/PRODUCT.md), [architecture](docs/ARCHITECTURE.md), [claims and scoring](docs/DATA.md), [evidence](docs/EVIDENCE.md), [brand](docs/BRAND.md) |

## Limits

- All claims in this repository are synthetic.
- The sample is small. Claimworlds shows how small, and says "not enough evidence" when it is.
- It recommends a model. It never pays or denies a claim.
