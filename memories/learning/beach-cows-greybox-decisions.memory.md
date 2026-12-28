---
id: "bchcw03"
title: "Beach Cows Stage 2 grey-box design and rival shotgun telegraph decisions"
description: "Key gameplay, audio, and Stage 2 stop-gate decisions for games/beach-cows: three beach cows, tide-driven seaweed risk/reward, seagull chasing, telegraphed non-graphic rival farmer shotguns, and deferred post-playtest polish."
type: "learning"
strength: 1
created: 2026-12-28
modified: 2026-12-28
source: "spec:20261228-beach-cows"
tags: [beach-cows, greybox, d20, audio, balance, rival-farmers]
---

## Core Loop & Grey-Box Decisions

- `games/beach-cows` uses one sunny beach arena divided into grassy dunes (`hay`, `grass`), dry sand, a surging wet tide strip (`seaweed`, higher value but washes away on high tide), and ocean surf.
- Three named cows (`Buttercup`, `Clover`, `Barnaby`) lose hunger over a 75 s shift, wander off at 0 hunger, and autonomously chase swooping seagulls to defend beach food (`+18` bonus).
- Two computer-controlled rival farmers (`Rival Jed`, `Rival Mae`) compete for food and cows while carrying stylized, non-graphic blocky shotguns.
- Every rival shotgun shot shows a clear ground warning cone (`1.05 s` track + `0.50 s` red lock-on) and musical warning cue before a short knockback blast puff, keeping the dodge readable and playful.
- The adaptive soundtrack reuses `@demos/audio` + Tone.js (no new dependencies) with a dedicated SFX `MembraneSynth` separate from the transport kick drum so rapid simulation stepping never collides with scheduled beats.

## Stop Gate & Deferred Work

- Execution stops after **Stage 2 (Playable Grey Box)** for Andrew's playtest (`user-greybox-stop`).
- Detailed 3D art, Stage 5 lighting/reflections, VFX polish, and the rendered MP4 showcase intro video are deferred until after playtest feedback.
