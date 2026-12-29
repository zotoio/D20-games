# Facetfall

Play: [facetfall.d20.zoto.io/play/](https://facetfall.d20.zoto.io/play/)

**Build mode: Fast Track.** Owner directed Fast Track (single agent straight to high quality). The Open Game Studio classifier scored the brief **3/18** (`0–4` → Fast Track; drivers: adaptive soundtrack, short campaign, browser+mobile). Fast Track skips separate grey-box stages, not release gates.

## Owner's brief

> i want tetris, but inside a cube, so there are potentially 6 different tetris games going at once that have affinity and are designed and surfaced in a way that makes this complex task seem not overwhelming, challenging, but doable. the user has to work hard, but feel like a genius doing it and looking back at what they did. 6 tetris games is impossible in classical terms, so invent gameplay mechanics and arc that make this possible.

## Gameplay video

Live 1920×1080 60 fps capture on RTX 4090, about 36 seconds, with the adaptive soundtrack and physical land, rotate, push, and clear sounds. The cube wakes across chapters, a shard is pushed across an edge, affinity light fires, then a ring clear and the cube clear.

<video src="media/facetfall-gameplay.mp4" poster="media/facetfall-gameplay-poster.png" controls playsinline width="100%"></video>

[Watch gameplay MP4](media/facetfall-gameplay.mp4)

Portrait phone cut, 1080×1920 and about 36 seconds, recorded in Pixel emulation:

<video src="media/facetfall-gameplay-portrait.mp4" poster="media/facetfall-gameplay-portrait-poster.png" controls playsinline width="360"></video>

[Watch portrait MP4](media/facetfall-gameplay-portrait.mp4)

## Intro video

Cinematic intro, 1920×1080, 36 s, stereo score, no HUD.

<video src="media/facetfall-intro.mp4" poster="media/facetfall-poster.png" controls playsinline width="100%"></video>

[![Watch the Facetfall intro](media/facetfall-poster.png)](media/facetfall-intro.mp4)

[Watch MP4](media/facetfall-intro.mp4)

## What you play

Facetfall is an original falling-shard puzzle. Crystal shards drop on the **lit focus face** of a glass cube. The other unlocked faces sit in **stasis** at about 10% speed, each with a pressure ring. Rotate the cube to change focus. Later chapters add edge crossing, affinity light, ring clears, and a six-face cube clear.

This is not a Tetris product: original shard names, crystal facets, cube board, UI, and sound.

## How six wells stay doable

- One face is lit and runs at full speed. The rest crawl, so you can glance, not panic.
- An unfolded cube net shows every face and a pressure bar. Tap a face to focus it.
- Each face has its own colour, motif, signature shard, and audio voice.
- A ghost shard shows the landing, and the next shard is previewed.
- Warnings fire before a face tops out. Ring and cube windows stay visible.
- Affinity clears unlock in chapter 4: they slow neighbours, lower a packed row, or gift a helpful shard.
- Chapters unlock faces one by one, with a show-how the first time a mechanic appears. Help stays on `H` / `?`.

## Controls

| Input | Action |
| --- | --- |
| A D / arrows, swipe or drag on the well | Move shard by cells |
| W / Z / tap on the well | Rotate shard |
| S / down, drag down on the well | Soft drop |
| Space, swipe down on the well | Hard drop |
| J L I K, swipe outside the well, two-finger swipe | Rotate cube |
| U O, flick the shard off the well edge, ⇤ ⇥ buttons | Push across an edge |
| H / ? | Help |
| Esc / P | Pause |

## Run

```bash
pnpm --filter facetfall dev    # http://127.0.0.1:5214
pnpm --filter facetfall test    # unit tests plus iPhone/Pixel touch suite
pnpm --filter facetfall qa
```

Adaptive quality uses `@demos/quality` (capability tiers, governor, manual override). Ultra targets 60 fps on capable GPUs. Phones keep the starting glass tier and lock a steady 40 or 30 fps before any quality drop. Auto still drops resolution and effects on iGPU laptops when the frame budget slips.

## QA matrix

| Surface | Viewport | Quality | Result |
| --- | --- | --- | --- |
| Desktop Ultra | 1280×720 | Ultra (`gpu-ultra`, RTX 4090) | 60 fps, p90 16.7 ms |
| iGPU laptop | 1920×1080 and 3840×2160 | Low (`qaGpu=Intel UHD Graphics 630`) | 60 fps, p90 16.7 ms |
| Phone portrait | 390×844 | Mobile | locked 30 or 40 fps, starting tier held |
| Phone landscape | 844×390 | Mobile | locked 30 or 40 fps, cube-forward layout |

Evidence: `docs/qa/`, `docs/qa/facetfall-play.mp4`, and `artifacts/qa/matrix/`.
