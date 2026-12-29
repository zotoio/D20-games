# Quiet Hours

A realtime **3D first-person charcoal-on-cotton-paper** branching narrative game set in **Saltmere**, an Escheresque foggy coastal town where people's unspoken coping mechanisms have quietly become the literal physics of the streets.

You step into **Mara's** shoes carrying a swinging brass lantern and a charcoal sketching pencil, settling the town's quiet debts, mending (or leaving behind) fractured relationships, and confronting burnout, dissociation, unspoken family grief, and recovery across **5 Acts**, **19 tactile 3D chapters**, and **4 distinct endings**.

## Initial Prompt

Made verbatim from Andrew's brief (2026-12-28):

> Another game. Combine all of this into a mental health related game woven together with a branching storyline. Distinct low-key visual style adapting to gameplay. Deep story.

Additional requirement from Andrew (2026-12-29, 12:54 PM AEDT):

> Each stage in game must be clear as to why the mechanic was chosen, and what it is trying to say with user.

## Intro Film

A 20-second 1920×1080, 60 fps hand-inked charcoal and gouache intro, rendered on `zoto`. It moves from the fogged Harbour Diner through Salt Terrace and the lighthouse beam, then the backward pocket watch and rooftop gravity garden, and opens into a warm Saltmere harbour dawn.

Closing line, from about 18.6 s: *Morning comes in over Saltmere, and the harbour is still here.*

The score is synthesized felt piano, coastal surf and rain, a foghorn drone, a reverse watch tick, and a warm fifth at dawn. No spoken voice.

<video src="media/quiet-hours-intro.mp4" poster="media/quiet-hours-poster.png" controls playsinline width="100%"></video>

## 5-Act Camera & Emotional Arc (Why Perspective Shifts)

First-person view is used **intentionally, not universally**: the camera perspective itself evolves across Saltmere's emotional arc (`src/content/camera-arc.ts`), tucking Mara's lantern and charcoal hands cleanly below the frame whenever stepping back serves the chapter better:

| Stage / Act | Camera Profile | Hands (`fpPresence`) | Emotional Purpose |
| --- | --- | --- | --- |
| **Title & Ending** | `harbour_vista` (unobstructed wide panorama) | `0.0` (hidden) | Let Saltmere's Escheresque skyline and dawn harbour breathe freely. |
| **Act I · Carry Less** | `fp_close` (intimate close first-person) | `0.92` | Burnout presses right in around you; clearing space feels physical inside your own view. |
| **Act II · Say It Plain** | `terrace_stage` (stepped-back street stage) | `0.0` | Stepping back a pace lets you read all 3 signs, clouds, or doorplates side-by-side without guessing. |
| **Act III · Find Your Shape** | `diorama_high` (elevated oblique diorama) | `0.0` | Dissociation hovers slightly outside the scene while you reconnect patch lines and sketch solid ground. |
| **Act IV · Keep What Matters** | `harbour_vista` (wide open coastal vista) | `0.0` | Open coast puts grief, scarce voice, debt, and the Lighthouse beam in honest harbour scale. |
| **Act V · Ch. 18 (Borrowed Hours)** | `seated_table` (calm eye-level kitchen table) | `0.72` | Returns close across from Nora so staying present feels intimate instead of rewinding. |
| **Act V · Ch. 19 (Local Gravity Garden)** | `dawn_orbit` (rising constellation view) | `0.0` | Gently pulls upward as stone, rain, and thyme hold steady orbits in warm dawn. |

## 3D Charcoal & Particle Guidance

Every scene runs live inside a single **Three.js / WebGL** Escheresque Saltmere plaza rendered with custom GLSL NPR shaders (`src/render/shaders.ts`):

- **Self-Drawing Charcoal Geometry:** Every cottage, viaduct, table, cloud, boat, and watch sketches itself into existence in three stages — ordered ink edge draw-on → tri-tone cross-hatching → cotton-paper gouache wash — with subtle hand-ink boil (dampened automatically when Reduced Motion is enabled).
- **Mara's First-Person Presence:** Visible left forearm and swinging brass lantern (warm light pool + pendulum sway + flame flicker) and right hand holding a charcoal pencil that reaches out and sketches on interaction, framed around a delicate center lantern reticle.
- **Particle Guidance Stream:** Charcoal dust, ember motes, and curving breeze ribbons flow continuously from Mara's handheld lantern straight to the next 3D objective, intensifying when you look away and settling calmly around the target so objectives read within seconds without heavy text.
- **Diegetic 3D Choice Plinths & Signs:** Feathered cotton-paper brush-stroke plaques hover directly over interactive objects and post-completion Choice Plinths — zero boxed UI cards occluding the world.
- **Emotional Clarity Without Heavy Text:** Default `Text Density: Minimal` displays only the tiny top Act/chapter title, the 19-lantern rope, a compact goal chip, and **one short charcoal-drawn insight line** after chapter completion. Switching `Text Density` to `Balanced` or `Full` (or opening the **Memory Ledger / Journal**) reveals each chapter's full mental-health context (`experience`, `whyMechanic`, `hopefulMessage`).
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
| Mute / Unmute Audio | `M` | Audio toggle in top bar |
| High-Contrast Ink Mode | `H` | Settings drawer (`Esc`) |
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
