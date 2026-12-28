# Main guide header overflow

## Decision (2026-12-28)

The sticky D20 guide header wraps onto additional rows when its contents do not fit. The brand keeps its full text, and navigation remains available at every width where it was originally shown.

The main guide and the individual game landing pages load `packages/showcase-ui/src/styles/showcase.css`. `apps/landing/src/styles/main.css` is an unused copy; keep the two consistent when changing these rules. Regression tests in `apps/landing/tests/landing.test.ts` check both files.

Preserve the existing layout choices elsewhere: three games inline after the intro with videos first, individual game landing pages, intent-based starter prompts, and optional local hardware wording.

### Breakpoints

| Viewport width | Header contents |
| --- | --- |
| Above 1120 px | Brand, section navigation and per-game launch links |
| 761–1120 px | Brand and section navigation |
| 760 px and below | Brand |

Page grids also change at 1120 px and below, as they did originally. Keep that breakpoint for those grids.

### Verification

Check the built page in a browser from 320 to 1920 px, including 768, 800, 810, 900, 901, 1120, 1121, 1152, 1184, 1240 and 1241 px. The header should contain every visible link and the full brand without overlapping or horizontal overflow.
