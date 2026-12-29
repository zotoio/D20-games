---
id: "defd056"
title: "Aegis skiff runtime mix must not stack same-source loops"
description: "Isle of Aegis skiff RPM changes fail when bands are pitch-shifted toward game RPM. Play one on-load band and one off-load band at recorded pitch, clamp rate to 0.91-1.09, smooth RPM and rate over 200 ms, and keep boost at or below recorded pitch with a sub-4 kHz lowpass."
type: "learning"
strength: 2
created: 2026-12-29
modified: 2026-12-29
source: "aegis-skiff-runtime-mix"
tags: [aegis-island, skiff, audio, runtime-mix]
---

# Aegis skiff runtime mix

The skiff CC0 loops can correlate above 0.98 with their Freesound sources and still fail a listening check. The failure is in `games/aegis-island/src/audio/vehicle-audio.ts`, not in the files.

`LoopPair` is already one looping `AudioBufferSourceNode`. The seam crossfade is baked into each file. Steady playback can sound like the raw recording while RPM changes still buzz if each band is driven to the old ±15% clamp.

Runtime rules that keep the recordings audible:

- On-load bands are cuts from one recording (Freesound 637202). Off-load bands are cuts from a different recording (637203). Play only one band from each bank. A handoff fades the old band out before the next one rises.
- Hold each skiff band at recorded pitch. Do not map game RPM onto playbackRate: the recordings span a narrow pitch range, so that mapping sat on the 0.91-1.09 clamp. Smooth the RPM used for band choice and playbackRate with a 200 ms time constant. Do not use the rover ±15% crossfade for the skiff.
- Coast uses the off-load bank at or below recorded pitch, low-passed and quieter, plus the burble loop from a third recording.
- Boost holds the boost loop at rate 0.96, keeps the engine band at or below recorded pitch, adds a low hull wash, and keeps the lowpass under about 4 kHz. Do not raise playbackRate on boost.
- Collision is a hull thud plus a water splash. Do not fire the car-crash layers or a noise burst on the skiff.
- Engine EQ is a 240 Hz low shelf. Do not add the old +5.2 dB peak at 1.65 kHz.

Diagnostic: `games/aegis-island/docs/qa/skiff-isolate.mp3` compares raw band 3 with the isolated runtime bus. `games/aegis-island/docs/qa/skiff-rev.mp3` is a dry 10 s idle-max-idle rev for pitch-shift artifacts.
