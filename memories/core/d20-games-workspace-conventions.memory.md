---
id: "d20ws02"
title: "D20-games workspace, showcase, and hardware conventions"
description: "pnpm workspace catalog, strict layer stack per game, auto-discovered d20-game.json showcase manifests, intent-first starter prompts vs verbatim historical prompts, and optional local NVIDIA/Linux hardware."
type: "core"
strength: 1
created: 2026-12-28
modified: 2026-12-28
source: "d20-games-repo-setup"
tags: [d20-games, workspace, showcase, starter-prompts, hardware, security]
---

## Workspace & Architecture Rules

- Use `pnpm` (never `npm`) and pin every shared dependency once in `pnpm-workspace.yaml` `catalog` (or `catalog:post` where `postprocessing` requires `three ~0.187.0`); run `pnpm audit` when adding dependencies.
- Every game follows a strict downward-only import stack (`content -> world -> render/audio/net -> game -> ui -> app -> qa`) enforced by `tests/architecture.test.ts`.
- TypeScript must stay strip-only compatible (no parameter properties or enums; imports include `.ts`).
- `src/content` and `src/world` stay free of Three.js and the DOM; simulation uses a fixed 1/60 s step and `SeededRng` for world/loot.
- Promote reusable subsystems into `packages/*` (`core`, `audio`, `render`, `hosting`, `fractal`, `campaign`, `showcase-ui`, `testkit`) rather than duplicating them inside `games/*`.

## Showcase, Prompts, and Hardware Copy

- Adding a game via `pnpm new-game <slug> "<Title>"` and populating `games/<slug>/d20-game.json` auto-publishes it to `d20.zoto.io` and `<slug>.d20.zoto.io`.
- **Starter prompts** (`starterPrompts`) stay intent-first (game idea, mood, player experience, goals — no library shopping lists); **historical prompts** (`prompts`) are preserved verbatim (`docs/STARTER-PROMPTS.md`).
- Local **NVIDIA GPUs and Linux are optional** in user-facing copy (`docs/HARDWARE-EXPECTATIONS.md`).
- Run `pnpm check` (`lint`, `typecheck`, `test`, `build`, `scan:public`) before pushing; `pnpm scan:public` verifies zero secrets or private paths in built outputs.
