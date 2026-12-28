# Beach Cows — Game Progress

## Current Stage
**Stage 2 (Playable Grey Box) — Complete, paused at `user-greybox-stop` checkpoint for Andrew's playtest.**

## Decisions Made
- Built in `games/beach-cows` inside `zotoio/D20-games`, reusing `@demos/core`, `@demos/audio`, `@demos/showcase-ui`, and `@demos/testkit` with zero new third-party dependencies.
- Pure Three.js-free, DOM-free fixed-step (`1/60 s`) seeded simulation driving 3 cows (`Buttercup`, `Clover`, `Barnaby`), 3 food types (`seaweed`, `hay`, `grass`), cyclic tide washes, seagulls, defensive cow gull-chases, and 2 competing rival farmers (`Rival Jed`, `Rival Mae`) with stylized non-graphic telegraphed shotguns.
- **First-person camera** (Andrew: "Let's change it to be first person") with pointer-lock mouse look, WASD relative movement, click-drag/edge-turn fallback, crosshair, FP hands, billboarded cow bars/names, and floating shotgun warn markers.
- **Seaside Fair narrative**: playable farmyard → path → beach intro (~60–90s); beach objectives (8 feeds, ≥2 per cow, beat rivals); farm truck + open north gate escort win; Golden Bell ending; lose reasons for tide deadline / hearts / wandered cows.
- Adaptive soundtrack covers intro + contest via `@demos/audio` + Tone.js.
- 40-seed D20 bot gates pass with `skipIntro: true` beach contest harness (`careful` 40/40, `greedy` 40/40 with higher risk hits/scores where expected).
- Strictly deferred Stages 3–8 until after Andrew's playtest.

## Checkpoints
- Stage 1 (Pitch & Inception): **Approved** (2026-12-28)
- Stage 2 (Grey box): **Built & Verified** (first-person + intro + Golden Bell) — waiting at `user-greybox-stop` for Andrew to play
- Stage 3 (Fun check): **Not done** (user-only sign-off)
- Stages 4–8 (Feel, Lighting, World Art, VFX/Audio Polish, Playtest & `zoto` Intro MP4): **Pending** (deferred until after playtest)
