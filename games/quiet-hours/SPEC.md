# Quiet Hours — Full D20 Inception Specification

## 1. Premise & Tone

**Title:** Quiet Hours  
**Setting:** **Saltmere**, a foggy coastal municipality of slate roofs, salt flats, terraced houses, an old coastal switchboard, and an overbooked harbour diner.  
**Protagonist:** **Mara Solis**, a late-shift municipal clerk returning to Saltmere after seven years of answering everyone else's emergencies while deferring her own grief after her father's passing and her estrangement from her sister **Nora**.  
**Tone:** Grounded, literary, understated, warm without sentimentality, and never preachy. No clinical jargon lectures, no moralizing pop-ups, and no binary "good/bad" guilt meters. Every surreal physical law in Saltmere is an honest metaphor for how people survive when talking feels too costly.

## 2. Core Cast & Recurring NPC Memories

NPCs remember what Mara did in earlier acts — and uniquely, in Act V (**Borrowed Hours**), NPCs remember when Mara rewinds time.

- **Mara Solis** (protagonist; may split into **Voice-Mara** and **Hands-Mara** in Act I if the schedule clash is left open).
- **Nora Solis** (Mara's younger sister at No. 14/15 Salt Terrace; guarded, wry, exhausted from holding the family house alone).
- **Tomas Brenner** (night proprietor of The Harbour Diner; keeps the floor solid only by filling every table).
- **Elinor Vane** (retired switchboard operator at the Coastal Exchange; speaks in half-connected lines).
- **Old Calum** (ferryman and tide-ledger keeper on the salt flats; counts every boat owed back to the bay).
- **The Choir Foreman (Hector)** (night printworks lead; believes a missed beat means the building collapses).

## 3. Persistent Narrative State Graph

All state lives in a pure deterministic `NarrativeState` validated by strict Zod schemas on save/load:

| Flag / Field | Type | Gameplay & Story Role |
| --- | --- | --- |
| `truthsSpoken` | `number` | Incremented when Mara chooses candour over comforting fictions (diner floor, bus board, terrace lyrics, stair admission, lighthouse honesty). |
| `debtsSettled` | `number` | Incremented when Mara balances ledgers, reconciles swapped households, pays the Tide Ledger honestly, or refuses to borrow extra time. |
| `halvesReunited` | `boolean` | `true` if Mara resolves the Split Shift schedule clash (or later heals it in Act V); `false` leaves Voice-Mara & Hands-Mara acting independently in later acts. |
| `hoursBorrowed` | `number` | Minutes/hours spent rewinding conversations in Borrowed Hours or leaning on temporal shortcuts; increases loop gravity toward *The Borrowed Loop*. |
| `roomsRemembered` | `string[]` | Specific hidden or avoided spaces Mara chose to enter (`attic_landing`, `fathers_study`, `nora_kitchen`, `flooded_cellar`, `harbour_room`). |
| `npcMemories` | `Record<string, NpcMemoryEntry[]>` | Per-NPC record of Mara's choices AND rewind counts (`rewindsWitnessed`), changing dialogue lines and ending epilogues. |
| `emotionalState` | `"overbooked" \| "dissociated" \| "unspoken_storm" \| "grounded"` | Continuously computed from recent scene outcomes + act context; drives the Munsell shader, ink jitter, and procedural WebAudio arrangement. |
| `sceneOutcomes` | `Record<MechanicId, SceneOutcomeRecord>` | Stores each of the 19 scenes' completion stance (`honest`, `avoidant`, `split`, `reconciled`) so the Chapter Map & Branching Memory Journal show the exact story tree. |

## 4. Five Acts & All 19 Tactile Mechanics

### Act I — The Overbooked District (Burnout, Masking & Over-Commitment)
1. **`booked_floor` — Booked Floor:** 4×3 dining floor grid at The Harbour Diner. Floor tiles hold weight only while reserved. Clicking/toggling reservations drops unbooked tables and patrons into misty air below while relieving Mara's burnout pressure. Decide whether to leave honest open gaps (`honest`) or cram every hour solid (`avoidant`).
2. **`split_shift` — Split Shift:** Mara is double-booked at 21:00. Control both **Voice-Mara** (persuades the clerk / speaks to Tomas) and **Hands-Mara** (repairs the jammed radiator / opens the ledger safe). Either cancel the conflicting shift to reunite (`halvesReunited = true`) or complete both rooms separately and carry the split into later acts (`halvesReunited = false`).
3. **`drifting_stop` — The Drifting Stop:** Bus Stop 7 physically slides along Harbour Road toward whatever departure time is printed on the municipal board. Correct the board's honest schedule (`truthsSpoken++`) to anchor the shelter at the kerb, or leave the comforting early time up and let the stop wander into Mrs. Hale's hydrangea garden.
4. **`choir_of_machines` — Choir of Machines:** Four-lane night printworks rhythm conductor (Press, Folder, Guillotine, Ink Roller). Hitting beats keeps the press steady; **missed beats are never fail-states** — each miss sprouts an unexpected brass/reed/bell counter-instrument that alters the factory's song until the piece finishes or the floorboards loosen.

### Act II — The Misread Terrace (Miscommunication, Identity & Family Avoidance)
5. **`misheard_street` — Misheard Street:** Salt Terrace obeys the half-remembered coastal ballad. Toggle between the **Misheard Lyric** ("hold the lantern by the pier") and the **Real Lyric** ("leave the ledger on the stair") to physically morph streetlamps, doorways, and Nora's posture while both versions contest the street.
6. **`wrong_lyric_weather` — Wrong Lyric Weather:** Three terrace chorus lines govern barometer, wind, and rain wash intensity. Correct the verses to calm the iron-indigo squall into clear air, or intentionally teach a darker mishearing to flood the lower lane and float the locked cellar key up to the street.
7. **`peeled_number` — Peeled Number:** Peel brass door numerals (`14`, `15`, `16`) off terraced doors and swap them. Swapping `14` and `15` swaps the Solis house's interior, unspoken family debts, and dinner table with the neighbour's quiet flat; decide whether to return the brass to its rightful door (`debtsSettled++`) or keep the borrowed peace.
8. **`one_digit` — One Digit:** Edit a single digit of Salt Terrace's 4-digit municipal postcode (`4182`) to shift the family house closer to Nora's bakery or farther from the cliff. Warning: setting the wrong coastal digit (`4189` / `4180`) tilts the terrace ledge toward the tide, requiring a steadying correction or accepting the sea's claim.
9. **`missing_stair` — The Missing Stair:** Play *as* the gap on the fourth step of the Solis staircase. Family members who know the house step gracefully over you; visiting strangers tumble through. Shift your creak/presence to choose who finally looks down and drops into the forgotten attic room (`roomsRemembered.push("attic_landing")`).

### Act III — The Fogged Exchange (Dissociation, Hypervigilance & Memory)
10. **`switchboard_city` — Switchboard City:** Analog 4×4 patchboard at the Coastal Exchange. Plugging cord pairs connects phone lines and mutates buildings outside the fogged window in real time (Bakery ↔ Clinic, Harbour ↔ Home, Stranger ↔ Neighbour). Restore honest lines or build a protective detour.
11. **`you_are_the_smell` — You Are the Smell:** Disembodied scent-drift on coastal wind ribbons. Ride air currents, cling to wool coats or a wet sheepdog to slip under closed windows, stay clear of rain showers that dissolve your trail, and reach Nora's closed kitchen (`roomsRemembered.push("nora_kitchen")`) without facing the front door.
12. **`ink_ground` — Ink Ground:** The municipal archive exists only where Mara draws charcoal linework. Walking lays solid graphite floor; erasing opens quiet passages through interior walls while pale void-moths nibble unmarked margins. Draw a deliberate bridge to Father's study (`roomsRemembered.push("fathers_study")`).
13. **`symmetry_thief` — Symmetry Thief:** Harbour reflection mirror puzzle. Reach across the waterline to steal a reflection (a lamp, a bridge pier, a boat's hull) from the water's side to alter physics on the dry quay. Every theft leaves a permanent ragged blank on one half of the memory — choose which half you are willing to give up.

### Act IV — The Salt Flats & Harbour (Grief, Scarcity & Attention)
14. **`salt_and_silence` — Salt and Silence:** Cross the salt flats carrying a finite well of vocal noise (100 units). Speaking spends noise; leftover echoes soak into damp sand to sprout listening salt-reeds — spend too loudly and the Quiet-Drinker wakes from the brine. Ration your voice to reach Old Calum's boathouse.
15. **`echo_cartographer` — Echo Cartographer:** Darkened sea-caves beneath Saltmere Head. Trigger acoustic shouts (`Space`/click) to paint charcoal contour walls from returning sound waves while evading silent echo-hunters drawn toward your freshest shout rings. Map three cairns to find the drowned skiff.
16. **`tide_ledger` — Tide Ledger:** Double-entry coastal account with the bay. Harvest fish, salt, and salvage against what the sea actually owes Saltmere. Taking beyond balance writes red-ochre debt that returns immediately as storm surge, missing boats, and rising harbour prices. Balance the ledger (`debtsSettled++`) or carry the deficit ashore.
17. **`unreliable_lighthouse` — The Unreliable Lighthouse:** Sweep the lantern beam across thick harbour fog. Vessels exist only while illuminated; unlit hulls fade back into mist. Either guide one stranded ferry safely all the way to the pier, or widen the focus to hold all three vessels real at once for fragile, exhausting seconds.

### Act V — The Quiet Orbit (Grounding, Repair & Branching Resolution)
18. **`borrowed_hours` — Borrowed Hours:** A pivotal kitchen conversation with Nora about Father's final winter and why Mara left. Mara carries a pocket watch of borrowable minutes (`hoursBorrowed`). At any point, rewind the beat to try a different answer — **Nora remembers every rewind** (`npcMemories.nora.rewindsWitnessed++`), commenting on the déjà vu and shifting her replies so no second attempt ever plays identically!
19. **`local_gravity_garden` — Local Gravity Garden:** Saltmere's rooftop clay planetoid. Place beach stones, rainwater drops, and winter thyme seeds into steady Kepler-inspired orbits around the warm roof lantern. Rushed or overcrowded placements spiral into the central wick; establishing 3–4 sustainable orbits harvests the final constellation and resolves Mara's ending.

All dialogue, scene prose, reactive character exchanges, *Borrowed Hours* rewind callouts, journal lines, and endings live cleanly in `src/narrative/` and are exported verbatim to [DIALOGUE_SCRIPT.md](DIALOGUE_SCRIPT.md) for line-by-line editorial review.

## 5. Four Distinct Endings

Ending resolution inspects the full accumulated narrative state after Scene 19 (`local_gravity_garden`):

1. **The Shared Harbour (`shared_harbour`):** Reached when `truthsSpoken >= 7`, `debtsSettled >= 5`, `halvesReunited === true`, `hoursBorrowed <= 2`, and `roomsRemembered.length >= 2` with stable garden orbits. Mara stays on honest terms; Nora opens the terrace shutters; the town's physics quiet down without erasing what happened.
2. **The Honest Morning (`honest_morning`):** Reached when `truthsSpoken >= 5` and Mara resolves the garden sustainably without needing perfection (`hoursBorrowed <= 3`). Mara doesn't fix all of Saltmere overnight, but stops pretending the floor is solid where it isn't — leaving the town or returning on clear, bounded hours.
3. **The Borrowed Loop (`borrowed_loop`):** Reached when `hoursBorrowed >= 4` (or Mara rewinds Nora repeatedly while avoiding settled debts). The rooftop watch ticks backward to 21:00; Mara wakes at the Harbour Diner with warm tea and everyone's déjà vu intact — safe, rehearsed, and circular.
4. **The Quiet Fracture (`quiet_fracture`):** Reached when `halvesReunited === false` or `truthsSpoken < 5` with unresolved debts/avoidance. Voice-Mara stays politely at the municipal desk while Hands-Mara packs a bag for the ferry; Saltmere keeps its drifting bus stops and peeled doors, tender and unmended.

## 6. Munsell Adaptive Palette Specification

All colours derive from `@demos/core`'s `munsell()` / `mixMunsell()` / `toHex()` / `toRgba()` helpers so shifts between emotional states stay harmonious and low-key:

| Emotional State | Paper Ground | Primary Ink | Accent Wash | Secondary Wash | Vignette / Rain |
| --- | --- | --- | --- | --- | --- |
| `overbooked` | `5Y 9.0/1.0` | `5PB 2.0/1.2` | `5PB 4.5/5.0` | `N 5.2/` | Tight cool slate vignette, 1.4 px dry graphite jitter |
| `dissociated` | `5BG 8.8/0.9` | `5BG 2.6/1.4` | `5BG 5.8/4.2` | `5B 6.8/2.8` | Softened paper edge bloom, drifting sea-fog veil |
| `unspoken_storm` | `2.5Y 8.3/1.1` | `5PB 1.8/1.6` | `5YR 5.4/6.2` | `5PB 3.4/4.2` | Diagonal iron-indigo & muted ochre rain wash + mirror split |
| `grounded` | `10YR 9.2/1.4` | `5YR 2.2/1.0` | `5GY 5.8/4.6` | `2.5YR 5.8/5.6` | Warm sunlit parchment glow, sage & terracotta ink blooms |

High-Contrast Ink mode boosts ink value contrast (`N 1.0/` ink on `5Y 9.6/0.5` ground, WCAG AAA > 12:1).

## 7. Audio Specification (Zero TTS, Zero Stable Audio 3)

Procedural WebAudio synthesis only (`src/audio/`):
- **Ambient Beds (crossfaded over 1.6 s on emotional state change):**
  - `overbooked`: 84 BPM muted wooden escapement tick + low 65 Hz filtered press pulse.
  - `dissociated`: Sparse bowed-glass sine harmonics (D4, A4, E5, F#5) + pink-noise coastal fog breath.
  - `unspoken_storm`: Low reed/cello fifth drone (C2, G2, Eb3) + raindrop bandpass grain.
  - `grounded`: Warm felt-piano dorian intervals (D3, A3, C4, E4, F#4) + gentle harbour breeze.
- **Tactile Foley:** Charcoal brush stroke, brass numeral clink, switchboard plug snap, distant foghorn (92 Hz brassy triangle), pocket-watch rewind ratchet, tide splash, orbit harmonic bell.

## 8. Architecture & Quality Gates

- Strict downward layers: `content -> narrative -> world -> render/audio/game -> ui -> app -> qa -> main.ts`.
- Fixed 1/60 s simulation step (`FixedLoop`), deterministic `SeededRng` in `content/world/game`, zero `Math.random` in rules.
- GPU resource tracking & `dispose()` in `PaperGlRenderer`, verified leak-free across scene transitions and restarts.
- Strict CSP (`default-src 'self'`, zero external requests), `textContent`-only DOM construction (zero `innerHTML`), Zod-validated `localStorage`.
- Verification gates: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm --filter quiet-hours bots`, `pnpm build`, `pnpm --filter quiet-hours qa`, `pnpm scan:public`, `pnpm audit` (0 vulnerabilities).
