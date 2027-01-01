# D20-games

Playable browser games in one pnpm workspace, built to the conventions of [zotoio/D20](https://github.com/zotoio/D20) (Open Game Studio, Agent Plugin v1.2.0).

| Game | Folder | What it is |
| --- | --- | --- |
| [**Isle of Aegis**](games/aegis-island/README.md) (flagship) | `games/aegis-island` | Open-world sci-fi FPS on a procedural volcanic island, solo or online |
| [**Helios Drift**](games/helios-drift/README.md) | `games/helios-drift` | Space sim with four walkable ships and eight worlds, and no faster-than-light travel |
| [**Prism Overdrive**](games/prism-overdrive/README.md) | `games/prism-overdrive` | Psychedelic hover racer in which the road, the lens and the music answer to how you drive |
| [**Facetfall**](games/facetfall/README.md) | `games/facetfall` | Falling-shard puzzle on a glass cube with six stasis wells and a chapter arc |

![Isle of Aegis after the TreeGen foliage pass](games/aegis-island/artifacts/media/hero-island.webp)

## Videos

### Isle of Aegis

<video src="games/aegis-island/videos/gameplay-demo.mp4" controls playsinline width="100%"></video>

[![Watch the Isle of Aegis TreeGen gameplay demo](games/aegis-island/artifacts/media/demo-poster.jpg)](games/aegis-island/videos/gameplay-demo.mp4)

[Watch MP4](games/aegis-island/videos/gameplay-demo.mp4)

### Helios Drift

<video src="games/helios-drift/videos/gameplay-trailer.mp4" controls playsinline width="100%"></video>

[![Watch the Helios Drift gameplay trailer](games/helios-drift/artifacts/media/trailer-poster.jpg)](games/helios-drift/videos/gameplay-trailer.mp4)

[Watch MP4](games/helios-drift/videos/gameplay-trailer.mp4)

### Prism Overdrive

<video src="games/prism-overdrive/media/prism-overdrive-intro.mp4" poster="games/prism-overdrive/media/prism-overdrive-poster.png" controls playsinline width="100%"></video>

[![Watch the Prism Overdrive intro video](games/prism-overdrive/media/prism-overdrive-poster.png)](games/prism-overdrive/media/prism-overdrive-intro.mp4)

[Watch MP4](games/prism-overdrive/media/prism-overdrive-intro.mp4)

### Facetfall

<video src="games/facetfall/media/facetfall-intro.mp4" poster="games/facetfall/media/facetfall-poster.png" controls playsinline width="100%"></video>

[![Watch the Facetfall intro video](games/facetfall/media/facetfall-poster.png)](games/facetfall/media/facetfall-intro.mp4)

[Watch MP4](games/facetfall/media/facetfall-intro.mp4)

### All of them

| Video | Length | What it shows |
| --- | --- | --- |
| [Isle of Aegis gameplay demo](games/aegis-island/videos/gameplay-demo.mp4) | 1:10 | TreeGen jungle, palms, basalt, living city, vehicles, sight and laser, relay hack, and mobile touch |
| [Isle of Aegis gameplay trailer](games/aegis-island/videos/gameplay-trailer.mp4) | 1:34 | Earlier trailer: every region on foot, by rover and by skiff, with fights and a relay hack |
| [Helios Drift intro](games/helios-drift/videos/intro.mp4) | 1:22 | The opening film with its techno track, through the title to the live menu |
| [Helios Drift gameplay trailer](games/helios-drift/videos/gameplay-trailer.mp4) | 1:12 | Flying, landing, mining and fighting, with music |
| [Intro playing in the game](games/helios-drift/videos/intro-playback.mp4) | 1:24 | Screen recording at 60 fps, made just before the last fixes to the title card |
| [Intro picture master](games/helios-drift/videos/intro-master-silent.mp4) | 1:10 | Silent, for re-editing |
| [Prism Overdrive intro](games/prism-overdrive/media/prism-overdrive-intro.mp4) | 1:17 | Three circuits, four-tier drifts, water-skimming, inverted corkscrew and Overdrive drop |
| [Facetfall intro](games/facetfall/media/facetfall-intro.mp4) | 0:18 | Glass cube wells, cube turns, edge crossing, and a six-face finale with adaptive score |

They add about 400 MB to a clone. To leave them out until you need them:

```bash
git clone --filter=blob:none --no-checkout https://github.com/zotoio/D20-games.git && cd D20-games
git sparse-checkout set --no-cone "/*" "!/games/*/videos/" "!/games/*/media/" && git checkout main
```

## The prompts that made them

Historical generation records for the shipped examples (verbatim or approved briefs). **Starter prompts** offered to new users on the website are separate intent-first copy — see [docs/STARTER-PROMPTS.md](docs/STARTER-PROMPTS.md). Do not replace these archival prompts with marketing starters.

### Isle of Aegis

**Initial prompt** (2026-12-24, built with `claude-opus-5-6`, `high`):

> Create a game set on an island that is under AI control, with a city, cave system, volcano, rainforest. Vehicles drivable, NPCs interactive. Photorealistic openworld action fps. AI takeover storyline SciFi feel save and resume. Procedural generation may help it to be a vast feeling game without too much code/tokens required. Inventory system. Map. Minimal, settings. Multiplayer chaos

**AAA visual upgrade** (2026-12-24, upgraded with `gemini-4-neon`, `xhigh`):

> ok now improve all graphics fidelity, models, animation. object counts, ultra high detail at AAA studio quality use Astra6.3 high or neon ex high, or other hi media model

### Helios Drift

**Design and build** (2026-12-24, designed iteratively by voice and built with `claude-opus-5-6`, `high`). A summary of the approved spec brief, as there was no single typed prompt: a production-quality 3D space sim with a diegetic cockpit, realistic sublight travel between planets with real transit times, fuel budgets, cryosleep and autopilot, 8 procedural planet biomes, 4 ship classes with full-scale walkable interiors, mining from the ship and on foot with physical cargo hold limits, a dynamic station trading economy, a ship-based orbital resource scanner, and 4 enemy archetypes (Raider Interceptors, Syndicate Corvettes, Automated Orbital Drones and Planetary Guardians), built on the `zotoio/D20` Open Game Studio plugin foundation.

**Cinematic intro** (2026-12-24, built with `claude-opus-5-6`, `high`):

> when done, create an intro with live cinematic camera angles throughout, and with techno beat with 303 cutoff and filter sweeps, break, drop, rushwarp.  do it by record actual gameplay intro video snippets transitioning through them flying though space, moving in ship, looking out at planets and then landing on planet, exiting ship walking for a day then sense of dreat, and running back to ship.. around then back into cockpit. video ends in cockit fade to black, title, then eyes opening.. game menu, with view out to planet though window behind the menu

### Prism Overdrive

**Initial prompt** (2026-12-26, built with Open Game Studio `zotoio/D20` v1.1.0):

> Generate a game using the updated plugin that is a psychedelic racing game that takes advantage of all effects and techniques.

## Run it

Needs Node 22.18 or later and pnpm 10.

```bash
pnpm install
pnpm dev        # http://127.0.0.1:5188, with the multiplayer hub on the same port
```

| Script | What it does |
| --- | --- |
| `pnpm dev` | Flagship dev server and multiplayer hub, loopback only |
| `pnpm dev:landing` | Landing page dev server (`apps/landing`) with live `/catalog.json` and `/media/*` |
| `pnpm build` | Builds `@demos/landing` and every game under `games/*`, writes `catalog.json`, updates `dist/` |
| `pnpm host` | Multi-host server: `d20.zoto.io` landing + `<slug>.d20.zoto.io` games + WebSocket hubs + HTTP Range media on `127.0.0.1:5190` |
| `pnpm stage` | Stages a minimal public runtime tree (`dist-runtime/`) and scans it for leaks |
| `pnpm scan:public` | Scans all public build outputs (`apps/landing/dist` and `games/*/dist`) for secrets or private paths |
| `pnpm start` | Serves the flagship production build and its hub on http://127.0.0.1:5190 |
| `pnpm check` | Lint, types, tests, full multi-game build, and public scan |
| `pnpm check:plugins` | Validates repo plugin hints/CRUX memories and checks installed user-level plugins |
| `pnpm lint` | Biome's lint rules |
| `pnpm typecheck` | Every workspace |
| `pnpm test` | Unit tests across all shared packages, landing page, and games |
| `pnpm qa` | Plays the flagship production build in a real browser and writes `games/aegis-island/artifacts/evidence.json` (run `pnpm build` first) |
| `pnpm new-game <slug> "Title"` | Starts another game from the template (automatically routed at `<slug>.d20.zoto.io`) |

See [docs/HOSTING.md](docs/HOSTING.md) for hosting and deployment, and [docs/AGENT-PLUGINS.md](docs/AGENT-PLUGINS.md) for user-level agent plugins (D20, CRUX Compress, Zoto Spec System) and CRUX memories.

`pnpm qa` uses Playwright's Chromium. Install it with `pnpm --filter aegis-island exec playwright install chromium`, or point `CHROME_PATH` at an installed Chrome.

## Controls

| Keys | Action |
| --- | --- |
| W A S D, mouse | Move or drive, look or aim the turret |
| Left click, right click | Fire, aim |
| Shift | Sprint, vehicle boost |
| Space | Jump, press again to jet. Handbrake when driving |
| C or Ctrl, R | Crouch, reload |
| 1 to 4, wheel | Weapons |
| E | Talk, hack, open, drive |
| F, V | Enter or leave a vehicle, chase or cockpit view |
| L, G | Lights, throw an EMP charge |
| H | Med-stim. Horn when driving |
| I or Tab, M | Inventory, tactical map |
| B | Field guide to the creatures you have seen |
| Esc or P | Pause, settings, save, export, import |

Every key can be changed in Settings, with two keys per action.

## Day, night and weather

A day lasts 15 minutes and a night 6, with a moon that changes shape each night. Weather drifts between clear, cloudy, overcast, rain, storm, fog and ashfall, and each region has its own mix. It is not only for show: rain hides the noise you make, fog shortens how far machines see, and wet roads are slippery. The pause menu shows the next spell and can move the clock.

![Rain in the Citadel District at dusk](games/aegis-island/artifacts/media/rain.jpg)

## Wildlife

31 species live on the island, at least six in each region. Every island seed breeds its own variants of each one (six by default, up to twelve), which differ in build, colour, markings, horns, speed, toughness, nerve and voice.

![All 31 species](games/aegis-island/artifacts/media/wildlife.jpg)

![Six variants each of five species on island 1977](games/aegis-island/artifacts/media/variants.jpg)

| Region | Species |
| --- | --- |
| Landfall Coast | Strand crab, sailwing, reef darter, shellback, tide stalker, brine lantern |
| Citadel District | Wire rat, slate dove, alley hound, duct roach, stilt fox, lamp moth |
| Drowned Canopy | Moss tapir, thornback, plume glider, pond leaper, jade mantis, vine serpent, fernstrider |
| Kestrel Caverns | Ridge ram, hollow bat, blind newt, shard crawler, pale weaver, drift lantern |
| Ashfall Slopes | Ember skink, ash vulture, magma beetle, basalt ox, cinder wyrm, soot hopper |

Some come out only by day or only by night, and rain changes who is about. Some flee, some defend themselves, and a few hunt. Look at one for a moment to record it in the field guide.

## Settings

There are 164 settings and 22 rebindable actions over nine pages: difficulty, time and weather, wildlife, graphics, mouse and camera, keys, sound, HUD, and accessibility. Difficulty, time and weather, wildlife and graphics have presets. The page has a search box, a reset for each row and page, and export and import as JSON.

All of them are rows in `games/aegis-island/src/content/settings/`. Add one there and the default, validation and settings screen follow.

Shared rooms run the difficulty page and the time and weather page at their defaults, so everyone plays by the same rules under the same sky.

## Layout

```
packages/     shared engine pieces and test tools
games/        one folder per game
templates/    what `pnpm new-game` copies
api/          hosted entry point for the multiplayer hub
```

[ARCHITECTURE.md](ARCHITECTURE.md) covers the repo and how to add a game. [The game's own page](games/aegis-island/ARCHITECTURE.md) has a recipe for each kind of addition: species, weapons, machines, vehicles, weather, settings, places, screens and systems.

## Multiplayer

The hub is a plain Node WebSocket server (`games/aegis-island/server/hub.mjs`) attached to whichever HTTP server is running: Vite in development, `server/index.mjs` in production, or `api/ws.mjs` on a serverless host. Players in the same room code share a seed, avatars, gunfire, explosions, vehicles, enemies and relay progress. Every message is validated and rate limited, and player health lives on the server. The clock and weather come from the time and the room seed, so everyone sees the same sky. Creatures are not shared: each player meets their own.

Rooms live in the memory of one process. A host that spreads connections over several instances would need a shared store for players to be sure of meeting. When the hub cannot be reached, the game offers Live Skirmish with Chaos Bots, and a run already in progress carries on solo.

## Helios Drift

![A Dart on the ground under the ringed giant Tempest](games/helios-drift/artifacts/media/giant.jpg)

```bash
pnpm --filter helios-drift dev      # http://127.0.0.1:5200
pnpm --filter helios-drift build && pnpm --filter helios-drift qa
```

It opens with an 80-second film, shot in the game and cut to a techno track, which ends as you wake in the pilot's seat with the menu in front of the window. Esc or Space skips it, and Settings turns it off.

You start strapped into a small ship over an ice moon. Scan it from orbit, land on what looks worth having, walk down the ramp and cut it out of the ground. Sell it, buy a better ship, and plot a crossing to somewhere richer. Crossings take days of ship time: walk the decks, or sleep through it.

| Keys | Flying | On foot |
| --- | --- | --- |
| W S, mouse | Throttle, steer | Walk, look |
| A D, Space C | Strafe, rise and sink | Strafe, jump and jet, crouch |
| Q R, Shift, X | Roll, boost, cut throttle and hold | Shift sprints |
| Left click, B | Fire, guns or mining laser | Cut or shoot, beam or pulse |
| E | Dock | Use what you are looking at |
| F | Unstrap | Sit down, leave the rover |
| T, N, I | Scan, route planner, manifest and fuel caches | T pings nearby ore |
| L, J, Enter | Landing assist, resume a crossing, wake from cryosleep | |
| 1 2 3 4 | Power to drives, shields, weapons, or even | Same, while aboard |
| V, G, Esc | Chase view, lights, pause and settings | V to see the pilot from behind, G for the lamp |

[Its own page](games/helios-drift/ARCHITECTURE.md) says where things go and how to add to them.

## Prism Overdrive

![Through a warp ring on Chromatic Canyon](games/prism-overdrive/artifacts/media/canyon-warp.png)

```bash
pnpm --filter prism-overdrive dev      # http://127.0.0.1:5204
pnpm --filter prism-overdrive build && pnpm --filter prism-overdrive qa
```

Three circuits that grow from a seed, four craft and six rivals. Hold a drift to charge it, let go to boost, and spend the gauge on Prism Overdrive. It has bright moving colour: it starts on a balanced setting, and Low Flash takes out everything that pulses.

| Keys | Action |
| --- | --- |
| W S, A D or the arrows | Accelerate and brake, steer. Pitch and roll in the air |
| Space | Drift, let go to boost |
| Shift | Prism Overdrive |
| C, R, M | Camera, back to the road, mute |
| L, Esc or P | Effects Lab, pause |

It also takes a gamepad, or a hand in front of the camera if you turn that on. [Its own page](games/prism-overdrive/README.md) has the rest, with the list of techniques it uses from D20.

## Third-party work

Three.js and [EZ-Tree](https://github.com/dgreenheck/ez-tree) (MIT, including its bark and leaf textures), Zod, ws, Barlow Condensed, IBM Plex Mono, Saira Semi Condensed, Martian Mono and Unbounded (SIL OFL). Prism Overdrive also uses postprocessing (Zlib), three.quarks, Yuka and Tone.js (MIT), and Rapier and MediaPipe with its hand model (Apache 2.0). All other textures, models, music and sound are generated in code.
