---
id: "bchcw03"
title: "Beach Cows Stage 2 grey-box design and rival shotgun telegraph decisions"
description: "Key gameplay, first-person, narrative, audio, and Stage 2 stop-gate decisions for games/beach-cows: Seaside Fair intro, Golden Bell gate win, telegraphed rival shotguns, and deferred post-playtest polish."
type: "learning"
strength: 1
created: 2026-12-28
modified: 2026-12-28
source: "spec:20261228-beach-cows"
tags: [beach-cows, greybox, d20, first-person, audio, balance, rival-farmers]
---

## Core Loop & Grey-Box Decisions

- `games/beach-cows` is **first-person** (pointer-lock mouse look + WASD; click-drag/edge-turn fallback) with a playable farmyard → path → beach intro leading into a Seaside Fair Golden Bell contest.
- Beach arena: grassy dunes (`hay`, `grass`), dry sand, surging wet tide strip (`seaweed`), ocean surf, fair sign, and a marked north exit gate (truck + banner when open).
- Win: 8 player feeds, ≥2 per cow, beat rival score, then escort ≥2 cows through the gate before the tide deadline. Ending vignette: Golden Bell + cow chasing a sneaky seagull.
- Rival farmers (`Rival Jed`, `Rival Mae`) telegraph non-graphic shotgun blasts with ground cones + floating SHOTGUN markers readable in FP.
- Adaptive soundtrack via `@demos/audio` + Tone.js covers intro and contest (no new dependencies).

## Stop Gate & Deferred Work

- Execution stops after **Stage 2 (Playable Grey Box)** for Andrew's playtest (`user-greybox-stop`).
- Detailed 3D art, Stage 5 lighting/reflections, VFX polish, and the rendered MP4 showcase intro video are deferred until after playtest feedback.
