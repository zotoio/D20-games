# Helios Drift: huntable wildlife and surface forage

## Decision (2026-12-28)

Planetary fauna is a survival loop, not scenery. The game simulates every animal; the view only draws them. Population matches the biome table at every graphics quality.

Surface forage is a second, quieter food path: edible scatter instances (ferns, spores, lichen on rock, and so on) can be gathered with the cutter beam without killing animals. Yields stay lean so hunting remains worthwhile. Depletion is session-local and plants regrow in place; nothing about forage is written to saves.

### Behaviours

| Kind | Idle | When threatened |
| --- | --- | --- |
| Sky-ray | Glides | Flees shots and close approaches |
| Strider | Grazes (short feeding pauses) | Flees |
| Beetle | Wanders with brief grazes | Fights back when shot |
| Crawler | Wanders | Attacks nearby pilots on foot |

Ships, docked berths and surface stations are safe. Crouching reduces how far animals notice you.

Grazing pauses the animal's patrol clock so the ellipse does not jump when feeding ends or when a graze is interrupted by fleeing or attacking.

### Resources and food

Kills drop organic cargo and provisions through the existing mining pickup path. Forage drops provisions and/or organics straight into the suit. If the suit is full, the plant stays put and the pilot is warned to stow cargo aboard. Provisions (`food`) restore pilot health and days of ship supplies from the cargo manifest. Resources can also be sold or refined like other cargo.

Food also comes from station shops and wrecks. Forage is common on jungle worlds and sparse elsewhere; barren belts have none. Edible plants carry soft bioluminescent marks so they read against ordinary scatter before you aim.

### Controls

Existing desktop keys: `B` toggles cutter pulse, left mouse fires the beam or pulse, `I` opens the manifest to eat, `C` crouches. Hold the cutter beam on an edible plant to forage. The pause menu Controls page covers foraging and hunting. Helios Drift still needs a keyboard and mouse; touch-only devices can browse the menu but not fly.

### Guide

After the player first steps onto a planet surface, the next tip covers forage and hunting (including `B` for pulse), before the mining tip. Switching to pulse, foraging, or making a kill records the fact.

### Models and LOD

Wildlife is procedural Kit geometry (no TRELLIS.2 or other generated meshes). Full builds target close-up detail under the 30 000-triangle web asset cap; lite builds swap in past ~52 m. Contact shadows are full-detail only. See `artifacts/fauna-detail/triangles-*.json`.

### Notes for bots

- Content: `games/helios-drift/src/content/fauna.ts` (`HUNTING`, `HUNT_RULES`); biome `scatter[].forage` in `src/content/biomes/`
- Rules: `games/helios-drift/src/game/systems/fauna.ts`, `forage.ts` (forage runs before mining; full suit does not consume plants)
- Aiming: `games/helios-drift/src/world/forage.ts`; growth ids in `src/world/scatter.ts`; ripe shapes in `growthShapes(..., ripe)`
- Drawing: `games/helios-drift/src/view/actors/fauna.ts` (near/far LOD); Growths skip depleted forage ids and draw ripe variants
- Tests: `games/helios-drift/tests/hunting.test.ts`, `fauna-tri-count.test.ts`
- Wildlife and forage are transient and are not written to saves
- Do not add generated TRELLIS.2 models or Stable Audio 3 sounds for this loop; reuse procedural scatter and fauna
