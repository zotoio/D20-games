---
id: "defd056"
title: "Aegis skiff runtime mix must not stack same-source loops"
description: "Isle of Aegis skiff recordings can be intact while the runtime graph destroys them by stacking same-source layers, extra water/hull/burble beds, and a 1.65 kHz grit EQ. Play two RPM bands with one load state, one water layer, unique concurrent sources, and a low-mid body shelf."
type: "learning"
strength: 1
created: 2026-12-29
modified: 2026-12-29
source: "aegis-skiff-runtime-mix"
tags: [aegis-island, skiff, audio, runtime-mix]
---

# Aegis skiff runtime mix

The skiff CC0 loops can correlate above 0.98 with their Freesound sources and still fail a listening check. The failure is in `games/aegis-island/src/audio/vehicle-audio.ts`, not in the files.

`LoopPair` is already one looping `AudioBufferSourceNode`. The seam crossfade is baked into each file. The phasing came from concurrent layers cut from the same recording at different rates and offsets: 451400, 177702, and the bow-wave source 360631 used by both `skiff_cavitation` and `water_spray`.

Runtime rules that keep the recordings audible:

- Two adjacent RPM bands, with on-load and off-load crossfaded from one load value.
- One water layer (`skiff_cavitation`). Do not also play `water_spray`, hull, burble, or wind on the skiff.
- No two layers that can be audible together may share a Freesound source.
- Engine EQ is a 240 Hz low shelf. Do not add the old +5.2 dB peak at 1.65 kHz.
- Boost uses the low Khivus hovercraft loop at rate 0.94, plus the water layer. Do not pitch the boost layer up.
- Collision adds a second low `crash_thump` and a short `water_spray` splash.

Diagnostic: `games/aegis-island/docs/qa/skiff-isolate.mp3` is raw `skiff_rpm_3_on`, the runtime engine bus with only band 3 held at 3100 RPM, then the full drive mix at that RPM. Band-3 isolate versus the raw file correlated at 0.9922 after the mix fix.
