# Game demos

Playable browser games in one pnpm workspace, built to the conventions of [zotoio/D20](https://github.com/zotoio/D20) (Open Game Studio, Agent Plugin v1.1.0).

| Game | Folder | What it is |
| --- | --- | --- |
| **Isle of Aegis** (flagship) | `games/aegis-island` | Open-world sci-fi FPS on a procedural volcanic island, solo or online |

![The Citadel District on High](games/aegis-island/artifacts/media/city.jpg)

## Run it

Needs Node 22.18 or later and pnpm 10.

```bash
pnpm install
pnpm dev        # http://127.0.0.1:5188, with the multiplayer hub on the same port
```

| Script | What it does |
| --- | --- |
| `pnpm dev` | Flagship dev server and multiplayer hub, loopback only |
| `pnpm build` | Type-checks and builds the flagship, then copies it to `dist/` for hosting |
| `pnpm start` | Serves the production build and the hub on http://127.0.0.1:5190 |
| `pnpm typecheck` | Every workspace |
| `pnpm test` | Unit tests: world generation, weather, wildlife, settings, collision, saves, loot, and the multiplayer hub |
| `pnpm qa` | Plays the production build in a real browser and writes `games/aegis-island/artifacts/evidence.json` (run `pnpm build` first) |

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

All of them come from one table, `games/aegis-island/src/game/settings.ts`. Add a row there and the default, validation and settings screen follow.

Shared rooms run the difficulty page and the time and weather page at their defaults, so everyone plays by the same rules under the same sky.

## Layout

```
api/ws.mjs              hosted entry point for the multiplayer hub
packages/core           seeded PRNG, noise, fixed timestep, math
games/aegis-island
  design/               game brief
  src/world             island generation and collision, no rendering
  src/render            materials, terrain, sky, foliage, models, effects
  src/game              rules, AI, vehicles, weapons, story, saves, netplay
  src/ui  src/audio  src/net  src/qa
  server/               WebSocket hub, message schemas, production server
  tests/  scripts/      unit tests, browser QA
  artifacts/            progress notes, QA evidence, captures
```

To add a game, create `games/<slug>/` with the same script names. To make it the one that ships, change the slug in the root `package.json`.

## Multiplayer

The hub is a plain Node WebSocket server (`games/aegis-island/server/hub.mjs`) attached to whichever HTTP server is running: Vite in development, `server/index.mjs` in production, or `api/ws.mjs` on a serverless host. Players in the same room code share a seed, avatars, gunfire, explosions, vehicles, enemies and relay progress. Every message is validated and rate limited, and player health lives on the server. The clock and weather come from the time and the room seed, so everyone sees the same sky. Creatures are not shared: each player meets their own.

Rooms live in the memory of one process. A host that spreads connections over several instances would need a shared store for players to be sure of meeting. When the hub cannot be reached, the game offers Live Skirmish with Chaos Bots, and a run already in progress carries on solo.

## Third-party work

Three.js and [EZ-Tree](https://github.com/dgreenheck/ez-tree) (MIT, including its bark and leaf textures), Zod, ws, Barlow Condensed and IBM Plex Mono (SIL OFL). All other textures, models, music and sound are generated in code.
