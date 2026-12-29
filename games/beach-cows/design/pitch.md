# Beach Cows — Pitch Brief

**Genre:** 3D First-Person Coastal Arcade · Herd Grooming & Pedigree Sim  
**Platform:** Instant-play desktop browser (WebGL2 · Three.js · Tone.js · zero installs)  
**Build Status:** Playable Pitch Photo-Gloss Build (deterministic 60 Hz simulation, 40-seed verified balance, browser QA passing)

[![Beach Cows — Official Pitch Trailer (0:36, Real-Engine Capture + 120 BPM Sequenced Score)](../artifacts/media/trailer-poster.jpg)](../videos/pitch-trailer.mp4)

> **Pitch Trailer (`0:36`, 720p30 H.264/AAC):** [`videos/pitch-trailer.mp4`](../videos/pitch-trailer.mp4) — captured frame-by-frame from the live production build and cut on bar boundaries to a 120 BPM sequenced coastal soundtrack (`scripts/pitch-music.mjs`, `scripts/pitch-video.mjs`).

---

## 1. The Hook

**Feed them, brush them until their coats gleam in the golden-hour sun, build a prize-winning bloodline, and outsmart shotgun-toting rival farmers before high tide.**

You and the neighboring farmers bring your herds to the annual **Seaside Fair** for the **Golden Bell**. After seagulls raid breakfast hay at your red-barn farmyard, your three founder cows—**Buttercup**, **Clover**, and **Barnaby**—bolt down the coastal trail to the beach. Now it is a first-person coastal scramble: forage tide-washed seaweed, hay, and grass; brush your cows so they grow friendlier, visibly glossier, and far more valuable; welcome multi-generation calves that inherit traits and pedigree multipliers; and dodge Rival Jed and Rival Mae's telegraphed shotgun cones until the farm truck opens the north exit gate.

---

## 2. Core Gameplay Loop

1. **Forage & Feed (`WASD` + `E`):** Collect high-value seaweed from the receding tide line (before the next wave washes it out or seagulls swoop in) alongside steady pasture hay and dune grass.
2. **Brush for Friendship, Gloss & Fair Value (`F` / Left-Click):** Sweep a lacquered wooden grooming brush across any cow in reach. Each stroke boosts **Friendship (`0–100%`)**, visibly polishes **Coat Gloss (`0–100%`)**, multiplies the cow's **Fair Gold Value (`$`)**, and boosts feed score bonuses.
3. **Multi-Generation Family Lineage (`L`):** Two friendly, well-fed cows welcome a **Gen N+1 calf** (up to 5 active cows on the beach) that inherits blended coat/patch markings, a pedigree trait (*Silky Coat*, *Warm Heart*, *Bold Chaser*, *Seaweed Gourmet*, or *Golden Pedigree*), starting friendship, coat sheen, and generational value multipliers—persisted across rounds via strict Zod storage.
4. **Defensive Herd & Rival Pressure (`Space`):** Cows actively chase swooping seagulls off your food. Rival Jed and Rival Mae forage for points and telegraph clear, calm amber-to-crimson ground shotgun cones before firing—giving fair, readable dodges.
5. **Beat the Tide for the Golden Bell:** Hit the feed quota and outscore the rivals to call in the painted cattle truck and open the lantern-lit north gate, then escort your gleaming herd off the sand before high tide.

---

## 3. Photo-Gloss Visual Direction

| Pillar | Implementation in This Build |
| --- | --- |
| **Highland Cows & Dynamic Clearcoat** | Every cow and calf has an unmistakable Scottish Highland silhouette—layered shaggy coat locks, wide sweeping curved Highland horns (smaller horn buds on calves, with lineage variation), and long hair hanging over the eyes. Brushing visibly combs & parts the eye fringe, sleekens the shaggy coat, and drives `MeshPhysicalMaterial` `clearcoat (0.06 → 1.0)` and `roughness (0.88 → 0.20)` with warm golden grooming sparkles. |
| **Golden-Hour Coastal Lighting & PMREM** | `ACESFilmicToneMapping`, soft `PCFSoftShadowMap` shadows, three-point warm sun + sea-bounce lighting, procedural golden-hour sky dome, and one-shot startup `CubeCamera` + `PMREMGenerator` environment reflections. |
| **Reflective Ocean & Wet Shoreline** | Scrolling procedural wave normal map on high-clearcoat cerulean water meeting a damp, glossy wet-sand strip (`roughness: 0.16`, `clearcoat: 0.72`) and warm matte rippled dry sand. |
| **Detailed Farm-to-Beach World** | Clapboard red barn with gabled roof & cupola, post-and-rail cedar fences, golden straw bales, Seaside Fair carved timber archway, classic glossy blue-and-cream cattle truck, banking seagulls, sculpted rivals, and a first-person spring-damped wooden grooming brush. |
| **Calm Visual Comfort & Editorial UI** | Toned-down non-strobing warning cones and steady warm gate lanterns paired with a translucent glassmorphic HUD (`Unbounded` / `Barlow Condensed` / `IBM Plex Mono`) featuring live cow friendship/gloss/value readouts and an interactive **Family Tree (`L`)**. |

---

## 4. Captured Live From the Playable Build

### Farmyard Intro — Red Barn, Founders & First-Person Brush
![Farmyard Intro](../artifacts/media/pitch-farm-intro.png)

### Interactive Family Tree — Multi-Generation Traits, Gloss & Value
![Herd Family Tree](../artifacts/media/pitch-lineage-tree.png)

---

## 5. Production & Technical Readiness

- **Deterministic 60 Hz Simulation:** Pure headless world, brushing, and lineage engine (`src/content`, `src/world`, `src/game`) free of Three.js and DOM, seeded with `SeededRng`.
- **Verified Balance:** Passes all 6 automated 40-seed D20 bot gates (`idle` 0/40 wins, `careful` 40/40 wins, `greedy` 40/40 wins with higher mean score from brushing + seaweed + lineage).
- **Browser Performance & Hygiene:** Self-only CSP, strictly `textContent`-only DOM updates, strict Zod save validation, adaptive Tone.js soundtrack (`@demos/audio`), and verified zero GPU geometry/texture leaks across repeated restarts in Playwright Chromium QA.
