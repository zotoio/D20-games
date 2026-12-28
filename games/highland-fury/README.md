# Highland Fury

An **organic, high-quality weird** first-person 3D coastal pasture action game built in Three.js and Tone.js (`zotoio/D20` v1.2.0). Combining the best of *Beach Cows* and *Fury Fluff* into one full-polish game: brush long wool out of your shaggy horned Highland cows' eyes to grow their friendliness and cascading **Gen 1 → Gen 2 → Gen 3** family lineage perks, restore mower-scarred coastal meadow patches with golden seed pods, unleash Anger-fueled Highland Rage Charges with punchy tin-bolt impacts, lure a furious rival bull straight into robotic mowers, and lead your herd through the north gate to claim the **Seaside Fair Golden Bell** before high tide.

![Highland Fury — shaggy wool-felt Highland cow close-up](artifacts/qa/highland-cow-closeup.png)

## Intro Film (`public/media/intro.mp4`)

> **Placeholder for `zoto`-rendered Intro MP4:** Drop the stop-motion intro film at `public/media/intro.mp4` and add `"introVideo": "../media/intro.mp4"` to `public/assets/manifest.json` — the Title Screen automatically unlocks a **"Watch Intro Film"** modal button with zero code changes. Strictly **NO Stable Audio 3 sounds** (`@demos/audio` + Tone.js owns all music & foley).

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
>
> **"Community testing has rave reviews. Build to max!"**
>
> **"Demo and gameplay must be this level."**

### Handcrafted Miniature Coastal Diorama Art Direction (`org1.jpg`)

- **Contoured Pasture-to-Beach Diorama Environment:** Sculpted continuous terrain (`terrainHeight` + `terrainZoneWeights`) sloping organically from the mossy highland croft down through rolling meadow mounds and golden sandy dunes into shallow turquoise coastal surf — framed by misty sculpted sea-cliff headlands, gabled shingle-roofed coastal croft huts, crooked weathered driftwood post-and-rail fences, and **1,350+ instanced 3D swaying sea-grass tufts, lumpy fuzzy moss cushions, tiny buttercups/daisies, and scattered beach pebbles**.
- **Animated Rolling Whitecap Ocean Surf & Coastal Sky:** Custom GLSL coastal water shader with multi-wave swell displacement, shallow-turquoise-to-slate coastal water shading, and curling whitecap surf crests driven by the tide timer — lit by warm golden coastal sunlight (`PCFSoftShadowMap`), a painted coastal sky dome with PMREM environment reflections, warm wool rim backlight, and a motion-safe miniature tilt-shift macro-lens pass.
- **Tactile Wool-Felt `MeshPhysicalMaterial` & Glossy Catchlight Eyes:** High-roughness needle-felted wool sheen (`roughness: 0.92`, `metalness: 0.0`, `sheen: 0.85`, `sheenRoughness: 0.88`) across all 5 Highland coats (`Mairi`, `Torquil`, `Bramble`, `Peatling`, Gen 3 `Heather`), velvety pink-tan sculpted snouts, banded curved horns, dark cloven hooves, **glossy expressive eyes with crisp clearcoat catchlights ONLY on the cows' eyes** (`roughness: 0.08`, `clearcoat: 1.0`) peeking under a 13-lock brushable eye fringe, and riveted weathered-tin robotic mowers (`metalness: 0.65`, `roughness: 0.62`, emissive red LED eyes).
- **Tactile Combat & Stop-Motion Game Feel:** Crisp hit-stop & subtle damped micro-shake (automatically suppressed when `Motion: Calm` / `prefers-reduced-motion` is on; zero bright flashes), flying tin hex-bolts & sparks on mower impacts, sand/moss hoof dust trails during Rage Charge & Barnacle charges, fluttering white seagull feather bursts when shooed, wood splinters on mulch crate smash, and clear shotgun telegraphing from knit-sweater rivals `Jed` & `Mae`.
- **5-State Adaptive `@demos/audio` + Tone.js Soundtrack:**
  1. `croft` — windswept pink-noise sea-mist bed & sparse Mixolydian coastal plucks
  2. `grooming` — warm offbeat folk-weird grooming groove triggered when brushing/feeding
  3. `raid` — urgent weathered-tin clatter percussion & chord-locked `HarmonicEngine` mower tension
  4. `rage` — live 2-bar `LoopVoice` + `DropRig` ultra-bass drop on Highland Rage Charge
  5. `fanfare` — triumphant Seaside Fair Golden Bell victory fanfare

## Optional Rigged Diorama GLB & `zoto` Asset Hooks (`public/assets/manifest.json`)

Highland Fury ships 100% self-contained and deterministic with tactile procedural wool-felt meshes and `@demos/audio` foley, while providing strict Zod-validated runtime hooks in `public/assets/manifest.json` (zero 404s when empty):

- `public/assets/models/*.glb` — Incoming rigged/animated ComfyUI (+ LoRA) → TRELLIS.2 → Blender 5.2.1 → SkinTokens diorama hero GLBs (`highland-cow.glb`, `farmer.glb`, `robo-mower.glb`, `seagull.glb`, `coastal-hut.glb`, `farmer-brush.glb`). Loaded via `GLTFLoader` + `SkeletonUtils.clone` with `THREE.AnimationMixer` playback (`idle`, `walk`, `charge`, `brush`, `flap`), automatic `Cow_Fringe_Brushable` bone/node binding for brushing, and automatic PBR preservation + wool-felt sheen / glossy eye clearcoat / weathered-tin enhancement.
- `public/assets/textures/*.webp` — Optional ComfyUI matte wool-felt, driftwood, and galvanized-tin PBR maps (`woolFeltAlbedo`, `woolFeltBump`, `driftwoodAlbedo`, `galvanizedTinAlbedo`).
- `public/assets/audio/voices/*.ogg` — Optional deadpan Qwen3-TTS humour quips (`introWelcome`, `brushQuip`, `mowerBonk`, `barnacleLure`, `finalWave`, `gateOpen`, `winFanfare`).
- `public/media/intro.mp4` — Optional `zoto`-rendered stop-motion intro film.

## Gen 1 → Gen 2 → Gen 3 Highland Lineage & Perks Guide

Press **`L`** at any time to expand the **Highland Lineage & Pedigree** tree:

| Generation | Cow | Coat | Quirk Trait | Real Gameplay Perk |
| --- | --- | --- | --- | --- |
| **Gen 1 Founder** | **Mairi** | Ginger | *Salt-Whisperer* | `+25%` tide-kelp value · `+0.4m` Calm aura when brushed (`>=45%`) |
| **Gen 1 Founder** | **Torquil** | Cinnamon | *Fog-Browed* | `+2.4m` defensive seagull-chasing stride · `+0.2m` Calm aura |
| **Gen 2 Calf** (`Mairi × Torquil`) | **Bramble** | Burnt-Sienna | *Moss-Horned* | `+1.2m` gull defense · inherits G1 grooming & friendliness into pedigree multiplier |
| **Gen 2 Calf** (`Mairi × Torquil`) | **Peatling** | Honey-Blonde | *Tide-Staring* | `+8%` Seaside Fair multiplier · inherits G1 grooming & friendliness |
| **Gen 3 Grand-Calf** (`Bramble × Peatling`) | **Heather** | Honey-Ginger | *Wool-Titan* | `+18%` Seaside Fair multiplier · `+0.85m` Calm aura · cascades G1→G2→G3 pedigree |

Every cow's brushed coat is graded live on her diegetic overhead tag and judged at the **Seaside Fair Golden Bell Award Ceremony**: `Tangled` (`<35%`) → `Combed` (`35–64%`) → `Show-Fluffed` (`65–89%`) → `Golden Fleece` (`>=90%`).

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
| `pnpm --filter highland-fury test` | Runs architecture/safety tests, Gen 1→3 lineage/brushing/rage unit tests, 5-state adaptive audio & Zod manifest tests, and 40-seed bot balance verification |
| `pnpm --filter highland-fury bots` | Runs the D20 40-seed 3-bot balance gate (`idle`, `careful`, `greedy`) |
| `pnpm --filter highland-fury qa` | Runs Playwright headless Chromium QA on the production build and captures screenshots under `artifacts/qa/` |
| `pnpm --filter highland-fury build` | Typechecks (`tsc --noEmit`) and builds showcase (`dist/index.html`) + game (`dist/play/index.html`) |

## Controls

| Action | Keys / Mouse |
| --- | --- |
| Look (First-Person) | Mouse (click canvas to pointer-lock; click-drag / edge-turn fallback) |
| Move | `W A S D` or `Arrow Keys` |
| **Brush Highland Cow** (parts eye fringe, spawns wool tufts, raises coat grade & G1→G3 pedigree) | `B` or `Right Click` |
| **Feed Cow / Plant Golden Seed Pod** (auto-interacts up close, or press ahead) | `E` |
| **Dodge-Dash** (near-miss builds Anger) | `Space` |
| **Highland Rage Charge** (blasts mowers with tin bolts, breaks crates, scatters gulls; drops held seeds) | `F` or `Left Click` (at >= 35% Anger) |
| **Angry Bellow Taunt** (lures Rival Bull Barnacle along a red charge lane into mowers) | `Q` |
| **Deep Breath Calm Focus** (cools Anger faster & widens pickup aura via brushed cow perks) | `Shift` (hold) |
| **Toggle Gen 1→2→3 Lineage & Pedigree Tree** | `L` |
| Pause / Resume | `P` or `Esc` |
| Mute / Unmute adaptive soundtrack | `M` |
| Instant Restart (fresh seed from farmyard) | `R` |

## Win & Lose Conditions

- **Win (Seaside Fair Golden Bell Award Ceremony):**
  1. Restore all **8 scarred coastal meadow patches** (100% meadow restoration).
  2. Feed and brush your Highland lineage to **beat Rival Jed & Mae's Seaside Fair value** (reaching the Fair target with >= 2 brushed cows).
  3. Clear the **Final Mower Wave** (`Mega-Mulcher` + `Robo-Trimmers`).
  4. Escort at least **2 Highland cows through the glowing North Gate** to the Fair Truck before high tide to unlock the **Golden Bell Award Ceremony** judging ledger.
- **Lose (explained on the End Card with instant `R` retry):**
  - The **Central Pasture** drops to **0%**.
  - Your **Highland herd** drops below 2 cows.
  - Your **Health (5 hearts)** reaches 0 from mowers, Barnacle charges, or rival shotgun knockbacks.
  - **High Tide** arrives before you escort the herd out the North Gate.

## Screenshots

| Close-up Highland Cow | Brushing & G1→G2→G3 Lineage | Mower & Meadow Action | Sandy Beach & Rolling Surf | Golden Bell Award Ceremony |
| --- | --- | --- | --- | --- |
| ![Highland cow close-up](artifacts/qa/highland-cow-closeup.png) | ![Brushing and lineage UI](artifacts/qa/brushing-lineage-ui.png) | ![Mower and meadow action](artifacts/qa/mower-meadow-action.png) | ![Coastal beach and rolling surf](artifacts/qa/coastal-beach-surf.png) | ![Seaside Fair Golden Bell Award Ceremony](artifacts/qa/golden-bell-ceremony.png) |
