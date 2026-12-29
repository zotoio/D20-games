# Facetfall

Play: [facetfall.d20.zoto.io/play/](https://facetfall.d20.zoto.io/play/)

**Build mode: Fast Track.** Owner directed Fast Track (single agent straight to high quality). The Open Game Studio classifier scored the brief **3/18** (`0–4` → Fast Track; drivers: adaptive soundtrack, short campaign, browser+mobile). Fast Track skips separate grey-box stages, not release gates.

## Owner's brief

> i want tetris, but inside a cube, so there are potentially 6 different tetris games going at once that have affinity and are designed and surfaced in a way that makes this complex task seem not overwhelming, challenging, but doable. the user has to work hard, but feel like a genius doing it and looking back at what they did. 6 tetris games is impossible in classical terms, so invent gameplay mechanics and arc that make this possible.

## Intro video

<video src="media/facetfall-intro.mp4" poster="media/facetfall-poster.png" controls playsinline width="100%"></video>

[![Watch the Facetfall intro](media/facetfall-poster.png)](media/facetfall-intro.mp4)

[Watch MP4](media/facetfall-intro.mp4)

## What you play

Facetfall is an original falling-shard puzzle. Crystal shards drop on the **lit focus face** of a glass cube. The other unlocked faces sit in **stasis** at about 10% speed, each with a pressure ring. Rotate the cube to change focus. Later chapters add edge crossing, affinity light, ring clears, and a six-face cube clear.

This is not a Tetris product: original shard names, palette, cube board, UI, and sound.

## How six wells stay doable

- One face is lit and runs at full speed. The rest crawl, so you can glance, not panic.
- An unfolded cube net shows every face and a pressure bar.
- Each face has its own colour, motif, and audio voice.
- Warnings fire before a face tops out.
- Affinity clears slow neighbours, lower a packed row, or gift a helpful shard.
- Chapters unlock faces one by one, with a show-how the first time a mechanic appears. Help stays on `H` / `?`.

## Controls

| Input | Action |
| --- | --- |
| A D / arrows, drag | Move shard |
| W / Z / tap | Rotate shard |
| S / down | Soft drop |
| Space | Hard drop |
| J L I K, swipe | Rotate cube |
| U O | Push across an edge |
| H / ? | Help |
| Esc / P | Pause |

## Run

```bash
pnpm --filter facetfall dev    # http://127.0.0.1:5214
pnpm --filter facetfall test
pnpm --filter facetfall qa
```

Adaptive quality uses `@demos/quality` (capability tiers, governor, manual override). Ultra targets 60 fps on capable GPUs; Auto drops resolution and effects on phones and iGPU laptops.

## QA matrix

| Surface | Viewport | Quality | Result |
| --- | --- | --- | --- |
| Desktop Ultra | 1280×720 | Ultra (`gpu-ultra`, RTX 4090) | 60 fps, cube readable, help works |
| iGPU laptop | 1920×1080 and 3840×2160 | Low (`qaGpu=Intel UHD Graphics 630`) | 60 fps fallback, all six faces drawn |
| Phone portrait | 390×844 | Mobile | 60 fps, touch pad, net, swipe-ready layout |
| Phone landscape | 844×390 | Mobile | 60 fps, coach beside the well, touch pad reachable |

Evidence: `artifacts/qa/` and `artifacts/qa/matrix/`.
