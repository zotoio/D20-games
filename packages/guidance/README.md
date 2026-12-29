# @demos/guidance

Shared, game-agnostic onboarding, contextual **SHOW-HOW** tutorials, input-device glyph detection, struggle re-offer nudges, and an always-available **Help Codex** for D20 browser games.

- Plain TypeScript + DOM + CSS custom properties (works with Three.js or 2D Canvas).
- Zero new third-party dependencies (reuses `zod` from the workspace catalog for strict `localStorage` validation).
- Zero `innerHTML` / `outerHTML` / `document.write` — safe under strict self-only CSP.
- Strip-only TypeScript compatible (`.ts` imports, no enums, no parameter properties).

## Core API

| Export | Purpose |
| --- | --- |
| `defineMechanic(def)` | Validates and freezes a mechanic descriptor (`id`, `title`, `verb`, `steps`, optional `unlockedWhen`, `triggerWhen`, `struggleWhen`, `pictogram`, `controls`, `stageTag`, `lockedHint`). |
| `GuidanceDirector<Ctx>` | Pure state machine tracking `locked → unlocked → active → mastered` (plus `skipped`) per mechanic, persisted per game under `d20.guidance.<gameId>.v1` with strict Zod validation. Triggers one show-how at a time, advances mini-steps on real player actions/events, supports `skip()` / `replay(id)`, and gently re-offers on struggle (repeated failures or idle). |
| `GuidanceCoachView<Ctx>` | Non-blocking interactive signpost showing the current mini-step, animated SVG pictogram, live device glyph, step pips, Skip button, optional HUD highlight pulse, and gentle struggle re-offer chip. |
| `HelpCodex<Ctx>` | Always-available dialog + integrated `>= 44×44px` safe-area-aware launcher button. Toggle via icon, `H`, `?`, `F1`, or Gamepad `Select`. Reliably dismisses on tap outside, `X`, `Esc`, or the same key; never intercepts input once closed. Lists unlocked mechanics with animated pictograms, device controls, and **Replay tutorial**; locked mechanics render as silhouettes. Pauses gameplay via `onOpenChange`. |
| `InputDeviceDetector` | Detects `keyboard`, `touch`, and `gamepad` from real browser events and resolves matching glyphs via `resolveGlyph(glyph, device)`. |
| `createPictogram(kind, locked)` | Builds pure SVG animated pictograms (paused under `prefers-reduced-motion`). |

## Quick Start

```ts
import {
  defineMechanic,
  GuidanceCoachView,
  GuidanceDirector,
  HelpCodex,
} from "@demos/guidance";
import "@demos/guidance/styles.css";

interface MyCtx {
  brushed: number;
  hasTool: boolean;
}

const MECHANICS = [
  defineMechanic<MyCtx>({
    id: "brush",
    title: "Brush Wool",
    verb: "Brush",
    pictogram: "brush",
    controls: { keyboard: "B / Right-Click", touch: "Tap or BRUSH", gamepad: "X" },
    steps: [
      {
        glyph: { keyboard: "B", touch: "BRUSH", gamepad: "X" },
        line: "Brush a cow to part her fringe.",
        highlight: { kind: "world", target: "nearest_cow" },
        completeOnEvent: "brush",
      },
    ],
  }),
];

const director = new GuidanceDirector<MyCtx>({
  gameId: "highland-fury",
  mechanics: MECHANICS,
  onChange: (ev) => {
    if (ev.reason === "master") console.log("Mastered!", ev.mechanic?.id);
  },
});

const coach = new GuidanceCoachView(director, { container: uiRoot });
const codex = new HelpCodex(director, {
  container: uiRoot,
  onOpenChange: (open) => setPaused(open),
});

// In your loop / event dispatch:
director.update(ctx, dt, isPaused);
director.notify({ type: "brush" }, ctx);
codex.pollGamepad();
```

## Theme Tokens

Override any `--gd-*` CSS custom property to match a game's visual identity (no generic boxy chrome):

| Token | Default | Purpose |
| --- | --- | --- |
| `--gd-surface` | `#231d17` | Card / signpost background |
| `--gd-surface-alt` | `#2f271f` | Entry / pictogram backing |
| `--gd-ink` | `#f4ecdd` | Primary text |
| `--gd-muted` | `#c9bca5` | Secondary text |
| `--gd-accent` | `#c96830` | Primary verb / active accent |
| `--gd-accent-2` | `#e6c25b` | Titles, glyphs, highlight ring |
| `--gd-success` | `#7eb55e` | Mastered state & completed pips |
| `--gd-danger` | `#d95540` | Hazard & boss accents |
| `--gd-border` | `rgba(230,194,91,0.45)` | Outer card rim |
| `--gd-stitch` | `rgba(244,236,221,0.32)` | Dashed seam / divider border |
| `--gd-radius` | `14px` | Corner radius |
| `--gd-font-display` | `system-ui` | Headings |
| `--gd-font-body` | `system-ui` | Body copy |
| `--gd-font-mono` | `ui-monospace` | Key glyphs & badges |
| `--gd-launcher-top` | `max(60px, calc(env(safe-area-inset-top) + 48px))` | Help button vertical offset |
| `--gd-launcher-left` | `max(12px, env(safe-area-inset-left))` | Help button horizontal offset |
| `--gd-coach-bottom` | `max(108px, calc(env(safe-area-inset-bottom) + 98px))` | Active signpost offset |

## Accessibility & Dismissal Contract

- Launcher and Close `X` buttons are `>= 44×44px` with `touch-action: manipulation` and safe-area offsets.
- Codex uses `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, focus trap on `Tab`, and focus restoration on close.
- Dismissal always works via tap outside, `X`, `Escape`, or the same key (`H` / `?` / `F1`).
- Closed overlays enforce `hidden` (`display: none !important; pointer-events: none !important;`).
- Respects `prefers-reduced-motion` and provides persisted `A- / A / A+` text-scale toggles (`data-gd-scale`).
