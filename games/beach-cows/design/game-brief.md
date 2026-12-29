# Beach Cows — Game Brief

- **Player promise**: First-person Seaside Fair scramble — feed three defensive cows with tide-washed seaweed and dry-sand hay/grass, dodge rival farmers' telegraphed non-graphic shotgun blasts, then lead the herd out the marked gate for the Golden Bell.
- **Novelty path**: Variant — grounded, playful coastal cow-feeding contest with a short playable farmyard intro, autonomous seagull-chasing cows, and rival beach farmers turning a cosy feeding loop into a lively push-and-pull race to the Golden Bell.
- **Core loop contract**: Play through a farmyard → path → beach intro (~60–90s), then on the beach collect tide-risk seaweed and safe hay/grass to feed three cows (8 feeds total, each cow ≥2) while beating rival score; when goals are met, escort cows through the north gate before high tide. Feeding and gull-chases award points; starving cows, shotgun knockouts, or missing the tide deadline lose with an explained end card and instant retry (`R`).
- **Level / encounter plan**:
  - Camera: **First person** with mouse look (pointer lock preferred; click-drag / edge-turn fallback), WASD relative to facing, crosshair, FP hands with carried food, billboarded cow hunger bars + name tags, ground shotgun cones + floating SHOTGUN markers, and a glowing exit gate banner.
  - Intro: Farm breakfast feed → seagull raid through open gate → coastal path dash + seaweed → rival announcement on the beach.
  - Beach: Persistent objectives panel + Seaside Fair sign; truck + open gate when goals met; Golden Bell ending vignette (cow chases a sneaky seagull).
- **Art & audio direction**:
  - Stage 2 (current): Flat grey-box Three.js geometry with clean semantic colours and real-metre proportions; adaptive soundtrack via `@demos/audio` + Tone.js for both intro and contest.
  - Stages 5–8 (deferred until after playtest): Lighting & reflections, detailed 3D models/beach art, VFX polish, and `zoto`-rendered MP4 intro video.
- **Non-goals / Avoid list**:
  - No realistic violence or graphic imagery — rival shotguns are strictly stylized, cartoonish, non-graphic knockback puffs with generous warning telegraphs.
  - No detailed textures, lighting polish, or paid/slow AI asset jobs before Stage 3 fun check sign-off.
