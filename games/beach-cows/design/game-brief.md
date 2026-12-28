# Beach Cows — Game Brief

- **Player promise**: Pitch-ready photo-gloss first-person Seaside Fair scramble — feed and **brush** your cows so they become friendlier, visibly glossier, and far more valuable, grow a **multi-generation cow family lineage**, dodge rival farmers' telegraphed non-graphic shotgun blasts, and lead the herd out the marked gate for the Golden Bell.
- **Novelty path**: Variant — grounded, sunny coastal cow-feeding, grooming, and pedigree-breeding arcade game with a short playable red-barn farmyard intro, autonomous seagull-chasing cows, gleaming PBR cow coats, and rival beach farmers turning a cozy grooming/feeding loop into a lively push-and-pull race to the Golden Bell.
- **Core loop contract**: Play through a farmyard → path → beach intro (~60–90s), then on the beach collect tide-risk seaweed and safe hay/grass to feed cows (8 feeds total, each founder cow ≥2), brush cows (`F` / Left-Click) to raise Friendship (`0–100%`), Coat Gloss (`0–100%`), and Fair Gold Value (`$`), welcome Gen N+1 calves that inherit traits and blended coats across rounds (viewable in the `L` Family Tree), and beat rival score; when goals are met, escort the herd through the lantern-lit north gate before high tide.
- **Level / encounter plan**:
  - Camera: **First person** with mouse look (pointer lock preferred; click-drag / edge-turn fallback), WASD relative to facing, crosshair, spring-damped FP hands carrying food (left) and a lacquered wooden grooming brush (right), billboarded cow friendship/value badges + level hunger bars, calm amber-to-crimson ground shotgun cones, and a steady warm-lantern exit gate arch.
  - Intro: Red-barn farmyard breakfast feed & brush → seagull raid through open gate → coastal path dash + seaweed → rival announcement on the beach.
  - Beach: Persistent objectives panel + live Herd Friendship & Value strip + Seaside Fair timber archway sign; glossy painted cattle truck + open gate when goals met; sculpted brass Golden Bell ending vignette.
- **Art & audio direction**:
  - Pitch Photo-Gloss PBR build: `ACESFilmicToneMapping`, soft shadows (`PCFSoftShadowMap`), golden-hour coastal sky dome with baked `PMREM` reflections, reflective animated cerulean ocean water, glossy wet shoreline sand, seamless sculpted cows and calves whose `MeshPhysicalMaterial` `clearcoat`/`roughness` dynamically gleams as you brush them, clapboard red barn, post-and-rail fences, sculpted gulls and rivals, and an adaptive Tone.js soundtrack (`@demos/audio`) with musical brushing and calf-birth cues.
  - Visual comfort: toned-down, non-strobing warning cones, steady warm gate lanterns, and soft warm-smoke blasts.
- **Non-goals / Avoid list**:
  - No realistic violence or graphic imagery — rival shotguns are strictly stylized, cartoonish, non-graphic knockback puffs with generous warning telegraphs.
  - No harsh bright flashes or strobing overlays.
  - No `zoto` video/asset pipeline or external network assets in this branch (kept 100% self-contained procedural PBR + Web Audio for instant browser play).
