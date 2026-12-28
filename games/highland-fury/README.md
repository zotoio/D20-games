# Highland Fury

An **organic, high-quality weird** first-person 3D coastal pasture action game built in Three.js and Tone.js (`zotoio/D20` v1.2.0). Combining the best of *Beach Cows* and *Fury Fluff* into one cohesive game: brush long hair out of your shaggy horned Highland cows' eyes to grow their friendliness and cross-generation family lineage value, restore mower-scarred coastal meadow patches with golden seed pods, unleash Anger-fueled Highland Rage Charges, lure a furious rival bull straight into robotic mowers, and lead your herd through the north gate to claim the **Seaside Fair Golden Bell** before high tide.

> **Intro video note:** The creative intro MP4 (rendered on `zoto`) will be produced and embedded here after playtesting. `zoto`'s GPU was not touched during this build.

![Highland Fury — shaggy horned Highland cow close-up](artifacts/qa/highland-cow-closeup.png)

## Prompts & Creative Direction

Built from Andrew's unified direction (28 Dec 2026, verbatim):

> "Merge them. 1 game" / "Beast of each"
>
> "Another key mechanic is brushing cows to make them more friendly and therefore much more valuable. And for their lineage"
>
> "Also, all cows must have highland style shape including horns and hair over eyes ready for brushing."
>
> "Make it animatable and not glossy vapour ware"
>
> **"Organic, hq wierd"**

### Design Notes ("Organic, hq wierd" · Approved Wool-Felt / Stop-Motion Direction)

Matching Andrew's approved wool-felt / stop-motion reference aesthetic (`org1.jpg`):

- **Tactile wool-felt & handcrafted matte materials (ZERO glossy plastic):** Procedural canvas fuzz, bump, and weave textures (`roughness 0.80–0.96`) for needle-felted Highland wool, knit oatmeal sweaters, tweed flat caps, weathered driftwood post-and-rail fences, shingle-roofed coastal shacks, riveted galvanized-tin robotic mowers with rust-orange wheels, mossy coastal turf with tiny wildflowers, torn peat scars, and warm golden sand under soft overcast sea-mist daylight and gentle rim lighting.
- **Animatable shaggy Highland cow silhouettes:** Chunky wool-felt proportions across ginger (`Mairi`), roasted cinnamon (`Torquil`), burnt-sienna (`Bramble`), and honey-blonde (`Peatling`) lineage coats — each with curved ivory horns darkening to charcoal tips, soft blush-beige muzzles, stubby dark-charcoal hooves, **wide expressive white eyes with dark pupils peeking out under thick shaggy fringe**, subtle stop-motion-friendly bounce, ear/fringe sway, dramatic brush snorts, and multi-lock hair over the eyes that **physically parts outward** as you brush with the wooden bristle brush.
- **Eccentric handcrafted rivals & scrappy tin mowers:** Knit-sweater/tweed farmers (`Rival Jed` & `Rival Mae`) with flat caps and stylized non-graphic knockback shotguns, grumpy horned rival bull (`Barnacle`), scrappy weathered-tin robotic mowers with glowing red LED eyes, rust-orange wheels, and spindly push handles, plus white seagulls snatching tufts of grass/hay.
- **Organic adaptive audio (`@demos/audio` + Tone.js):** Windswept coastal mist noise, warm Mixolydian/Dorian acoustic-style plucks and pastoral drone during calm brushing/feeding, rhythmic wooden brush-swish and snort foley, and an offbeat punchy groove with chord-locked mower bass (`HarmonicEngine`), live 2-bar `LoopVoice`, and `DropRig` sub-bass drop when Highland Rage spikes.

## Run It

Requires Node.js >= 22.18 and pnpm 10. Run from the repository root (`D20-games`):

```bash
pnpm install
pnpm --filter highland-fury dev                                     # http://127.0.0.1:5210 (showcase at /, game at /play/)
pnpm --filter highland-fury build && pnpm --filter highland-fury start # production preview on http://127.0.0.1:5211
```

| Script | What it does |
| --- | --- |
| `pnpm --filter highland-fury dev` | Starts Vite dev server on `127.0.0.1:5210` |
| `pnpm --filter highland-fury test` | Runs architecture/safety tests, simulation & lineage/brushing/rage unit tests, adaptive audio tests, and 40-seed bot balance verification |
| `pnpm --filter highland-fury bots` | Runs the D20 40-seed 3-bot balance gate (`idle`, `careful`, `greedy`) |
| `pnpm --filter highland-fury qa` | Runs Playwright headless Chromium QA on the production build and captures screenshots under `artifacts/qa/` |
| `pnpm --filter highland-fury build` | Typechecks (`tsc --noEmit`) and builds showcase (`dist/index.html`) + game (`dist/play/index.html`) |

## Controls

| Action | Keys / Mouse |
| --- | --- |
| Look (First-Person) | Mouse (click canvas to pointer-lock; click-drag / edge-turn fallback) |
| Move | `W A S D` or `Arrow Keys` |
| **Brush Highland Cow** (parts eye fringe, raises friendliness & lineage value) | `B` or `Right Click` |
| **Feed Cow / Plant Golden Seed Pod** (auto-interacts up close, or press ahead) | `E` |
| **Dodge-Dash** (near-miss builds Anger) | `Space` |
| **Highland Rage Charge** (blasts mowers, smashes crates, scatters gulls; drops held seeds) | `F` or `Left Click` (at >= 35% Anger) |
| **Angry Bellow Taunt** (lures Rival Bull Barnacle along a red charge lane into mowers) | `Q` |
| **Deep Breath Calm Focus** (cools Anger quickly & widens seed/feed pickup) | `Shift` (hold) |
| **Toggle Lineage & Pedigree Panel** | `L` |
| Pause / Resume | `P` or `Esc` |
| Mute / Unmute adaptive soundtrack | `M` |
| Instant Restart (fresh seed from farmyard) | `R` |

## Playable Intro & Main Round

1. **Farmyard Grooming (`farm_groom`):** Wake at dawn before the Seaside Fair. Feed hay (`E`) and brush (`B` / Right Click) a shaggy Highland cow to part her eye fringe and see her Fair Value jump.
2. **Seagull & Trimmer Raid (`farm_raid`):** Gulls swoop for the breakfast hay and a rogue robotic trimmer buzzes the gate; your herd charges out toward the coast.
3. **Coastal Path (`coastal_path`):** Follow the herd down the mossy stone path (`Space` to dash), gathering salt-rich kelp and a golden seed pod.
4. **Beach Pasture Contest (`beach_contest` → `final_wave` → `gate_open`):**
   - **Brush & Grow Lineage:** Grooming and feeding Gen 1 parents (`Mairi` & `Torquil`) directly lifts the inherited base friendliness and Fair Value multiplier of their Gen 2 calves (`Bramble` & `Peatling`).
   - **Restore the Coastal Meadow:** Robotic mowers shred turf into scarred peat patches and attack the Central Pasture. Gather golden seed pods while calm (`Shift`) and plant them across all **8 scarred patches**.
   - **Unleash Rage or Lure Rivals:** Build Anger from close dodges, taunts, or witnessed destruction. Trigger **Highland Rage Charge** (`F` / Left Click) to send mowers spinning and smash mulch crates — or bellow (`Q`) to lure **Rival Bull Barnacle** along his red dashed charge lane straight into a robotic mower!

## Win & Lose Conditions

- **Win (Claim the Golden Bell):**
  1. Restore all **8 scarred coastal meadow patches** (100% meadow restoration).
  2. Feed and brush your Highland herd & lineage to **beat the Rival Farmers' Seaside Fair value** (reaching at least the Fair target with >= 2 brushed cows).
  3. Clear the **Final Mower Wave** (`Mega-Mulcher` + `Robo-Trimmers`).
  4. Escort at least **2 Highland cows through the glowing North Gate** to the Fair Truck before high tide.
- **Lose (explained on the End Card with instant `R` retry):**
  - The **Central Pasture** drops to **0%**.
  - Your **Highland herd** drops below 2 cows (too many starve/wander off).
  - Your **Health (5 hearts)** reaches 0 from mowers, Barnacle charges, or rival shotgun knockbacks.
  - **High Tide** arrives before you escort the herd out the North Gate.

## Screenshots

| Close-up Highland Cow | Brushing & Lineage UI | Mower & Meadow Action |
| --- | --- | --- |
| ![Highland cow close-up](artifacts/qa/highland-cow-closeup.png) | ![Brushing and lineage UI](artifacts/qa/brushing-lineage-ui.png) | ![Mower and meadow action](artifacts/qa/mower-meadow-action.png) |
