# Prism Overdrive: progress

**Intent:** a complete psychedelic hover racer with adaptive music & live looper, continuous fractal rifts across dimensions, kaleidoscopic craft splits, psychic offence/portal laws/retaliation/kinetic defence, and a persistent multi-phase Tour & Shop.
**State:** every system is playable, unit-tested, bot-tested, offline-audio-tested and browser-QA-verified on three circuits and any seed. Played by scripts and bots; not yet playtested by people on a hardware GPU.

## Stops that were not held

The plugin asks for a person's yes at four points. This was built asynchronously, so none of them has been confirmed by a human playtester yet.

| Stop | State |
| --- | --- |
| Grey box, shown to the user | **Not confirmed** |
| Fun check: three rounds, and a wish for a fourth | **Not done.** Only a person can pass it |
| Feel, shown to the user | **Not confirmed** |
| Lighting on boxes, shown to the user | **Not confirmed** |

The order of work was kept: shared packages (`@demos/audio`, `@demos/fractal`, `@demos/campaign`), rules, physics, rivals and bots came first and ran without a picture. There is no `?grey` view.

## Verified

- `pnpm check` (Biome lint `--error-on-warnings`, workspace `tsc --noEmit`, all unit tests across 8 packages — 60 `@demos/audio`, 12 `@demos/fractal`, 7 `@demos/campaign`, 205 `prism-overdrive`, plus core/testkit/aegis/helios — and production build) and `pnpm audit` (0 vulnerabilities) pass at the root.
- `pnpm --filter prism-overdrive qa` plays the production build in headless Chrome (`67/67` checks passing). Results are in `evidence.json`, frames in `qa/`. Covers real keyboard driving, drift, Overdrive, cameras, Effects Lab, Comfort presets, Help table (14 actions), quantised in-chord engine notes on the sequencer grid, live looper & ultra-bass drop, continuous fractal rift across dimensions (`fern` → `helix`), kaleidoscope craft split (`6` echoes), psychic push (`Q`), retaliation warning banner & kinetic fire (`F`) calming, portal missile (`E`) & following into a shifted mechanical law (`tube`), seamless Tour stage continuation (Stage 1 → Stage 2 with zero loading screen), between-phase Shop purchases (`missile`, `engine`) & reload persistence, all 3 circuits × 3 comfort presets (drift + Overdrive), lens sightline preservation, WCAG flicker bounds (`full: 0.058`, `balanced: 0.036`, `low: 0.0006`), exact GPU memory return across circuit changes & restarts, frame budget (`< 1 ms` script, `325` calls, `771k` triangles), phone layout, hand steering, clean console and zero external requests.
- `pnpm --filter prism-overdrive listen` (`18/18` checks passing, `listen.json`): offline 48 kHz Tone.js renders verify engine notes lock 100% to chord tones (`0 ms` off-grid, `inTune: 0.94..1.00`), clean silence on rests/pauses (`-63.5..-67.8 dB`), zero clipping (`0.80..0.93` peak), engine headroom in the band (`+4.6..+5.0 dB` overall, `+7.1..+8.6 dB` low end), ultra-bass drop lift (`+9.7..+10.6 dB` below 90 Hz), and player loop sitting cleanly under the band.
- `scripts/cut.mjs` smoke-tested with `canyon_drift` through `Tone.Offline` (`peak=0.9289`, `rms=-15 dB`, `master peak=0.7301`, `rms=-14.3 dB`); `media/` restored cleanly afterwards.
- `pnpm --filter prism-overdrive bots 40`, 120 worlds (360 races). Standing still never finishes, careful always does, and drifting + rifting (`greedy`) is always quicker:

| Circuit | Careful | Greedy | Greedy's place, on average | Greedy's wins |
| --- | --- | --- | --- | --- |
| Chromatic Canyon | 101.2 s | 89.0 s | 1.2 of 7 | 33 of 40 |
| Liquid Mirage | 107.7 s | 95.4 s | 1.2 of 7 | 37 of 40 |
| Astral Mobius | 131.8 s | 116.2 s | 1.2 of 7 | 35 of 40 |

- Hand steering was run with photographs of a hand played as a camera: upright, and tilted each way. QA runs it with a test card, and without a camera.

## Visual scorecard

Scored by the author from the frames in `qa/` and `media/`, on D20's 0 to 3 scale. Average 2.5, lowest 2.

| Category | Score | Why |
| --- | --- | --- |
| Silhouette and readability | 2 | Four hulls plus mirrored kaleidoscope echoes with main hull centered and gauge-lit; enraged rivals glow crimson and scale up. Exhaust can still crowd a tight pack |
| World and environment depth | 3 | Three base worlds plus 6 fractal dimensions (`Fern`, `Helix Deep`, `Ember Mandala`, `Tidal Mind`, `Coral Infinity`, `Amber Lattice`) behind a jagged screen-space tear |
| Lighting and shadows | 2 | Sky, sun, reflections and craft headlamps agree across both circuit and rift roads. No shadow maps |
| Materials and surface response | 3 | Oil film, lacquer, cut glass, rift grid/tube/gravity-well deck shaders and three themed portal shaders |
| Colour and composition | 3 | Planned Munsell harmonies that shift across laps and dimensions, over a dark readable deck |
| Animation and motion | 3 | Everything pulses to the beat; kaleidoscope wings step on beats and lean with steering/throttle/brake |
| VFX and impact feedback | 3 | Trails, shockwaves, shards, hurled rivals, portals, kinetic bolts, wrath darts and lens agree on what happened |
| UI and HUD cohesion | 2 | One voice across title, HUD, looper, mind meter, retaliation alert banner, results and Shop |
| Camera and framing | 2 | The centre stays clear; tube-wrap interpolation is seamless without snap |
| Technical and performance health | 2 | Clean console, exact memory return across restarts and rifts, `< 1 ms` script/frame. Real GPUs unmeasured |

## Decisions

- **Reusable packages first:** `@demos/audio` (seeded music, quantised engine part, tuned actions, live looper, build/drop), `@demos/fractal` (infinite layered fractal zoom TS + NaN-safe GLSL + pooled `Chunks<T>`), and `@demos/campaign` (pure multi-phase/stage/shop state) all stay free of Three.js and DOM so Isle of Aegis, Helios Drift and future games can adopt them directly.
- **One chart (`Surface` / `Course`):** Rifts overlay curvature-bounded quintic offsets, rolls, strewn things and mechanical laws directly onto the chart and land smoothly back onto the circuit, so Rapier physics, Yuka pilots, standings and laps keep working seamlessly through rifts and stage advances.
- **Clean screen-space tear (`TORN` / `WOVEN`):** Base circuit materials discard inside the tear aperture and `RiftRoad` materials discard outside, hiding `scenery.base` completely once covered; `RiftRoad` clamps its ring-buffer draw groups strictly inside `[first, course.made]` so the extending ribbon never jumps back onto the base track.
- **One engine voice, never stacked:** Kaleidoscope echoes share the player craft's geometry and materials (`makeEcho()`) with zero extra GPU allocations and zero extra engine audio voices; `choir` gently lifts the existing `EnginePart`'s upper harmonic layer.
- **Psychic offence vs kinetic defence:** Mind powers (`Q` push, `E` portal missile) fizzle against enraged returning rivals, whose incoming attacks are telegraphed by a high-contrast HUD alert and audio cue and countered with kinetic fire (`F`) or a boosted ram.
- **Strict persistence:** Settings, best-lap ghosts and Tour state (phase, stage, purse, shop flag, upgrade levels) are validated through strict Zod schemas on read and discarded cleanly if corrupted.
- **Security & privacy:** Loopback `127.0.0.1` servers, `default-src 'self'` CSP, `textContent`-only DOM writes, opt-in local-only webcam steering, zero external network requests.

## Known limits

- No real hardware GPU has been profiled on this branch; SwiftShader software WebGL was used for QA. Resolution and AA drop automatically when frames run long.
- Nobody has listened to the music or new combat/rift SFX by ear; audio was verified via `listen.mjs` offline spectrum/timing/clipping checks and unit tests.
- Handling, rival wrath balance, portal law feel and Tour/Shop pricing were tuned by arithmetic, unit tests and bots, and need human playtesting.
- Hand steering needs trying with a real hand across a full Tour/combat run.
- `media/prism-overdrive-intro.mp4` and `media/prism-overdrive-poster.png` still hold the earlier RTX 4090 footage (pre-fractal-rift/split/combat/tour); run `pnpm --filter prism-overdrive film` on a GPU machine to re-record with the new features.
- Keys cannot be rebound yet.
- The root `build` ships only the flagship (`aegis-island`), so this game is not on a hosted build yet.

## Next

- Three rounds of human playtesting (free race + full Phase 1 → Shop → Phase 2 Tour), listening by ear to the band, looper, drops and combat SFX.
- Profile rift & kaleidoscope split rendering on a laptop with integrated graphics and re-film `media/prism-overdrive-intro.mp4` on an RTX GPU.
- Wire `@demos/audio`, `@demos/fractal`, and `@demos/campaign` into Isle of Aegis and Helios Drift in separate PRs.
- Rebindable keys, on the pattern Isle of Aegis uses.
