# Beach Cows (Pitch Photo-Gloss + Brushing & Lineage Build)

A playful **first-person** 3D coastal arcade game built in Three.js and Tone.js. Take your herd from the sunlit red-barn farmyard down to the annual **Seaside Fair** for the **Golden Bell**: feed your cows tide-washed seaweed, hay, and grass; **brush their coats** until they visibly gleam with photo-gloss sky reflections; build a **multi-generation cow family tree**; dodge rival farmers' telegraphed shotguns; and lead your herd through the north gate before high tide.

[![Beach Cows — Pitch Trailer (0:36, Real-Engine Capture + 120 BPM Sequenced Score)](artifacts/media/trailer-poster.jpg)](videos/pitch-trailer.mp4)

> **Watch the 36-second Pitch Trailer:** [`videos/pitch-trailer.mp4`](videos/pitch-trailer.mp4) · Read the full stakeholder pitch brief in [design/pitch.md](design/pitch.md).

## Prompts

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
>
> "Make it pitch photo gloss and build. Another key mechanic is brushing cows to make them more friendly and therefore much more valuable. And for their lineage"
>
> "Also, all cows must have highland style shape including horns and hair over eyes ready for brushing."

## What's New in This Build

- **Highland Cows (Adults & Calves):** Every cow and calf has an unmistakable Scottish Highland silhouette—shaggy layered coat locks, wide curved sweeping Highland horns on adults (smaller curved horn buds on calves, with subtle lineage variation), and long fringe/hair hanging over the eyes ready for brushing.
- **Highland Glamour Tiers & Groom Groove Combos:** Parting a shaggy Highland cow's bangs to `60%+` gloss pops on **retro teal-and-gold coastal aviator sunglasses**, and reaching `88%+` peak photo-gloss unlocks a **floating spinning Show-Ring Crown & golden runway aura** with kinetic **Groom Groove** combo stamps and escalating musical pitch lift.
- **Left-Field Coastal Fairground Flair:** Tartan pedigree bandanas on Gen 2+ Highland heirs (with names like *Sir Moomalot*, *Duchess Kelp*, and *Captain Fringe*), bandit eye-masks on food-stealing seagulls, festive bunting & a spinning mirror sun-catcher under the **Seaside Fair** timber arch, retro striped beach umbrella & glossy surfboard on the dunes, and a witty Seaside Fair Judge's Verdict on victory.
- **Cow Brushing (`F` / Left-Click):** Sweep your oval honey-oak grooming brush across nearby cows to visibly part and comb their eye fringe, sleeken their shaggy Highland coat, polish their PBR **Coat Gloss** (`MeshPhysicalMaterial` `clearcoat` + sky reflections + multicolor glamour confetti), boost **Friendship (`0–100%`)**, and multiply **Fair Gold Value (`$`)**.
- **Multi-Generation Family Lineage (`L`):** Two friendly, well-fed cows welcome a **Gen N+1 calf** (up to 5 active cows) that inherits blended coat/patch markings, a pedigree trait (*Silky Coat*, *Warm Heart*, *Bold Chaser*, *Seaweed Gourmet*, or *Golden Pedigree*), starting friendship, gloss, and higher Fair Value. Bloodlines persist across rounds through strict Zod storage and can be inspected (or reset) in the **Family Tree (`L`)** overlay.
- **Pitch-Ready Photo-Gloss PBR Visuals:** `ACESFilmicToneMapping`, soft shadows, procedural golden-hour sky dome with baked `PMREM` reflections, reflective animated cerulean ocean water, glossy wet shoreline sand, seamless sculpted cows and calves, clapboard red barn, post-and-rail fences, Seaside Fair carved timber archway, glossy blue-and-cream cattle truck, sculpted seagulls, detailed rival farmers with calm non-strobing shotgun cones, and a polished glassmorphic HUD.

| Farmyard Intro | Herd Family Tree (`L`) |
| --- | --- |
| ![Farmyard Intro](artifacts/media/pitch-farm-intro.png) | ![Herd Family Tree](artifacts/media/pitch-lineage-tree.png) |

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
| `test` | Runs architecture, safety, brushing/lineage simulation, and `@demos/audio` unit tests |
| `bots` | Runs the D20 40-seed 3-bot balance gate (`idle`, `careful`, `greedy`) headlessly |
| `qa` | Plays the production build in headless Playwright Chromium, verifies zero GPU leaks, and captures pitch screenshots |
| `film` | Captures the 36-second 720p30 real-engine pitch trailer (`videos/pitch-trailer.mp4`) cut to the 120 BPM sequenced score |
| `build` | Typechecks and builds both the showcase (`dist/index.html`) and game (`dist/play/index.html`) |

## Controls

| Action | Keys |
| --- | --- |
| Look | Mouse (click to pointer-lock; hold-drag / edge-turn fallback) |
| Move | `W A S D` or `Arrow Keys` |
| **Brush cow (boost Friendship, Coat Gloss & Value)** | **`F` or Left-Click** |
| Toss food to a cow ahead (or walk close to auto-feed) | `E` |
| Dodge-dash clear of rival shotgun cones | `Space` |
| **Open / close Herd Family Tree** | **`L`** |
| Pause / resume | `P` or `Esc` |
| Mute / unmute adaptive soundtrack | `M` |
| Instant restart (carries bloodline into a new seed) | `R` |

## Playable Flow

1. **Farmyard Intro** — Feed and brush Buttercup, Clover, and Barnaby beside the red barn; gulls raid the hay and the herd dashes down the coastal trail.
2. **Seaside Fair Beach Contest** — Collect seaweed from the receding tide, hay, and grass; brush cows for gleaming coats and higher value; welcome Gen 2+ calves; dodge Rival Jed and Rival Mae's telegraphed shotgun cones.
3. **Golden Bell Finale** — Meet the feed quota and outscore the rivals to summon the painted farm truck and open the lantern-lit north gate, then lead your herd out before high tide.
