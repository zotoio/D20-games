---
id: "defd056"
title: "Aegis skiff runtime mix must not stack same-source loops"
description: "Isle of Aegis skiff RPM bands each use a distinct CC0 recording. Crossfade adjacent bands with equal-power curves, mute any second loop from the same source, keep rates at recorded pitch within 0.91-1.09, fade water and boost layers over about 0.7-0.8 s, cap the skiff air low-pass without replacing the distance-dependent air cutoff, and shape boost with a leading low-mid swell, jet-boat whoosh, and hull wash while cutting 3-6 kHz."
type: "learning"
strength: 2
created: 2026-12-29
modified: 2026-12-29
source: "aegis-skiff-runtime-mix"
tags: [aegis-island, skiff, audio, runtime-mix]
---

# Aegis skiff runtime mix

The skiff CC0 loops can correlate above 0.98 with their Freesound sources and still fail a listening check. The failure is in `games/aegis-island/src/audio/vehicle-audio.ts`, not in the files.

`LoopPair` is already one looping `AudioBufferSourceNode`. The seam crossfade is baked into each file. Steady playback can sound recorded while RPM changes still buzz if adjacent bands are cuts from one take, or if a handoff steps from one band to the next.

Runtime rules that keep the recordings audible:

- Each on-load RPM band is a different CC0 outboard or boat recording. Adjacent bands crossfade with equal-power curves across the full span between centers. Do not use an exclusive handoff.
- Never play two loops from the same source at once. Off-load bands, burble, boost, and whoosh are chosen so a concurrent pair does not share a Freesound id; a runtime guard still drops the quieter twin.
- Hold each skiff band at recorded pitch. Clamp rate to 0.91-1.09. Smooth the RPM used for the crossfade with a 550 ms time constant so the idle-to-accel handoff and the boost RPM rise do not spike spectral flux or low-band energy. Do not use the rover ±15% pitch map for the skiff.
- Fade hull wash and cavitation in and out with a water envelope of about 0.8 s. Keep the incoming cavitation low-passed near 1.2 kHz until that fade is underway, so 3-6 kHz does not jump when the water layer enters.
- Low-pass the skiff engine bus near 3.8 kHz, and lower still on boost. Cut 3-6 kHz. There is no synth engine layer on the sample voice.
- Cap the skiff air low-pass at 4.2 kHz, or 2.8 kHz on boost, and keep `Math.min` with the distance-dependent `airCutoffHz`. Distant skiffs still darken and attenuate with `computeSpatialAttenuation`. Do not replace that cutoff with the local cap.
- Coast uses the off-load bank at or below recorded pitch, low-passed and quieter, plus the burble loop when that loop does not share a source with an audible band.
- Boost holds the boost loop at rate 0.96, keeps the engine band at or below recorded pitch, adds a low-mid swell, a low-passed jet-boat whoosh, and a hull wash. Ramp the boost level over about 800 ms and let the low-mid swell lead slightly, with the hull wash rising on the square of that swell so the first 250 ms stays a pre-swell. Do not jump the boost envelope on entry, and do not raise playbackRate on boost. Release boost and water layers with fades, not cuts.
- Collision is a hull thud plus a water splash. Do not fire the car-crash layers or a noise burst on the skiff.

Diagnostic: `games/aegis-island/docs/qa/skiff-isolate.mp3` compares raw band 3 with the isolated runtime bus. `games/aegis-island/docs/qa/skiff-rev.mp3` is a 20 s sweep through idle, accel, cruise, boost, and decel.
