# Quiet Hours

A low-key charcoal, cotton-paper, and watercolour branching narrative game set in **Saltmere**, a foggy coastal town where people's unspoken coping mechanisms have quietly become the literal physics of the streets.

You play as **Mara**, a late-shift municipal clerk returning home to settle the town's quiet debts, mend (or leave behind) fractured relationships, and confront burnout, dissociation, unspoken family grief, and recovery across **5 Acts**, **19 tactile surreal mechanics**, and **4 distinct endings**.

## Initial Prompt

Made verbatim from Andrew's brief (2026-12-28):

> Another game. Combine all of this into a mental health related game woven together with a branching storyline. Distinct low-key visual style adapting to gameplay. Deep story.

## Intro Film (`zoto` Render Placeholder)

> **Intro MP4 Status — Pending `zoto` Render**
>
> A 1080p60 intro film capturing Saltmere's shifting Munsell watercolour atmosphere across all four emotional states (`overbooked`, `dissociated`, `unspoken_storm`, `grounded`) and Mara's five-act journey will be rendered on `zoto` and committed to `games/quiet-hours/media/quiet-hours-intro.mp4` (poster: `games/quiet-hours/media/quiet-hours-poster.png`).
>
> Once rendered, add the video entry to `games/quiet-hours/d20-game.json` and embed it here:
>
> ```markdown
> <video src="media/quiet-hours-intro.mp4" poster="media/quiet-hours-poster.png" controls playsinline width="100%"></video>
> ```

## Five Acts, Nineteen Mechanics, Four Endings

Every mechanic in **Quiet Hours** is a lived psychological verb inside Mara's story rather than a standalone minigame. Persistent narrative memory flags (`truthsSpoken`, `debtsSettled`, `halvesReunited`, `hoursBorrowed`, `roomsRemembered`, `npcMemories`) ripple forward into later dialogue, street geometry, and four genuinely distinct endings: **The Honest Morning**, **The Borrowed Loop**, **The Quiet Fracture**, and **The Shared Harbour**.

| Act | District | Theme | Playable Mechanics |
| --- | --- | --- | --- |
| **Act I** | The Overbooked District | Burnout, Masking & Over-Commitment | 1. Booked Floor · 2. Split Shift · 3. The Drifting Stop · 4. Choir of Machines |
| **Act II** | The Misread Terrace | Miscommunication, Identity & Family Avoidance | 5. Misheard Street · 6. Wrong Lyric Weather · 7. Peeled Number · 8. One Digit · 9. The Missing Stair |
| **Act III** | The Fogged Exchange | Dissociation, Hypervigilance & Memory | 10. Switchboard City · 11. You Are the Smell · 12. Ink Ground · 13. Symmetry Thief |
| **Act IV** | The Salt Flats & Harbour | Grief, Scarcity & Attention | 14. Salt and Silence · 15. Echo Cartographer · 16. Tide Ledger · 17. The Unreliable Lighthouse |
| **Act V** | The Quiet Orbit | Grounding, Repair & Branching Resolution | 18. Borrowed Hours · 19. Local Gravity Garden |

## Screenshots (Ultra Renderer · 1280×800 WebGL)

| Act I · Booked Floor (Overbooked) | Act III · Switchboard City (Drifting) |
| --- | --- |
| ![Booked Floor](artifacts/media/act1-booked-floor.png) | ![Switchboard City](artifacts/media/act2-switchboard-city.png) |

| Act IV · Unreliable Lighthouse (Fresnel Beam) | Act V · Borrowed Hours (Nora Remembers Rewinds) |
| --- | --- |
| ![Unreliable Lighthouse](artifacts/media/act3-unreliable-lighthouse.png) | ![Borrowed Hours](artifacts/media/act5-borrowed-hours.png) |

Full line-by-line editorial transcript: [DIALOGUE_SCRIPT.md](DIALOGUE_SCRIPT.md).

## Adaptive Low-Key Visual & Audio Direction

- **Custom 60 fps WebGL Cotton-Paper & Munsell Gouache Renderer + Charcoal Ink Canvas:** Continuous emotional-state interpolation across four Munsell-harmonized atmospheres:
  - *Overbooked / Burnout:* Graphite + cool slate (`5PB`), tight vignette, dry ink jitter, metronomic escapement ticks & muffled print-press pulse.
  - *Dissociated / Drift:* Washed sea-fog (`5BG`), softened paper edges, dissolving silhouettes, sparse bowed-glass harmonics.
  - *Unspoken Tension / Storm:* Deep iron-indigo & muted ochre (`5YR`) rain washes, split mirror reflections, low reed/cello swells.
  - *Grounded / Connection:* Warm sunlit parchment, sage (`5GY`) & terracotta gouache blooms radiating along drawn ink lines, felt-piano motifs & coastal breeze foley.
- **Zero TTS & Zero Stable Audio 3:** All music and tactile foley (charcoal paper brush, analog patch-cord clicks, distant foghorn, rain on glass, clock rewinds, felt-piano notes) are synthesized procedurally via Web Audio API.

## Controls

| Action | Keyboard | Pointer / Touch |
| --- | --- | --- |
| Move / drift / walk charcoal / sweep beam | `WASD` or Arrow keys | Click or drag directly inside the scene canvas |
| Primary scene verb (reserve, toggle lyric, shout, rewind, place body) | `Space` or `Enter` | Click scene targets or on-screen action buttons |
| Switch active half / mode / jack / tool | `Tab` or `Q` / `E` | Click directly on targets or mode pills |
| Branching dialogue & stance choices | `1` – `4` | Click choice cards |
| Branching Memory Journal | `J` | Journal button in top bar |
| Chapter & Act Map (replay any scene) | `C` | Chapters button in top bar |
| Mute / Unmute Audio | `M` | Audio toggle in top bar |
| High-Contrast Ink Mode | `H` | Settings drawer (`Esc`) |
| Settings, Accessibility & Save Controls | `Esc` | Settings button in top bar |

## Accessibility

- **Dyslexia-Friendly Typography** toggle (open letter spacing, increased line height, clean geometric sans fallback).
- **High-Contrast Ink** toggle (deepened charcoal lines, crisp paper contrast, boosted HUD readability).
- **Reduced Motion** support (respects `prefers-reduced-motion: reduce` automatically and toggles manually; dampens ink jitter, fog drift, and wash movement).
- **Full keyboard + pointer support** across all 19 scenes, Journal, Chapter Map, and dialogs.
- **Local Save & Strict Validation:** Progress persists automatically to `localStorage` behind strict Zod schemas; corrupted storage is discarded cleanly without breaking boot.

## Run & Verify

Run from the root of `zotoio/D20-games`:

```bash
pnpm install
pnpm --filter quiet-hours dev                                 # http://127.0.0.1:5206
pnpm --filter quiet-hours build && pnpm --filter quiet-hours start  # http://127.0.0.1:5207
pnpm --filter quiet-hours test                                # Unit tests (all 19 mechanics, flags, 4 endings, layers)
pnpm --filter quiet-hours bots                                # Headless deterministic 4-ending playthrough verification
pnpm --filter quiet-hours qa                                  # Playwright WebGL QA & screenshot capture (run build first)
```

See [SPEC.md](SPEC.md) for the complete D20 inception specification, narrative bible, branching state graph, and Munsell palette tables.
