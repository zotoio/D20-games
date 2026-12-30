# Highland Fury

An **organic, high-quality weird** first-person 3D coastal pasture action game built in Three.js and Tone.js (`zotoio/D20` v1.2.0). Combining the best of *Beach Cows* and *Fury Fluff* into one full-polish game: brush long wool out of your shaggy horned Highland cows' eyes to grow their friendliness and cascading **Gen 1 → Gen 2 → Gen 3** family lineage perks, restore mower-scarred coastal meadow patches with golden seed pods, unleash Anger-fueled Highland Rage Charges with punchy tin-bolt impacts, lure a furious rival bull straight into robotic mowers, and lead your herd through the north gate to claim the **Seaside Fair Golden Bell** before high tide.

![Highland Fury — shaggy wool-felt Highland cow close-up](artifacts/qa/highland-cow-closeup.png)

## Intro Film (`public/media/intro.mp4`)

> The 16-second 1080p60 live-gameplay intro film lives at `public/media/intro.mp4`; `"introVideo": "../media/intro.mp4"` in `public/assets/manifest.json` unlocks the Title Screen **"Watch Intro Film"** modal button. The showcase landing hero uses the same film from `media/highland-fury-intro.mp4` (declared in `d20-game.json` `videos`). Strictly **NO Stable Audio 3 sounds** and no spoken voice.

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
>
> **"Get the look and low fps stop motion vibes, but at 60fps to accentuate things not usually possible with stop motion such as tera close high fps detail down to microseconds."**
>
> **"go nuts and make realistic. don't use voice, but do use moo." · "Needs comfy quality."**
>
> **"Ok make the full game, ensuring it is weird"**

Andrew's consolidation request (30 Dec 2026, verbatim):

> **"need to consolidate best bits of the 3 cow games into highland.. and delete the other two cow games."**

### Full 5-Stage Weird Coastal Campaign + Endless Weird Mode

- **5-Stage Campaign & Persistent Pedigree Hall of Fame:** Progress across **Stage 1: Croft Dawn**, **Stage 2: Coastal Pasture**, **Stage 3: Tidal Beach**, **Stage 4: Seaside Fair Championship** (Boss Fight), and **Endless Weird Mode** (escalating waves with rotating weird anomalies) — with `localStorage`-persisted stage unlocks and a top-8 Pedigree Hall of Fame.
- **4 Heritable Weird Lineage Mutations:** Brushing cows with special brushes or feeding weird coastal treats awakens visual, gameplay-altering mutations that cascade down **Gen 1 → Gen 2 → Gen 3**:
  - **Static-Charged Puffball (`STATIC`)** — crackles with 60 fps wool-static lightning arcs that auto-zap nearby mowers & gulls.
  - **Sea-Kelp Crown (`KELP`)** — bioluminescent glowing kelp wreath that slows hazards in sea-mist and magnets golden seed pods.
  - **Braided Bangs of Destiny (`BRAID`)** — ornate show-braided fringe worth **1.5× Fair Value** that dazzles Lord Archibald's monocle.
  - **Levitating Cloud-Fluff (`CLOUD`)** — floats gently above the turf with immunity to ground-hazard contact.
- **3 Swappable Tactile Brushes (`1` / `2` / `3`) & Weird Coastal Treats:** Swap live between **Oak Boar `[1]`** (reliable heavy brush), **Amber Static Comb `[2]`** (supercharges Static Puffball mutations), and **Driftwood Kelp-Whisk `[3]`** (wide multi-cow sweep + sea-mist shield); forage **Kelp Buns**, **Heather Berries**, and **Barnacle Truffles** (which sprout bonus Gen 3 mutant bloom calves up to 7 cows).
- **Synchronized Herd Moo Shockwave (`V` / `Q`):** Once 3+ cows are brushed, unleash a 3-part harmonic bovine choir (`playHerdMooChorus` — zero human voice) with a 0.18x slow-mo golden harmonic shockwave ring that flings contraptions & gulls skyward and dazzles the Judge-o-Matic.
- **Weird Mechanical Hazards, Weird Tide Events & Stage 4 Judge-o-Matic Boss:** Face **Rogue Brass Leaf-Blower Buggies** (swirling wind cones), bang-hunting **Over-Engineered Hedge-Shears**, rolling drift-buoys, V-formation **Kleptomaniac Gull Squadrons**, 4 rotating **Weird Tide Anomalies** (*Bioluminescent Kelp Tide*, *Static Wool Fog*, *Gull Eclipse*, *Turbo Brass Surge*), and **Lord Archibald's Judge-o-Matic Carriage** (smash all 6 brass springs while dodging flying red tape-measure ribbons to win the Golden Bell).

### Hybrid Stop-Motion Puppet Cadence + Photorealistic 60 fps Macro Craft (`org1.jpg`)

- **Stepped ~12–14 Hz Stop-Motion Puppet Cadence inside Locked 60 fps Simulation:** Character walk/trot cycles, Highland cow head bobs, ear flicks, tail swishes, rival farmer & Barnacle stances, seagull wing flaps, and robo-mower chassis wobbles quantize onto tactile stop-motion ticks (`12–14 Hz`, including `DioramaGlbInstance.updateStepped` for rigged GLBs) while physics, movement, hit detection, and controls stay locked at silky 60 Hz.
- **Locked 60 fps Hyper-Close Micro-Detail & 0.18x Slow-Mo Rage Charge Slams:** Smooth 60 fps spring-damped `Cow_Fringe_Brushable` & 13-lock curved wool-fringe parting with floating wool-fluff micro-fibers & sunlit warm sheen glints, 60 fps drifting coastal dust motes & sea-spray mist, 12-tap golden-angle circular macro tilt-shift DOF focus pulls, and brief (~0.42s, reduced-motion safe) `0.18x` bullet-time Rage Charge impact close-ups bursting with velocity-stretched sparks, tumbling weathered-tin gears/bolts, and expanding wool shockwave rings.
- **Photorealistic Macro Miniature Diorama Environment:** Sculpted continuous terrain (`terrainHeight` + `terrainZoneWeights`) with tangent-space soil/sand normal maps, golden-hour coastal sky dome & PMREM HDRI, raking `PCFSoftShadowMap` sunlight + warm wool rim backlight, soft radial ground contact AO under hooves/huts/mowers, capillary rolling whitecap GLSL ocean surf, mossy-stone & 4-pane lantern-lit shingled croft huts, **2,100 instanced 3D AO-rooted swaying coastal grass tufts, 240 velvety normal-mapped moss cushions, 320 5-petal wildflowers, and 440 water-worn beach pebbles**.
- **Normal-Mapped Needle-Felted Wool, Wet Catchlight Eyes & Scratched Weathered Tin:** High-roughness normal-mapped wool micro-fuzz (`roughness: 0.96`, `sheen: 0.94`, `normalMap`), warm chestnut-iris wet clearcoat cow eyes (`clearcoat: 1.0`, `clearcoatRoughness: 0.02`), keratin-ridged curved horns, oiled-oak boar-bristle first-person brush, and scratched/riveted weathered-tin robotic mowers with spatially-varying rust/zinc roughness maps and glowing red LED eyes.
- **Expressive Highland Cow Moos (Zero Human Spoken Voice) + 5-State Adaptive `@demos/audio` Soundtrack:**
  - **Highland Cow Moo System:** Optional recorded `moo_*.ogg` samples (`happy`, `grumpy`, `charge`, `calf`) backed by a lush procedural 3-formant WebAudio vocal-tract cow moo synthesizer (contented happy moos, grumpy nasal snort-moos, deep Rage Charge bellows, and high-pitched Gen 2/3 calf moos) — strictly **ZERO human spoken voice / TTS dialogue** and **ZERO Stable Audio 3 sounds**.
  - **5-State Adaptive Soundtrack:** `croft` (windswept coastal intro) → `grooming` (folk-weird brushing groove) → `raid` (weathered-tin clatter + `HarmonicEngine`) → `rage` (live 2-bar `LoopVoice` + `DropRig` ultra-bass drop) → `fanfare` (Seaside Fair Golden Bell victory).

## Optional Rigged Diorama GLB & `zoto` Asset Hooks (`public/assets/manifest.json`)

Highland Fury ships 100% self-contained and deterministic with photorealistic procedural macro craft meshes and `@demos/audio` foley/moos, while providing strict Zod-validated runtime hooks in `public/assets/manifest.json` (zero 404s when empty):

- `public/assets/models/*.glb` — Incoming rigged/animated ComfyUI (+ LoRA) → TRELLIS.2 → Blender 5.2.1 → SkinTokens diorama hero GLBs (`highland-cow.glb`, `farmer.glb`, `robo-mower.glb`, `seagull.glb`, `coastal-hut.glb`, `farmer-brush.glb`). Loaded via `GLTFLoader` + `SkeletonUtils.clone` with stepped 12–14 Hz `THREE.AnimationMixer` playback (`idle`, `walk`, `charge`, `brush`, `flap`), 60 fps spring-damped `Cow_Fringe_Brushable` bone/node binding, and automatic wool-felt sheen / wet eye clearcoat / weathered-tin enhancement.
- `public/assets/textures/*.webp` — Optional ComfyUI matte wool-felt, driftwood, and galvanized-tin PBR maps (`woolFeltAlbedo`, `woolFeltBump`, `driftwoodAlbedo`, `galvanizedTinAlbedo`).
- `public/assets/audio/moos/moo_*.ogg` — Optional recorded Highland cow moo samples (`happy`, `grumpy`, `charge`, `calf`), falling back seamlessly to the procedural multi-formant moo synthesizer.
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
| **Swap Tactile Brush** (`1: Oak Boar` · `2: Amber Static Comb` · `3: Driftwood Kelp-Whisk`) | `1` · `2` · `3` |
| **Brush Highland Cow** (parts eye fringe, awakens weird mutations, raises coat grade & G1→G3 pedigree) | `B` or `Right Click` |
| **Feed Weird Coastal Treat / Plant Golden Seed Pod** (auto-interacts up close, or press ahead) | `E` |
| **Dodge-Dash** (near-miss builds Anger) | `Space` |
| **Highland Rage Charge** (blasts mowers, brass contraptions & Judge-o-Matic springs; drops held seeds) | `F` or `Left Click` (at >= 35% Anger) |
| **Synchronized Herd Moo Shockwave** (3+ brushed cows — harmonic bovine choir blast!) / **Angry Bellow Taunt** | `V` / `Q` |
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

| 5-Stage Campaign Select | 4 Weird Cow Mutations & Lineage | Brass Leaf-Blower & Hedge-Shears | Herd Moo Shockwave (0.18x) | Judge-o-Matic Boss Fight | Open Coastal Horizons & Surf |
| --- | --- | --- | --- | --- | --- |
| ![5-stage campaign select](artifacts/qa/stage-select-title.png) | ![4 weird cow mutations](artifacts/qa/weird-mutated-cows.png) | ![Brass Leaf-Blower and Hedge-Shears](artifacts/qa/weird-hazards-action.png) | ![Synchronized Herd Moo Shockwave](artifacts/qa/moo-shockwave-slapstick.png) | ![Lord Archibald Judge-o-Matic boss](artifacts/qa/judge-boss-battle.png) | ![Coastal beach and rolling surf](artifacts/qa/coastal-beach-surf.png) |

## Gameplay Intro Video (1080p 60 fps — Live Three.js Capture)

<video src="public/media/intro.mp4" poster="public/media/intro-poster.png" controls muted playsinline width="960"></video>

- **Video:** [public/media/intro.mp4](public/media/intro.mp4) (`1920×1080`, locked `60 fps`, H.264 High + AAC `48 kHz`, 16.0 s, `faststart`). Captured live on `zoto`'s RTX 4090 in headless Chromium with no splash screen and no focus steal. Four shots of the consolidated game: Croft Dawn brushing with coastal shades → Coastal Pasture fluff-puff Anger → Tidal Beach crown glamour → Seaside Fair arch and Judge-o-Matic. Soundtrack: formant cow moos and the adaptive coastal-folk bed — zero spoken voice, zero Stable Audio 3.
- **Gameplay clip:** [media/highland-fury-gameplay.mp4](media/highland-fury-gameplay.mp4) (`1280×720`, 10.0 s) showing brushing, glamour, and Anger puff.
- **Showcase copy:** [media/highland-fury-intro.mp4](media/highland-fury-intro.mp4) with poster [media/highland-fury-poster.png](media/highland-fury-poster.png), wired as the `videos` hero entry in `d20-game.json`.
- **Poster:** [public/media/intro-poster.png](public/media/intro-poster.png)

## Local RTX 4090 Asset Pipeline & Model Versions

| Stage | Model / Tool | Exact Version / Revision |
| --- | --- | --- |
| Cloud Coding Agent (consolidation) | `grok-4.7` | Highland Fury cow-game merge, 2026-12-30 |
| Cloud Coding Agent (original Highland Fury) | `gemini-4-neon` | `reasoning_effort: high` |
| Concept Art Base Checkpoint | ComfyUI `Tongyi-MAI/Z-Image-Turbo` | `z_image_turbo_bf16.safetensors` + `qwen_3_4b.safetensors` + `ae.safetensors` |
| Chained Safetensors LoRA 1 | `wcde/Z-Image-Turbo-DeJPEG-Lora` | `dejpeg_detailed.safetensors` (`a963b554171a35895660af26fe9e931994fb9587`, strength `0.45`) |
| Chained Safetensors LoRA 2 | `artificialguybr/ClayAnimation-Redmond-ZIMAGE` | `[ZImage.Turbo]ClayAnimation_Redmond.safetensors` (`003081e35b180c24eb6f6cb525138c558de68a3f`, strength `0.50`) |
| 3D Mesh + Baked 2K PBR | `microsoft/TRELLIS.2-4B` | PyTorch `2.6.0+cu124` (CUDA RTX 4090), `briaai/RMBG-2.0`, `facebook/dinov3-vitl16-pretrain-lvd1689m` |
| 3D Cleanup & Fringe Pivot | Blender LTS | `5.2.1 LTS` (`--background`; `highland-cow.glb` `20,797` tris spotless + `Cow_Fringe_Brushable`) |
| Expressive Moos & Adaptive Audio | Pure Python/NumPy formant synthesis + `@demos/audio` / Tone.js | `moo_happy.ogg`, `moo_grumpy.ogg`, `moo_charge.ogg`, `moo_calf.ogg` + D Mixolydian coastal-folk bed (no Stable Audio 3, no human TTS voiceover) |
