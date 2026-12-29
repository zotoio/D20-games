# Quiet Hours

A low-key charcoal, cotton-paper, and watercolour branching narrative game set in **Saltmere**, a foggy coastal town where people's unspoken coping mechanisms have quietly become the literal physics of the streets.

You play as **Mara**, a late-shift municipal clerk returning home to settle the town's quiet debts, mend (or leave behind) fractured relationships, and confront burnout, dissociation, unspoken family grief, and recovery across **5 Acts**, **19 tactile surreal mechanics**, and **4 distinct endings**.

## Initial Prompt

Made verbatim from Andrew's brief (2026-12-28):

> Another game. Combine all of this into a mental health related game woven together with a branching storyline. Distinct low-key visual style adapting to gameplay. Deep story.

## Intro Film

A 20-second 1920×1080, 60 fps hand-inked charcoal and gouache intro, rendered on `zoto`. It moves from the fogged Harbour Diner through Salt Terrace and the lighthouse beam, then the backward pocket watch and rooftop gravity garden, and opens into a warm Saltmere harbour dawn.

Closing line, from about 18.6 s: *Morning comes in over Saltmere, and the harbour is still here.*

The score is synthesized felt piano, coastal surf and rain, a foghorn drone, a reverse watch tick, and a warm fifth at dawn. No spoken voice.

<video src="media/quiet-hours-intro.mp4" poster="media/quiet-hours-poster.png" controls playsinline width="100%"></video>

## Cohesive Redesign (Minimal Text, Animated World, Clear Objectives)

Quiet Hours uses **one unifying verb loop** across all 19 chapters: guide **Mara** and her brass lantern through foggy Saltmere, follow the golden dotted path and first-use ghost-hand gesture hint to the glowing everyday object, touch/click/drag to mend or make room for it, watch the chapter's lantern light up with a celebratory animation and organic felt-piano chord flourish, and pick a short icon-pill stance to step forward.

- **19-Lantern Journey Rope:** A subtle top rope groups all 19 chapters into Acts I–V; each lantern glows warm amber or sea-glass as you progress and pulses on your current stop (click any lantern to open the Chapter Map).
- **Graphical, Minimal Default Text:** Default `Text Density: Minimal` displays only a short Act + chapter title, a compact icon goal chip (e.g., `○ Clear 3 tables · 1/3` → `✦ Room to breathe`), and short pill choices. Optional `Balanced` and `Full` modes in Settings reveal the full literary prose, dialogue transcript, and meter threads from `src/narrative/`.
- **Animated, Relatable Cast & Props:** Hand-inked charcoal-and-gouache **Mara** (idle breathing, blink, scarf sway, lantern glow, walk, reach, celebratory jump), townsfolk silhouettes (**Nora**, **Tomas**, **Mrs. Hale**, **Hector**, **Elinor**, **Calum**), harbour cat, wet dog, steaming tea cups & brass kettle, swaying washing line, bus stop shelter, coastal houses, bobbing wooden boats, brass pocket watch, door key, paper moth, and winter thyme.
- **Organic Completion Flourish:** Every chapter completion triggers a golden ring burst, character celebration, and an ascending felt-piano & chime flourish (respecting exact `0.0` true silence when muted or `Ambient intensity = 0`).
- **Gentle Ending Showcase:** Minimal ending screen presents the dawn harbour scene (Mara, Nora, tea cups, cat, drifting boat, floating lantern), one closing line, four icon-stat medallions, and an expandable **Read letter** toggle for the full epilogue paragraphs.

## Five Acts, Nineteen Mechanics, Four Endings

Every mechanic in **Quiet Hours** is a variation of the same hopeful core loop inside Mara's story rather than a standalone minigame. Persistent narrative memory flags (`truthsSpoken`, `debtsSettled`, `halvesReunited`, `hoursBorrowed`, `roomsRemembered`, `npcMemories`) ripple forward into later dialogue, street geometry, and four genuinely distinct endings: **The Honest Morning**, **The Borrowed Loop**, **The Quiet Fracture**, and **The Shared Harbour**.

| Act | Hopeful Frame | District & Theme | Playable Mechanics |
| --- | --- | --- | --- |
| **Act I** | **Carry Less** | The Overbooked District — Burnout, Masking & Over-Commitment | 1. Booked Floor (clear 3 tables) · 2. Split Shift (merge or finish 2 rooms) · 3. The Drifting Stop (set bus to 22:10) · 4. Choir of Machines (tap 6 beats) |
| **Act II** | **Say It Plain** | The Misread Terrace — Miscommunication, Identity & Family Avoidance | 5. Misheard Street (flip 3 signs) · 6. Wrong Lyric Weather (shift 3 clouds) · 7. Peeled Number (return brass 14) · 8. One Digit (roll to 4162) · 9. The Missing Stair (creak step 4) |
| **Act III** | **Find Your Shape** | The Fogged Exchange — Dissociation, Hypervigilance & Memory | 10. Switchboard City (match 4 cords) · 11. You Are the Smell (drift to window) · 12. Ink Ground (draw floor right) · 13. Symmetry Thief (lift 2 reflections) |
| **Act IV** | **Keep What Matters** | The Salt Flats & Harbour — Grief, Scarcity & Attention | 14. Salt and Silence (grow 3 reeds right) · 15. Echo Cartographer (light 3 cairns) · 16. Tide Ledger (lower 3 red tallies) · 17. The Unreliable Lighthouse (light ferry home) |
| **Act V** | **Come Home** | The Quiet Orbit — Grounding, Repair & Branching Resolution | 18. Borrowed Hours (speak 3 beats) · 19. Local Gravity Garden (place 3 orbits) |

## Screenshots (Ultra Renderer · 1920×1080 WebGL)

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
