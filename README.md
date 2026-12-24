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
| `pnpm test` | Unit tests: world generation, collision, saves, loot, and the multiplayer hub |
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
| Esc or P | Pause, settings, save, export, import |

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

The hub is a plain Node WebSocket server (`games/aegis-island/server/hub.mjs`) attached to whichever HTTP server is running: Vite in development, `server/index.mjs` in production, or `api/ws.mjs` on a serverless host. Players in the same room code share a seed, avatars, gunfire, explosions, vehicles, enemies and relay progress. Every message is validated and rate limited, and player health lives on the server.

Rooms live in the memory of one process. A host that spreads connections over several instances would need a shared store for players to be sure of meeting. When the hub cannot be reached, the game offers Live Skirmish with Chaos Bots, and a run already in progress carries on solo.

## Third-party work

Three.js and [EZ-Tree](https://github.com/dgreenheck/ez-tree) (MIT, including its bark and leaf textures), Zod, ws, Barlow Condensed and IBM Plex Mono (SIL OFL). All other textures, models, music and sound are generated in code.
