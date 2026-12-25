# Helios Drift

A first-person space sim with four walkable ships and eight worlds, and no faster-than-light travel. Scan a world from orbit, land, cut ore out of the ground, sell it, and plot a crossing that takes days of ship time.

## Gameplay

<video src="videos/gameplay-trailer.mp4" controls playsinline width="100%"><a href="videos/gameplay-trailer.mp4"><img src="artifacts/media/trailer-poster.jpg" alt="Watch the Helios Drift gameplay trailer" width="100%"></a></video>

[Watch MP4](videos/gameplay-trailer.mp4)

72 seconds, 1080p at 60 fps: flying, landing, mining, trading and fighting, cut to music.

## Intro

<video src="videos/intro.mp4" controls playsinline width="100%"><a href="videos/intro.mp4"><img src="artifacts/media/intro-poster.jpg" alt="Watch the Helios Drift intro" width="100%"></a></video>

[Watch MP4](videos/intro.mp4)

The film that opens the game, 82 seconds with its techno track, through the title to the live menu.

## The prompts that made it

### 1. Design and build

2026-12-24, designed iteratively by voice and built with `claude-opus-5-6` (`high`). There was no single typed prompt, so this is a summary of the approved spec brief:

- A production-quality 3D space sim, built on the [zotoio/D20](https://github.com/zotoio/D20) Open Game Studio plugin foundation.
- A diegetic cockpit: the instruments are part of the ship.
- Realistic sublight travel between planets, with real transit times, fuel budgets, cryosleep and autopilot.
- 8 procedural planet biomes.
- 4 ship classes with full-scale walkable interiors.
- Mining from the ship and on foot, with physical cargo hold limits.
- A dynamic trading economy between stations.
- A ship-based scanner that finds planetary resources from orbit.
- 4 enemy archetypes: Raider Interceptors, Syndicate Corvettes, Automated Orbital Drones and Planetary Guardians.

### 2. Cinematic intro

2026-12-24, built with `claude-opus-5-6` (`high`). Word for word as it was typed:

> when done, create an intro with live cinematic camera angles throughout, and with techno beat with 303 cutoff and filter sweeps, break, drop, rushwarp.  do it by record actual gameplay intro video snippets transitioning through them flying though space, moving in ship, looking out at planets and then landing on planet, exiting ship walking for a day then sense of dreat, and running back to ship.. around then back into cockpit. video ends in cockit fade to black, title, then eyes opening.. game menu, with view out to planet though window behind the menu

## Run it

From the root of the repo:

```bash
pnpm install
pnpm --filter helios-drift dev      # http://127.0.0.1:5200
```

The [main README](../../README.md#helios-drift) has the controls. [ARCHITECTURE.md](ARCHITECTURE.md) says where things go, how to add to them and how the films are made, and the [game brief](design/game-brief.md) has the design.
