# @demos/campaign

Pure, immutable state transitions for multi-phase campaigns with multi-stage phases and a between-phase upgrade shop. Free of Three.js, storage and the DOM so rules, bots and UI stay decoupled.

## The parts

| Part | What it does |
| --- | --- |
| `Campaign<U>` | Plain data snapshot: `version`, `seed`, 0-based `phase`, 0-based `stage`, `points`, `bonus`, `levels: Record<U, number>`, and `shop` (true while waiting in the shop between phases) |
| `Purse`, `UpgradeDef` | Currency pair (`points`, `bonus`) and per-level price table (`prices: readonly Purse[]`) |
| `begin(seed, ids)` | Starts a fresh campaign at phase 0, stage 0 with all upgrades at level 0 |
| `earn(campaign, got)` | Adds earned `points` and `bonus` (clamped safely to `[0, MOST]`) without advancing the stage |
| `win(campaign, stages, got)` | Pays `got` and advances `stage`; after the final stage of a phase, increments `phase`, resets `stage` to `0`, and sets `shop: true` |
| `priceOf(def, level)` | Price of the next level, or `null` when maxed |
| `offer(campaign, defs, id)` | Returns `"buy"`, `"poor"`, or `"full"` |
| `buy(campaign, defs, id)` | Spends the next level's price and increments `levels[id]` when `shop` is open and affordable; otherwise returns the same state unchanged |
| `leaveShop(campaign)` | Closes `shop` so the next phase begins |

## Use it in a game

```ts
import { begin, buy, leaveShop, offer, win, type UpgradeDef } from "@demos/campaign";

const SHOP = {
  engine: { prices: [{ points: 500, bonus: 0 }, { points: 900, bonus: 0 }] },
  missile: { prices: [{ points: 600, bonus: 2 }] },
} as const satisfies Record<string, UpgradeDef>;

let run = begin(1968, ["engine", "missile"] as const);
run = win(run, 3, { points: 400, bonus: 1 }); // phase 0 -> stage 1
// ...after clearing stage 2: run.phase === 1, run.shop === true
if (offer(run, SHOP, "engine") === "buy") run = buy(run, SHOP, "engine");
run = leaveShop(run);
```

Persist `Campaign<U>` through your own strict Zod schema (see `games/prism-overdrive/src/app/storage.ts`).
