# Main guide header overflow

## Decision (2026-12-28)

The sticky D20 guide header (`apps/landing`) must not overflow horizontally at common mid widths, including the reported viewports **768**, **810**, and **1152** px.

Preserve the existing layout choices elsewhere: three games inline after the intro with videos first, individual game landing pages, intent-based starter prompts, and optional local hardware wording.

### Breakpoints

| Max width | Header chrome |
| --- | --- |
| `> 1240px` | Brand + primary nav + per-game launch pills |
| `≤ 1240px` | Brand + primary nav (launch pills hidden) |
| `≤ 900px` | Brand only (primary nav hidden) |

Earlier values (`1120` / `760`) left brand+nav(+pills) wider than the container at 768 / 810 / 1152. Brand text may ellipsize under pressure; do not reintroduce nowrap launch pills below 1240 without measuring those three widths again.
