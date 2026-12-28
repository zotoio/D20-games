# Beach Cows — Game Brief

- **Player promise**: Feed three defensive cows on a sunny beach using tide-washed seaweed and dry-sand hay/grass while watching cows chase food-stealing seagulls and dodging competing farmers' telegraphed non-graphic shotgun blasts.
- **Novelty path**: Variant — grounded, playful coastal cow-feeding scramble where defensive cows act as autonomous seagull-chasers and rival beach farmers turn a cosy feeding loop into a lively push-and-pull contest.
- **Core loop contract**: Player collects tide-risk seaweed and safe hay/grass to feed three cows before they wander off, while swooping seagulls, surging tides, and rival farmers with telegraphed shotguns create risk; feeding and gull-chases award points and herd survival, while starving cows or shotgun knockouts end the shift with instant one-key retry (`R`).
- **Level / encounter plan**:
  - Camera: Elevated 3/4 view showing the entire 36 m × 27 m beach (grassy dunes, dry sand, wet tide zone, shallow water) so every cow, gull shadow, tide surge, and shotgun warning cone reads clearly.
  - First 5 seconds: Immediate nearby food item for a quick first feed; first gull swoop and first rival shotgun telegraph arrive around 4.5–6 seconds.
  - Rhythm: Alternating calm moments (low tide foraging, happy cows grazing) and hectic scrambles (high tide rushing in, gull swoops triggering cow chases, rival farmers locking on).
- **Art & audio direction**:
  - Stage 2 (current): Flat grey-box Three.js geometry with clean semantic colours and real-metre proportions; basic adaptive soundtrack via `@demos/audio` + Tone.js.
  - Stages 5–8 (deferred until after playtest): Lighting & reflections, detailed 3D models/beach art, VFX polish, and `zoto`-rendered MP4 intro video.
- **Non-goals / Avoid list**:
  - No realistic violence or graphic imagery — rival shotguns are strictly stylized, cartoonish, non-graphic knockback puffs with generous warning telegraphs.
  - No detailed textures, lighting polish, or paid/slow AI asset jobs before Stage 3 fun check sign-off.
