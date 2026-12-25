# Isle of Aegis

An open-world sci-fi FPS on a procedural volcanic island that an AI has taken over. Cross a city, a rainforest, a cave system and a volcano on foot, by rover or by skiff, cut the four relays that AEGIS runs the island through, and save and resume whenever you like. Play alone or share a room online.

## Gameplay

<video src="videos/gameplay-trailer.mp4" controls playsinline width="100%"><a href="videos/gameplay-trailer.mp4"><img src="artifacts/media/trailer-poster.jpg" alt="Watch the Isle of Aegis gameplay trailer" width="100%"></a></video>

[Watch MP4](videos/gameplay-trailer.mp4)

94 seconds, 1080p at 60 fps, with the game's own sound and score: the coast, the resistance camp, the rover, the rainforest, the skiff, the caves, a street fight and a relay hack in the city, and the climb to the Nexus in the crater.

## The prompts that made it

### 1. Initial prompt

2026-12-24, built with `claude-opus-5-6` (`high`).

> Create a game set on an island that is under AI control, with a city, cave system, volcano, rainforest. Vehicles drivable, NPCs interactive. Photorealistic openworld action fps. AI takeover storyline SciFi feel save and resume. Procedural generation may help it to be a vast feeling game without too much code/tokens required. Inventory system. Map. Minimal, settings. Multiplayer chaos

### 2. AAA visual upgrade

2026-12-24, upgraded with `gemini-4-neon` (`xhigh`).

> ok now improve all graphics fidelity, models, animation. object counts, ultra high detail at AAA studio quality use Astra6.3 high or neon ex high, or other hi media model

The prompts are word for word as they were typed.

## Run it

From the root of the repo:

```bash
pnpm install
pnpm dev        # http://127.0.0.1:5188, with the multiplayer hub on the same port
```

The [main README](../../README.md#controls) has the controls, wildlife, settings and multiplayer. [ARCHITECTURE.md](ARCHITECTURE.md) says where things go, how to add to them and how the trailer is filmed, and the [game brief](design/game-brief.md) has the design.
