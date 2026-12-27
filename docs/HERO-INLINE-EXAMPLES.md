# Hero early examples: inline, not tabs

## Decision (2026-12-27)

Show all early example games **inline after the hero intro**, with **videos up front**, instead of a tab switcher that reveals one preview at a time. Stats, the hardware/intent callout, and the featured tool pills sit **below** the example row.

- **Desktop:** three cards side by side when width allows.
- **Mobile:** stack the same cards vertically in a compact layout.
- **Links:** keep Play (opens the game) and Prompts & Video (jumps to `#game-<slug>` in the detailed examples section).
- **Performance:** posters load eagerly for the first card and lazily for the rest; hero `<video>` elements use `preload="none"` and only set `src` when the visitor presses play. Only one video plays at a time (shared controller with the examples theater).

Do not reintroduce hero tabs without revisiting this decision. Keep this change scoped to `apps/landing` hero layout so it stays easy to rebase against other landing-page PRs (starter prompts, hardware copy, per-game showcase pages).
