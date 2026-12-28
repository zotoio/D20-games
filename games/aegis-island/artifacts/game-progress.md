# Isle of Aegis: progress

**Intent:** a complete first playable of the flagship, publishable from the repo root.
**State:** all systems in the brief are playable from landing to the ending.

## Verified

- `pnpm typecheck`, `pnpm test` and `pnpm build` pass.
- `pnpm qa` plays the production build in Chrome. Results are in `evidence.json`, frames in `qa/`.
- `pnpm qa` also covers a full day and night, all seven kinds of weather, every species in its region, a hunt, the field guide, and all 164 settings at both ends of their range.
- Scripted drives: the rover and the skiff each lap the ring road, and both climb from the Slag Gate to the nexus.
- The restructuring into content tables, systems and registries was compared with the version before it: the same scripted playthrough gave the same state, saves, sounds and on-screen text on all 1,046 recorded lines, and generated worlds, models and creature bodies hashed the same.
- Ten simulated minutes of skirmish with eight Chaos Bots, without an error.
- The ending: with the outer relays severed by script, the nexus breach, the full hold and the victory screen. Combat and hold tests ran with the player invulnerable, so difficulty still needs human playtesting.

## Visual scorecard

Scored by the author from the frames in `qa/` and `media/`, on D20's 0 to 3 scale. Average 2.4, lowest 2.

| Category | Score | Why |
| --- | --- | --- |
| Silhouette and readability | 3 | Relays, crater and Citadel read across the island. Eyes and lamps mark machines. |
| World and environment depth | 3 | Four regions plus caves, with roads, sea and horizon |
| Lighting and shadows | 3 | Moving sun, image-based light, night, lit interiors |
| Materials and surface response | 2 | Good up close. Large rock faces repeat at mid distance. |
| Colour and composition | 3 | The red and teal code holds everywhere |
| Animation and motion | 2 | Procedural gaits and recoil. People gesture little. |
| VFX and impact feedback | 2 | Layered bursts, tracers, decals and shake. No hitstop. |
| UI and HUD cohesion | 2 | Clean at desktop sizes. Tight below 640 px wide. |
| Camera and framing | 2 | Damped chase and cockpit views. No portrait layout. |
| Technical and performance health | 2 | No console errors and stable memory. Real GPU timing is untested. |

## Decisions

- Rifle ADS (`rifle.sight`) and the holographic reticle share `RIFLE_ADS_Y` (0.105 m). After PR #19 the reticle dropped to 0.105 while the ADS joint stayed at 0.116, so aimed shots read above the optic; keep those Y values equal (`docs/PR19-FOLLOWUPS.md`).
- Content is data and behaviour is looked up by kind. `ARCHITECTURE.md` has the layers and a recipe for each kind of addition. A trial weapon, machine, species, weather, setting and system were added that way, played, and removed again.
- The hub keeps its own relay list and weapon limits so it can run without the game's source. A contract test compares them with the content tables.
- Time of day starts in the morning. A day lasts 15 minutes and a night 6. Online, the clock and weather come from wall time and the room seed so everyone sees the same sky.
- Settings are one table that generates the defaults, the validation and the screen. Shared rooms use the defaults for anything that changes the rules.
- Creatures are bred from the island seed and simulated by each client for itself. Sharing them would add traffic for something that never affects the story.
- No two variants of a species share a name on one island.
- The first player in a room picks the seed and rules, and the longest-connected player runs the bots.
- Each client simulates the garrisons it woke and mirrors the rest.
- First visits on a software renderer start on Low.
- Changing graphics quality rebuilds the island in place and keeps the run.

## Known limits

- Frame rate on a real GPU is unmeasured. All QA ran on a software renderer. Resolution drops automatically when frames run long.
- High draws up to 5 million triangles in the rainforest. Medium is the default.
- Clients report their own hits. The hub caps damage, rate and range, but does not replay shots.
- Rooms live in one process. See the README.
- Online, two players standing together see different animals.
- Creature balance has had scripted fights only, no human playtest.

## Next

- Profile on real hardware and tune the Medium and High budgets.
- Touch and gamepad controls.
