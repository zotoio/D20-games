# Beach Cows — Game Progress

## Current Stage
**Stage 2 (Playable Grey Box) — Complete, paused at `user-greybox-stop` checkpoint for Andrew's playtest.**

## Decisions Made
- Built in `games/beach-cows` inside `zotoio/D20-games`, reusing `@demos/core`, `@demos/audio`, `@demos/showcase-ui`, and `@demos/testkit` with zero new third-party dependencies.
- Pure Three.js-free, DOM-free fixed-step (`1/60 s`) seeded simulation in `src/game/sim.ts` driving 3 cows (`Buttercup`, `Clover`, `Barnaby`), 3 food types (`seaweed`, `hay`, `grass`), cyclic tide washes, 3 swooping seagulls, defensive cow gull-chases, and 2 competing rival farmers (`Rival Jed`, `Rival Mae`) with stylized non-graphic telegraphed shotguns.
- Tuned shotgun telegraph (`1.05 s` total, `0.50 s` locked aim window, `0.26 rad` cone half-angle) after initial 40-seed bot run showed `careful` taking unavoidable hits; post-tuning 40-seed D20 bot check passes all 6 gates (`idle` 0/40 wins, `careful` 40/40 wins at 0.07 hits/run, `greedy` 38/40 wins with 614.7 mean score vs 366.3 careful and 2.05 hits/run).
- Wired a basic adaptive soundtrack using `@demos/audio` (`musicSeed`, `LiveSession`, `MusicalActionBus`, `LoopVoice`, `DropRig`) + Tone.js with mute toggle (`M`) and headless-safe unlock/dispose.
- Strictly deferred Stages 3–8 (fun check, game feel polish, lighting/reflections, detailed art, VFX, and `zoto`-rendered MP4 intro video) until after Andrew's playtest.

## Checkpoints
- Stage 1 (Pitch & Inception): **Approved** (2026-12-28)
- Stage 2 (Grey box): **Built & Verified** — waiting at `user-greybox-stop` for Andrew to play
- Stage 3 (Fun check): **Not done** (user-only sign-off)
- Stages 4–8 (Feel, Lighting, World Art, VFX/Audio Polish, Playtest & `zoto` Intro MP4): **Pending** (deferred until after playtest)
