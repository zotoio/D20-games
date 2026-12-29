# Beach Cows (Stage 2 Playable Grey Box)

A playful **first-person** single-player 3D browser game built in Three.js. Take your herd to the annual Seaside Fair for the Golden Bell: feed three hungry cows on a sunny beach, dodge rival farmers' telegraphed shotguns, protect food from seagulls and the tide, then lead the cows out the marked gate.

> **Status: Stage 2 Playable Grey Box (awaiting playtest).**
> Detailed art, Stage 5 lighting/reflections, VFX polish, and the `zoto`-rendered MP4 intro video will be added **after** Andrew's playtest.

![Beach Cows Stage 2 first-person grey box](artifacts/qa/gameplay.png)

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
>
> "So the mockup was pretty much like an overhead isometric view. Let's change it to be first person."

*(Note: The `zoto`-rendered intro MP4 and clickable poster will be added here in Stage 8 after the grey-box playtest.)*

## Backstory

You and the neighbouring farmers are taking your herds to the annual **Seaside Fair**, where the best-fed herd wins the **Golden Bell**. Your three cows — Buttercup, Clover, and Barnaby — are having breakfast at the farm above the coast when seagulls steal their hay. The cows chase the thieves down to the beach. Rival Jed and Rival Mae arrive with stylized shotguns. The contest is on.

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
| Look | Mouse (click to pointer-lock; hold-drag / edge-turn if lock is unavailable) |
| Move | `W A S D` or `Arrow Keys` |
| Dodge-dash | `Space` |
| Toss food to a cow ahead (or walk close to auto-feed) | `E` |
| Pause / resume | `P` or `Esc` |
| Mute / unmute adaptive soundtrack | `M` |
| Instant restart (new seed from the farmyard) | `R` |

## Playable Intro (~60–90s)

1. **Farm breakfast** — Pick up hay and feed a cow to learn movement and feeding.
2. **Seagull raid** — Gulls steal farm food; cows chase them through the open gate.
3. **Coastal path** — Follow the cows, learn dash, and grab seaweed on the rocks.
4. **Beach arrival** — Rival farmers announce the Golden Bell contest; the main round begins.

## Beach Contest

- Persistent **Seaside Fair Objectives** panel + fair sign at the top of the beach.
- Feed the cows **8 times total**, each of the three cows **at least twice**, and keep a **higher score than the rivals**.
- Protect food from seagulls and the tide; keep cows fed; dodge shotgun warning cones / floating SHOTGUN markers.
- When goals are met, the farm truck arrives and a banner marks the **north gate open**. Lead the cows there before high tide to leave and win.
- **Ending:** the herd wins the Golden Bell; a cow chases away a seagull trying to steal it.
- **Lose** if high tide arrives before you leave, hearts run out, or too many cows wander off — the end card explains why; press `R` to retry.

## Pending After Playtest

- **Stage 3**: Fun check (Andrew plays three rounds — wants a fourth?)
- **Stage 4**: Game feel pass based on playtest feedback
- **Stage 5**: Lighting and reflections on boxes
- **Stage 6**: Detailed world art, cows, farmers, seagulls, and beach props
- **Stage 7**: Full VFX and adaptive soundtrack mix polish
- **Stage 8**: Multi-round playtest and `zoto`-rendered MP4 intro video + poster embedded in this README
