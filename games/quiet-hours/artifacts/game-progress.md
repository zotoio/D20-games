# Quiet Hours — Production Progress & Decisions

## Architecture Decisions
- **Custom WebGL + Charcoal Ink Canvas Hybrid:** Built a dedicated WebGL shader layer (`src/render/paper-gl.ts`) for warm cotton-paper fibres, emotional-state Munsell gouache blooms, rain washes, and vignette, paired with a tactile 2D charcoal ink & interactive scene canvas (`src/render/ink-canvas.ts`). This gives a genuinely distinct low-key illustrated aesthetic at locked 60 fps with zero extra npm dependencies and clean `dispose()` lifecycle tracking.
- **Zero New External Dependencies:** Reuses `@demos/core` (`Munsell`, `SeededRng`, `FixedLoop`, `Emitter`, `table`), `@demos/showcase-ui`, `@demos/testkit`, `zod`, and `@fontsource/*` already in `pnpm-workspace.yaml`, keeping `pnpm audit` at 0 vulnerabilities.
- **19 Deterministic Playable Mechanics:** Every mechanic lives in pure TypeScript under `src/world/mechanics/` with a typed `Record<MechanicId, MechanicFactory>` registry, zero DOM/WebGL imports, fixed 1/60s simulation step, and full keyboard + pointer interaction.
- **Procedural WebAudio Only:** Pure Web Audio API synthesis (`src/audio/`) for all four emotional soundscapes and tactile foley — strictly zero Stable Audio 3 and zero TTS/spoken voiceover.
- **`zoto` Intro MP4 Placeholder:** Documented clearly in `games/quiet-hours/README.md` awaiting GPU render pass on `zoto`.
