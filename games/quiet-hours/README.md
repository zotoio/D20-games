# Quiet Hours

A realtime **3D first-person charcoal-on-cotton-paper** branching narrative game set in **Saltmere**, an Escheresque foggy coastal town where people's unspoken coping mechanisms have quietly become the literal physics of the streets.

You step into **Mara's** shoes carrying a swinging brass lantern and a charcoal sketching pencil, settling the town's quiet debts, mending (or leaving behind) fractured relationships, and confronting burnout, dissociation, unspoken family grief, and recovery across **5 Acts**, **19 tactile 3D chapters**, and **4 distinct endings**.

## Initial Prompt

Made verbatim from Andrew's brief (2026-12-28):

> Another game. Combine all of this into a mental health related game woven together with a branching storyline. Distinct low-key visual style adapting to gameplay. Deep story.

Additional requirement from Andrew (2026-12-29, 12:54 PM AEDT):

> Each stage in game must be clear as to why the mechanic was chosen, and what it is trying to say with user.

## Intro Film

A 24-second 1920×1080, 60 fps realtime **3D first-person charcoal-on-cotton-paper** intro film (H.264 MP4, AAC stereo), rendered on this machine's RTX 4090. It opens on blank cotton paper as charcoal lines sketch the Harbour Diner into existence, ignites the golden ember ribbon toward the glowing booths into a completion bloom, cuts mid-draw through four distinct coastal chapters (Misheard Street, Switchboard City, The Unreliable Lighthouse, and the rooftop Local Gravity Garden), and closes on the Saltmere jetty harbour drawing itself beneath the charcoal title wordmark.

The adaptive soundtrack is synthesized strictly from Quiet Hours' own procedural WebAudio palettes, impulse responses, and organic foley recipes (felt piano, cello, bowed glass, coastal breeze, wordless ghostly choir mist, willow-charcoal grain, paper flutter, switchboard clicks, distant foghorn, and sea pebbles) — zero spoken voice/TTS, zero Stable Audio 3 — mastered to −16 LUFS integrated with true peaks below −1 dBFS.

<video src="media/quiet-hours-intro.mp4" poster="media/quiet-hours-poster.png" controls playsinline width="100%"></video>

## True First-Person Camera Arc & Distinct Environments

Mara is **always in true 3D first-person** carrying her caged brass lantern and cedar charcoal holder (`src/content/camera-arc.ts`). Instead of dropping out of first-person or reusing one plaza, each chapter mounts its own **distinct authored 3D coastal environment** (`src/render/environments.ts`) and shifts eye-height, lean-in, and pitch organically:

| Stage / Act | FP Camera Profile | Hands (`fpPresence`) | Authored Environment(s) |
| --- | --- | --- | --- |
| **Title & Ending** | `fp_standing` (jetty dawn outlook) | `0.78` | Weathered timber harbour jetty overlooking misty bay & distant headland lighthouse. |
| **Act I · Carry Less** | `fp_intimate` / `fp_standing` | `0.96–1.0` | **Harbour Diner interior** (arched rainy windows, bistro tables & bentwood chairs), foggy **Cliffside Bus Lay-by**, vaulted **Printworks Hall**. |
| **Act II · Say It Plain** | `fp_lookup` / `fp_standing` / `fp_intimate` | `0.92–1.0` | Cobblestone **Coastal Terrace Lane** (shuttered cottages, kerbs, iron streetlamps), narrow timber **Stairwell Hall**. |
| **Act III · Find Your Shape** | `fp_intimate` / `fp_overlook` | `0.92–1.0` | Panelled oak **Switchboard Exchange Office**, damp **Wet Alley**, infinite drafting-paper **Ink Archive**, flooded **Mirror Quay**. |
| **Act IV · Keep What Matters** | `fp_standing` / `fp_overlook` | `0.92–0.96` | Cracked **Salt Flat**, vaulted basalt **Sea Cave**, timber **Warehouse Jetty**, open-sea **Headland Lighthouse** (rock island & boats floating on water). |
| **Act V · Ch. 18 (Borrowed Hours)** | `fp_seated` (eye-level across table) | `0.90` | Evening **Cottage Kitchen Interior** (hearth, copper pots, dusk window, oak table across from Nora). |
| **Act V · Ch. 19 (Local Gravity Garden)** | `fp_overlook` (dawn terrace rail) | `0.92` | Coastal **Rooftop Garden** (stone parapet, terracotta herb planters, timber pergola over dawn sea). |

## 3D Charcoal Pipeline & Particle Guidance

Every scene renders through a **2-pass WebGL NPR charcoal-on-cotton-paper pipeline** (`src/render/charcoal-post.ts` + `src/render/shaders.ts`):

- **Wobbly Sobel Charcoal Edges + Double-Stroke Contour:** Depth and view-space normal buffers feed jittered edge detection with animated 5–6 fps hand-ink boil (dampened under Reduced Motion), producing bold primary outlines plus faint ghost contours.
- **Lighting-Driven 4-Layer Cross-Hatching:** Luminance drives directional willow-charcoal hatching broken by cold-press Arches cotton paper tooth and subtle graphite smudge, while preserving warm amber lantern light, lit windows, and completion bloom.
- **3-Stage Animated Draw-On Reveal:** Entering each chapter (and walking forward toward distant geometry) sketches bare paper with dark construction edges first → sweeps diagonal graphite hatching across faces → settles soft Munsell gouache wash.
- **Mara's Sculpted First-Person Rig (`src/render/fp-rig.ts`):** Contoured wool coat sleeves with turned cuffs, rust knit scarf fold, sculpted palms/thumbs/curled fingers gripping a 6-strut vintage brass lantern (with flickering teardrop flame) and a cedar charcoal holder with brass ferrule.
- **Unmistakable Particle Guidance Stream (`src/render/particles.ts`):** Dense sweeping amber embers, charcoal dust motes, and curved guidance ribbons arch straight from Mara's foreground lantern into a swirling double-helix vortex at the active 3D goal.
- **Emotional Clarity Without Heavy Text:** Default `Text Density: Minimal` displays only the tiny top Act/chapter title, the 19-lantern rope, a compact goal chip, uncluttered single-word/short hand-inked plaques (zero `? TAP` clutter), and **one short charcoal-drawn insight line** after chapter completion. Switching `Text Density` to `Balanced` or `Full` (or opening the **Memory Ledger / Journal**) reveals each chapter's full mental-health context (`experience`, `whyMechanic`, `hopefulMessage`).
- **Full Touch & Desktop Parity:** WASD/Arrow movement + drag-to-look + click/Space-to-interact on desktop; transparent feathered-charcoal virtual thumbstick + drag-to-look + exact 3D raycast tap-to-interact on mobile (`390×780` portrait & `780×390` landscape).

### Live 3D First-Person Capture

<video src="artifacts/media/quiet-hours-3d-fp.mp4" poster="artifacts/media/act1-booked-floor.png" controls playsinline width="100%"></video>

## Five Acts, Nineteen Chapters — Emotional Meaning & 3D Interactions

Every chapter's mechanic embodies a real everyday mental-health experience defined in `src/content/meanings.ts` (`CHAPTER_MEANINGS`), with visual **before → coping → after** contrast built into the 3D sketch and one short charcoal-drawn line after completion:

| # | Act | Chapter | 3D Interaction | Everyday Experience | Why This Mechanic | Hopeful Message | Completion Line |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | I | **Booked Floor** | Tap crowded café tables to cancel & clear space | An over-full schedule leaving no room to rest | Crowded café tables physically press inward around you; clearing reservations opens breathing space. | Leaving blank hours is not failure — it is how you stay here. | *Empty chairs let you breathe.* |
| 2 | I | **Split Shift** | Touch either lit room half or ring the central merge arch | Masking and splitting yourself to survive conflicting roles | Two separate doorways pull apart while you try to stand in both at once; merging restores wholeness. | You do not have to be two different people to be welcome. | *One coat fits both rooms.* |
| 3 | I | **The Drifting Stop** | Anchor the bus shelter at `22:10` / dial the pocket watch | Moving the goalposts on yourself until nothing feels on time | The bus stop literally slides away from its true kerb until anchored back to reality (`22:10`). | Honest timing is kinder than chasing a stop that keeps moving. | *The honest hour stands still.* |
| 4 | I | **Choir of Machines** | Tap the 4 brass print drums in rhythm | Perfectionism drowning out the softer human rhythm underneath | Rigid print drums hammer strict time; touching them welcomes unexpected harmonic voices into the beat. | Even imperfect, stray notes belong in the song. | *Stray notes still make harmony.* |
| 5 | II | **Misheard Street** | Tap each crooked hanging sign on the 3 cottages | Assumptions and misheard stories twisting how we see people | Three leaning street signs carry garbled words; flipping each straightens the house beneath it. | Checking what was actually said clears the fog between us. | *Plain words steady the street.* |
| 6 | II | **Wrong Lyric Weather** | Tap each storm cloud to cycle its weather toward clear | Rumination turning a small misunderstanding into a storm | Each misread cloud literally rains on the lane beneath; shifting the clouds calms the flood. | Naming the real lyric softens the weather inside the room. | *Clear words quiet the rain.* |
| 7 | II | **Peeled Number** | Peel the misplaced brass `14` and return it to its door | Losing track of where you actually belong during family upheaval | A brass house number is stuck on the wrong cottage; peeling and returning `14` restores home. | What is true about where you come from stays yours. | *Home wears its own number.* |
| 8 | II | **One Digit** | Tap top/bottom of brass tumbler wheels to dial `4162` | A tiny unspoken detail quietly sending your whole life off course | Four brass tumbler wheels hold one wrong digit; turning that single dial steers home safely inland. | You rarely need to rebuild everything — one honest turn helps. | *One honest turn steers home.* |
| 9 | II | **The Missing Stair** | Touch cracked step `4` directly to let it creak aloud | Everyone tiptoeing around a known hurt instead of naming it | Step `4` creaks silently while everyone jumps over it; stepping on it aloud lets Nora see it too. | Shared truth is steadier than a quiet hazard nobody names. | *Named hazards lose their power.* |
| 10 | III | **Switchboard City** | Plug glowing upper jacks directly to matching sockets | Dissociation and emotional detours keeping feelings disconnected | Patch cords cross into wrong sockets; plugging top jacks straight to their true matches restores signal. | Feelings calm down when they reach the right listener. | *Straight lines carry warmth again.* |
| 11 | III | **You Are the Smell** | Guide the scent wisp past rain toward the steaming kitchen window | Feeling invisible, like a trace drifting outside everyone's life | You move as a fading scent wisp past rain toward a warm kitchen; staying close to warmth brings you inside. | You still leave warmth behind — you belong inside out of the rain. | *You belong inside the warmth.* |
| 12 | III | **Ink Ground** | Sketch flagstones across the void (use eraser cube if needed) | Feeling groundless and having to sketch safety one step at a time | There is no floor until you draw flagstones across the void and clear the blocking walls. | Steady ground grows beneath you one small stroke at a time. | *One stroke builds solid ground.* |
| 13 | III | **Symmetry Thief** | Lift lamp, footbridge, or mooring post from the water mirror | Protecting appearances at the cost of something real beneath | The calm water holds intact reflections while the dry quay is blank; lifting reflections trades perfection for use. | Real bridges matter more than spotless reflections. | *Real bridges beat spotless mirrors.* |
| 14 | IV | **Salt and Silence** | Tap ahead to grow golden reeds across the salt pan | Hoarding scarce energy and choosing carefully where to spend your voice | Each quiet word grows one golden reed across the salt flat; measured steps carry you across without emptying out. | Saving your strength makes your voice steady when it counts. | *Quiet words still cross salt.* |
| 15 | IV | **Echo Cartographer** | Tap to emit chalk echo rings & light 3 shrouded cairns | Finding bearings in grief or numbness by listening for what answers back | Dark sea-cave cairns only appear when your echo rings strike them, turning emptiness into a map. | Sending out a small sound helps you find what is still standing. | *Echoes reveal the solid ground.* |
| 16 | IV | **Tide Ledger** | Tap the minus peg on each red tally rack to lower debt | Carrying invisible guilt and feeling endlessly in emotional debt | Heavy red tally crates weigh the sea tide upward; returning units calms the rising water. | Debts shrink when you look at them honestly instead of hiding them. | *Balanced ledgers calm the tide.* |
| 17 | IV | **The Unreliable Lighthouse** | Aim beam toward ferries or tap brass `Steady Beam` lens lever | Trying to watch out for everyone at once until your light flickers out | Widening the lens strains the lamp across three boats; focusing a steady beam brings one ferry safely home. | A steady narrow beam saves more than a frantic blinding sweep. | *One steady beam is enough.* |
| 18 | V | **Borrowed Hours** | Pick plain honesty, guarded words, or rewind 15 minutes | Replaying hard conversations in your head wishing for a safer take | Rewinding the pocket watch pulls back 15 minutes — but Nora remembers every take; staying present heals. | Staying for an imperfect moment is braver than endlessly editing it. | *Staying present heals more than rewinds.* |
| 19 | V | **Local Gravity Garden** | Pick stone, rain, or thyme bowls and tap orbit rings | Recovery: building small daily habits that keep you gently anchored | Stones, rain, and thyme fall away until placed into steady orbits around your own warm lantern. | Care takes practice, and small steady orbits hold a whole dawn. | *Small steady orbits hold dawn.* |

Persistent narrative memory flags (`truthsSpoken`, `debtsSettled`, `halvesReunited`, `hoursBorrowed`, `roomsRemembered`, `npcMemories`) ripple forward across all 19 scenes into four distinct endings: **The Honest Morning**, **The Borrowed Loop**, **The Quiet Fracture**, and **The Shared Harbour**.

## Screenshots (Realtime 3D FP Charcoal · Ultra 1920×1080)

| Act I · Booked Floor (Overbooked) | Act III · Switchboard City (Drifting) |
| --- | --- |
| ![Booked Floor](artifacts/media/act1-booked-floor.png) | ![Switchboard City](artifacts/media/act2-switchboard-city.png) |

| Act IV · Unreliable Lighthouse (Fresnel Beam) | Act V · Borrowed Hours (Nora Remembers Rewinds) |
| --- | --- |
| ![Unreliable Lighthouse](artifacts/media/act3-unreliable-lighthouse.png) | ![Borrowed Hours](artifacts/media/act5-borrowed-hours.png) |

Full line-by-line editorial transcript: [DIALOGUE_SCRIPT.md](DIALOGUE_SCRIPT.md).

## Adaptive Low-Key Visual & Audio Direction

- **Munsell-Harmonized Atmospheres:** Continuous emotional interpolation across *Overbooked / Burnout* (`5PB` cool slate, tight vignette, ticking escapement), *Dissociated / Drift* (`5BG` sea-fog, bowed-glass harmonics), *Unspoken Tension / Storm* (iron-indigo & muted ochre rain, cello swells), and *Grounded / Connection* (warm sunlit parchment, sage & terracotta blooms, felt piano & coastal breeze).
- **Zero TTS & Zero Stable Audio 3:** All music and tactile foley (charcoal brush, patch-cord clicks, distant foghorn, rain on glass, watch rewinds, felt-piano notes) are synthesized procedurally via Web Audio API, with exact `0.0` true silence when muted or `Ambient intensity = 0`.

## Controls

| Action | Keyboard | Pointer / Touch |
| --- | --- | --- |
| Move through Saltmere | `WASD` or Arrow keys | Transparent feathered-charcoal virtual thumbstick (bottom-left) |
| Look around | Drag scene | Drag anywhere on scene (`>= 14px`) |
| Interact with 3D objects & Choice Plinths | `Space` or `Enter` (center reticle) | Tap / click directly on 3D object or plinth |
| Branching dialogue & stance choices | `1` – `4` | Tap plinth or pill choice |
| Branching Memory Ledger (Journal & chapter meanings) | `J` | Journal button |
| Chapter & Act Map (replay any scene) | `C` | Click any lantern on the top rope |
| How to Play (visual charcoal guide) | `H` or `?` | Corner `?` ember sigil (top-right) |
| Mute / Unmute Audio | `M` | Audio toggle in top bar |
| High-Contrast Ink Mode | `I` | Settings drawer (`Esc`) |
| Settings, Text Density & Accessibility | `Esc` | Settings button in top bar |

## Accessibility

- **Text Density Modes** (`Minimal` default / `Balanced` / `Full`) controlling how much prose and emotional reflection appears alongside the 3D scene.
- **Dyslexia-Friendly Typography**, **High-Contrast Ink**, and **Reduced Motion** (respects `prefers-reduced-motion: reduce` automatically and dampens ink boil, sway, and particles).
- **Local Save & Strict Validation:** Progress persists automatically to `localStorage` behind strict Zod schemas; corrupted storage is discarded cleanly without breaking boot.

## Run & Verify

Run from the root of `zotoio/D20-games`:

```bash
pnpm install
pnpm --filter quiet-hours dev                                     # http://127.0.0.1:5206
pnpm --filter quiet-hours build && pnpm --filter quiet-hours start # http://127.0.0.1:5207
pnpm --filter quiet-hours test                                    # Unit tests (all 19 mechanics, meanings, flags, 4 endings)
pnpm --filter quiet-hours bots                                    # Headless deterministic 4-ending playthrough verification
pnpm --filter quiet-hours qa                                      # Playwright 3D FP WebGL QA, touch raycast, perf & MP4 capture
```

See [SPEC.md](SPEC.md) for the complete D20 inception specification, narrative bible, branching state graph, and Munsell palette tables.
