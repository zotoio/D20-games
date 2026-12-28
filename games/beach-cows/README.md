# Beach Cows (Stage 2 Playable Grey Box)

A playful single-player 3D browser game built in Three.js where you feed three hungry cows on a sunny beach while defensive cows chase food-stealing seagulls, the tide sweeps shoreline seaweed back out to sea, and competing farmers carrying stylized non-graphic shotguns contest the herd.

> **Status: Stage 2 Playable Grey Box (awaiting playtest).**
> Detailed art, Stage 5 lighting/reflections, VFX polish, and the `zoto`-rendered MP4 intro video will be added **after** Andrew's playtest.

![Beach Cows Stage 2 grey-box gameplay](artifacts/qa/gameplay.png)

## Initial Prompt

Built from Andrew's prompts (verbatim):

> "how about we just feed the cows?"
>
> "It's on the beach."
>
> "the cows are defensive and chase the seagulls as well."
>
> "the seaweed's good, but also just normal cow food can be given."
>
> "I should have competing farmers with shotguns on the beach."
>
> "Do the standard. Don't go like too deep on the detail until we've tried it." / "Just make it fun."

*(Note: The `zoto`-rendered intro MP4 and clickable poster will be added here in Stage 8 after the grey-box playtest.)*

## Run It

Requires Node.js >= 22.18 and pnpm 10. Run from the repository root (`D20-games`):

```bash
pnpm install
pnpm --filter beach-cows dev                                   # http://127.0.0.1:5206 (game at /play/)
pnpm --filter beach-cows build && pnpm --filter beach-cows start  # preview on http://127.0.0.1:5207
```

| Script | What it does |
| --- | --- |
| `dev` | Runs the Vite dev server on `127.0.0.1:5206` (showcase at `/`, playable game at `/play/`) |
| `test` | Runs architecture, safety, simulation, and `@demos/audio` unit tests |
| `bots` | Runs the D20 40-seed 3-bot balance gate (`idle`, `careful`, `greedy`) headlessly |
| `qa` | Plays the production build in headless Playwright Chromium and writes `artifacts/qa/gameplay.png` |
| `build` | Typechecks and builds both the showcase (`dist/index.html`) and game (`dist/play/index.html`) |

## Controls

| Action | Keys |
| --- | --- |
| Move farmer | `W A S D` or `Arrow Keys` |
| Dodge-dash (clear shotgun cones / sprint for seaweed) | `Space` |
| Toss food to nearby cow (or walk close to auto-feed) | `E` |
| Pause / resume | `P` or `Esc` |
| Mute / unmute adaptive soundtrack | `M` |
| Instant restart (new beach seed) | `R` |

## Core Loop (Stage 2 Grey Box)

- **Three Cows (`Buttercup`, `Clover`, `Barnaby`)**: Each cow has a floating hunger bar. If two cows get too hungry and wander off the beach, you lose.
- **Seaweed vs. Normal Cow Food**: Seaweed washes ashore on the wet tide zone for big points and nutrition, but an incoming high tide washes uncollected seaweed back out to sea. Hay and grass spawn safely higher up on the dry sand and dune edge.
- **Seagulls & Defensive Cows**: Seagulls swoop onto uncollected food with a ground target ring. Nearby cows spot them, show a gold alert badge, and charge to chase the seagulls off for bonus points.
- **Competing Farmers with Shotguns**: Rival Jed and Rival Mae forage food, feed cows for competing points, and telegraph stylized, non-graphic shotgun blasts with a clear ground warning cone (amber tracking -> flashing red lock-on) before firing a knockback burst. Lose all 3 hearts and the shift ends.
- **Adaptive Soundtrack (`@demos/audio` + Tone.js)**: Deterministic coastal `MusicSeed` whose rhythm, percussion, chords, and scale-tuned action SFX respond dynamically to gull swoops, cow hunger, tide surges, and shotgun warnings.

## Pending After Playtest

- **Stage 3**: Fun check (Andrew plays three rounds — wants a fourth?)
- **Stage 4**: Game feel pass based on playtest feedback
- **Stage 5**: Lighting and reflections on boxes
- **Stage 6**: Detailed world art, cows, farmers, seagulls, and beach props
- **Stage 7**: Full VFX and adaptive soundtrack mix polish
- **Stage 8**: Multi-round playtest and `zoto`-rendered MP4 intro video + poster embedded in this README
