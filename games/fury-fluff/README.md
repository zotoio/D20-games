# Fury Fluff

A comedic 3D Three.js Stage 2 grey-box prototype where you play a tiny, very fluffy, very angry meadow creature defending your Central Garden from robotic mowers and equally furious rival fluffies.

> **Intro video pending:** The creative `zoto`-rendered intro MP4 (with mixed adaptive audio) and detailed 3D character/meadow art are deferred until after Andrew's Stage 2/3 playtest. `zoto`'s GPU was not used during this build because an urgent video currently has priority on it.

![Fury Fluff Stage 2 grey-box gameplay](artifacts/media/greybox-gameplay.png)

## Initial Prompt & Delegated Brief

It was started from Andrew's request, verbatim:

> Chase D20 bot to build something worthwhile, fluffy and angry

Andrew delegated choosing the concept and starting immediately. This prototype accurately records that delegated brief—it does **not** claim Andrew pre-approved a detailed design plan—and stops deliberately after Open Game Studio (**`zotoio/D20` v1.2.0**) **Stage 2 (Playable Grey Box)** so he can playtest the core loop before Stage 3+ art or video work begins.

## Run It

Needs Node 22.18+ and pnpm 10. Run from the repository root:

```bash
pnpm install
pnpm --filter fury-fluff dev                                     # http://127.0.0.1:5208 (showcase at /, game at /play/)
pnpm --filter fury-fluff build && pnpm --filter fury-fluff start # production preview on http://127.0.0.1:5209
```

| Script | What it does |
| --- | --- |
| `pnpm --filter fury-fluff test` | Runs unit tests, downward-layer architecture checks, adaptive audio tests, Zod save tests, and 40-seed bot balance gates |
| `pnpm --filter fury-fluff bots` | Runs the 3-bot (`idle`, `careful`, `greedy`) balance suite across 40 deterministic seeds |
| `pnpm --filter fury-fluff qa` | Plays the built game in headless Chromium via Playwright, checks drawing/controls/planting/charging/lose/restart/GPU memory, and captures `artifacts/media/greybox-gameplay.png` |

## Controls

| Action | Keys / Mouse |
| --- | --- |
| Move calmly (gather & plant seeds) | `W A S D` or Arrow keys |
| Hop-dodge attacks (close dodge builds Anger) | `Space` |
| Unleash **Puff-Charge** (knocks mowers & breaks crates; scatters carried seeds) | `F`, `Enter`, or `Left Click` |
| **Angry Squeak** taunt (provokes nearby Rival Fluffies into telegraphed charges) | `Q` |
| **Deep Breath** calm focus (cools Anger quickly & widens seed pickup) | `Shift` |
| Mute adaptive soundtrack | `M` |
| Instant restart | `R` |
| Pause / Resume | `Esc` or `P` |

## How One Round Plays (~2–3 Minutes)

1. **Calm vs. Anger trade-off:** Walk calmly (or hold `Shift`) to carry up to 3 golden Seed Pods and plant them onto brown scarred patches to bloom the meadow (`0 → 16` patches) and heal the Central Garden. Close-dodging attacks (`Space`), taunting (`Q`), or seeing plants shredded builds **Anger**. Unleashing **Puff-Charge** (`F` / Click at ≥35% Anger) puffs you into a giant bowling ball that knocks mowers spinning and smashes Mulch Crates for bonus seeds—but **scatters any seeds you were carrying** onto the grass!
2. **Friendly-fire rival baiting:** Purple **Rival Furious Fluffies** are also furious. Approach them or press `Q` to provoke a bright red dashed charge line, then dodge aside so they rocket straight into a Robotic Mower or Mulch Crate for a comedic spin-out and bonus points.
3. **Final Wave & Win/Lose:** Restoring all 16 patches triggers the **Mega-Trim Assault** Final Wave (heavy Mega-Mulchers, Robo-Trimmers, and rivals). Clear the Final Wave while keeping the Central Garden alive to win; lose if the Central Garden reaches 0% or you lose all 5 hearts, with instant one-key restart (`R`).

## Adaptive Audio (`@demos/audio` + Tone.js)

- Owns a deterministic meadow `MusicSeed` (`120–130 BPM`, Mixolydian/Lydian/Dorian).
- **Intro & gameplay adaptive states:** Plays a warm low-pass filtered pastoral meadow pulse on the title screen, then opens smoothly into the full rhythmic band during play, scaling intensity with Anger and nearby mower threat.
- **Action sounds become part of the music:** Seed pickups, blooms, dodges, taunts, mower bonks, crate breaks, and rival crashes are scale-tuned and micro-quantized via `MusicalActionBus`, recorded into `ActionPhraseLooper` and echoed back by `LoopVoice`, paired with a chord-locked `HarmonicEngine` anger/mower bass part and a `DropRig` Ultra-Bass Drop when you unleash Puff-Charge.

## Shared Workspace Packages & D20 Workflow

- Reuses `@demos/core` (`SeededRng`, Munsell colour system, `table()`), `@demos/audio` (Tone.js adaptive band, phrase looper, harmonic engine, drop rig), `@demos/showcase-ui` (per-game showcase landing page), and `@demos/testkit` (layer & cycle verification) with zero newly added npm packages.
- Built with user-level plugins (`open-game-studio@1.2.0`, `zoto-spec-system@0.10.0`, `crux-compress@2.11.8`); zero plugin files vendored into `.cursor/`.
- Design brief: [`design/game-brief.md`](design/game-brief.md) · Progress log: [`artifacts/game-progress.md`](artifacts/game-progress.md) · Lightweight spec: [`specs/20261228-fury-fluff-greybox/spec.md`](specs/20261228-fury-fluff-greybox/spec.md)
