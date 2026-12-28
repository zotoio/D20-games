# Helios Drift: huntable wildlife

## Decision (2026-12-28)

Planetary fauna is a survival loop, not scenery. The game simulates every animal; the view only draws them. Population matches the biome table at every graphics quality.

### Behaviours

| Kind | Idle | When threatened |
| --- | --- | --- |
| Sky-ray | Glides | Flees shots and close approaches |
| Strider | Grazes (short feeding pauses) | Flees |
| Beetle | Wanders with brief grazes | Fights back when shot |
| Crawler | Wanders | Attacks nearby pilots on foot |

Ships, docked berths and surface stations are safe. Crouching reduces how far animals notice you.

### Resources and food

Kills drop organic cargo and provisions through the existing mining pickup path. Provisions (`food`) restore pilot health and days of ship supplies from the cargo manifest. Resources can also be sold or refined like other cargo.

### Controls

Existing desktop keys: `B` toggles cutter pulse, left mouse fires, `I` opens the manifest to eat, `C` crouches. Helios Drift still needs a keyboard and mouse; touch-only devices can browse the menu but not fly.

### Notes for bots

- Content: `games/helios-drift/src/content/fauna.ts` (`HUNTING`, `HUNT_RULES`)
- Rules: `games/helios-drift/src/game/systems/fauna.ts` (registered before `combat`)
- Drawing: `games/helios-drift/src/view/actors/fauna.ts`
- Tests: `games/helios-drift/tests/hunting.test.ts`
- Wildlife is transient and is not written to saves
