# Isle of Aegis

An open-world sci-fi FPS on a procedural volcanic island that an AI has taken over. Cross a city, a rainforest, a cave system and a volcano on foot, by rover or by skiff. The resistance wants the four relays cut. The island keeps other records: empty trams, civic notices, a vault of voices. Save and resume whenever you like. Play alone or share a room online.

## Intro

<video src="videos/intro.mp4" controls playsinline width="100%"></video>

[![Watch the Isle of Aegis 1080p60 intro cinematic](artifacts/media/intro-poster.jpg)](videos/intro.mp4)

[Watch Intro MP4](videos/intro.mp4) · [Watch 10 s Gameplay Clip MP4](videos/gameplay-clip.mp4)

42.5 seconds, 1080p at 60 fps on RTX 4090 Ultra, filmed from the TreeGen foliage build. Kinetic captions tell the Aegis story from the game's own logs and briefings. The soundtrack is the game's adaptive WebAudio score. No spoken voice or TTS.

## Gameplay

<video src="videos/gameplay-demo.mp4" controls playsinline width="100%"></video>

[![Watch the Isle of Aegis TreeGen gameplay demo](artifacts/media/demo-poster.jpg)](videos/gameplay-demo.mp4)

[Watch Demo MP4](videos/gameplay-demo.mp4)

70.5 seconds, 1080p at 60 fps, Ultra, with the game's real audio and adaptive score: TreeGen jungle, coconut palms, basalt, the living city, rover and skiff, the blue sight and laser, a relay hack, and a mobile-touch cut.

Earlier clips remain in place: [gameplay clip](videos/gameplay-clip.mp4), [gameplay trailer](videos/gameplay-trailer.mp4), and the [pre-TreeGen intro](videos/intro-pre-treegen.mp4).

## The prompts that made it

### 1. Initial prompt

2026-12-24, built with `claude-opus-5-6` (`high`).

> Create a game set on an island that is under AI control, with a city, cave system, volcano, rainforest. Vehicles drivable, NPCs interactive. Photorealistic openworld action fps. AI takeover storyline SciFi feel save and resume. Procedural generation may help it to be a vast feeling game without too much code/tokens required. Inventory system. Map. Minimal, settings. Multiplayer chaos

### 2. AAA visual upgrade

2026-12-24, upgraded with `gemini-4-neon` (`xhigh`).

> ok now improve all graphics fidelity, models, animation. object counts, ultra high detail at AAA studio quality use Astra6.3 high or neon ex high, or other hi media model

### 3. ComfyUI HQ model & texture pass

2026-12-29, upgraded with `gemini-helium` (`high`), ComfyUI (`Comfy-Org/Z-Image-Turbo`, Apache-2.0), `microsoft/TRELLIS.2-4B` (MIT), and headless Blender 5.2.1 LTS.

> Do a super hq model and texture pass with  comfy on aegis game and video/intro.

The prompts are word for word as they were typed.

## Run it

From the root of the repo:

```bash
pnpm install
pnpm dev        # http://127.0.0.1:5188, with the multiplayer hub on the same port
```

The [main README](../../README.md#controls) has the controls, wildlife, settings and multiplayer. [ARCHITECTURE.md](ARCHITECTURE.md) says where things go, how to add to them and how the trailer is filmed, and the [game brief](design/game-brief.md) has the design.
