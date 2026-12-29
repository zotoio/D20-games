# Fury Fluff — Game Brief (Stages 1 & 2)

## Provenance & Delegated Brief

- **Andrew's initial prompt (verbatim):** `"Chase D20 bot to build something worthwhile, fluffy and angry"`
- **Delegation note:** The specific concept, mechanics, and working title (*Fury Fluff*) were chosen for Andrew after he delegated picking the concept and starting immediately. **Andrew has not yet reviewed or approved a detailed design plan.** This prototype stops deliberately after D20 **Stage 2 (Playable Grey Box)** so Andrew can playtest the core loop before any detailed art or intro video work begins.

---

## Stage 1 Pitch

> You **dodge, puff up, and replant** as a **tiny, very fluffy, very angry meadow creature** across a **sunlit wildflower clearing**, while **robotic lawn mowers** strip your garden and **rival furious fluffies** charge at anything that moves.

## Player Promise

Feel hilarious tactical tension between staying calm enough to ferry and plant meadow seeds and letting your temper explode into a giant puffed-up bowling ball—or baiting furious rivals into obliterating robotic mowers for you.

## Novelty Path

- **Path:** Variant / playful inversion of top-down/3D arena defense.
- **Staples inverted:** Instead of anger/rage being a pure upgrade with no downside, **holding or unleashing rage scatters your carried seeds**. Restoring the meadow requires alternating calm gardening beats with explosive comedy violence. Even enemy rivals are tools: provoking their telegraphed charges turns their fury against the robotic mowers.
- **Tone:** Comedic, slapstick, non-graphic (boings, dizzy stars, tumbling mower parts, floating fluff puffs—never gore).

## Core Loop Contract

> Player **gathers seeds while calm and replants scarred meadow patches** to achieve **100% meadow restoration and survive the Final Wave**, while **robotic mowers shred plants/the Central Garden and furious rivals threaten telegraphed charges**; **close dodges and witnessed destruction build Anger** so a **Puff-Charge** or **baited rival crash** sends mowers tumbling and spills bonus seeds, whereas **letting the Central Garden fall or losing all 5 hearts** ends the run with instant one-key retry.

## Encounter & Pacing Plan (2–3 Minute Complete Round)

- **Camera:** Angled third-person 3D follow camera (clear sightlines to mower patrol paths, scarred patches, seed pods, and bright dashed rival charge telegraphs).
- **First 5 seconds:** A golden Seed Pod glows 4 m from spawn beside a scarred Damaged Patch, while the first Robotic Trimmer trundles onto the rim—immediate reward, immediate threat.
- **In-game micro-tutorial:** Three auto-advancing, non-blocking objective steps teaching (1) calm seed pickup & planting, (2) dodge-to-anger + Puff-Charge smash, and (3) rival charge baiting into a mower.
- **Phase 1 — Meadow Restoration (~75–105 s):** Restore **10 damaged patches** (0% → 100%) as mowers and rival fluffies escalate in steady waves. Breakable mulch crates hide bonus seed clusters.
- **Phase 2 — Final Wave: Mega-Trim Assault (~35–55 s):** At 100% restoration, a final wave spawns (heavy **Mulcher** mower + brisk **Trimmers** + furious **Rivals**). Defeat the final wave while the Central Garden stands to win.
- **Win / Lose / Restart:** Clear comedic victory or defeat overlay with run metrics (duration, restored patches, mowers bonked, rival friendly-fire crashes, peak groove) and sub-second restart via `R` or button.

## Mechanics & Tuning Summary

| Mechanic | Behaviour | Trade-off |
| --- | --- | --- |
| **Calm Movement (`WASD`/Arrows, `Shift` Deep Breath)** | Carries up to 3 seeds; auto-plants on Damaged Patches when calm; `Shift` rapidly cools Anger and widens seed pickup | Vulnerable if you stay still in a mower's path |
| **Hop-Dodge (`Space`)** | Quick invulnerable hop; near-miss against mower or rival grants **+22 Anger** & musical accent | Short cooldown; mis-timing wastes spacing |
| **Puff-Charge (`F` / Click)** | Costs 35+ Anger; puffs creature 2.2x and rockets forward, knocking mowers spinning and smashing crates | **Scatters carried seeds** onto the meadow |
| **Angry Squeak (`Q`)** | Provokes nearby Rival Fluffies into locking a telegraphed red dashed charge lane | Rival charges fast—dodge cleanly so it hits a mower instead of you! |
| **Rival Friendly-Fire Crash** | A charging Rival colliding with a Mower or Crate obliterates trimmers, dents heavy mulchers, dizzies the Rival, and drops bonus seeds | Requires positioning between rival and mower |

## Visual & Audio Direction (Stage 2 Grey-Box Scope)

- **Grey-Box Palette (Munsell-derived semantic flat colours):**
  - Meadow floor: warm muted sage (`5GY`)
  - Central Garden heart: vibrant emerald & gold blooms (`2.5GY` / `5Y`)
  - Damaged patches: scarred clay brown (`7.5YR`)
  - Seed pods (reward): bright sunlit gold (`5Y`)
  - Robotic mowers (danger): slate steel with red spinning beacon (`5R`)
  - Rival fluffies: grumpy lavender-magenta puffs with coral-red telegraphed charge lanes (`10RP` / `5R`)
  - Player fluff: cream puffball that blushes warmer orange-red and puffs larger as Anger rises
- **Adaptive Soundtrack (`@demos/audio` + `Tone.js`):**
  - Seeded track identity (`musicSeed("fury-fluff-meadow")`, 124 BPM Mixolydian).
  - Intro/title screen plays a warm low-pass filtered meadow arpeggio bed that smoothly opens on the beat when Play starts.
  - Action sounds (`pickup`, `plant`, `dodge`, `taunt`, `puffCharge`, `mowerBonk`, `rivalCrash`, `crateBreak`) are chord-tuned, micro-quantized, and feed `ActionPhraseLooper` + `LoopVoice`.
  - `HarmonicEngine` provides a chord-locked mower/anger bass synth part; `DropRig` builds tension with Anger/Groove and slams an Ultra-Bass Drop on Puff-Charge!

## Stack Choice (D20 Hardware & Library Check)

- **Included:** `three` (3D grey-box rendering), `tone` via `@demos/audio` (adaptive soundtrack & musical action sounds), `@demos/core` (`SeededRng`, Munsell, fixed step, emitter), `@demos/showcase-ui`, `@demos/testkit`, `zod` (storage schema).
- **Left out for Stage 2 (and why):** `postprocessing`, `three.quarks`, `@dimforge/rapier3d-compat`, `yuka`, `@dgreenheck/ez-tree`, `TRELLIS.2`, `ACE-Step` — flat grey-box physics, steering, and shapes need only a few dozen lines of pure deterministic TypeScript so Stage 2 stays fast, deterministic, and easy to pivot after Andrew's playtest.

## Non-Goals & Deferred Work (Post-Playtest)

- Detailed 3D character/environment art, fur shaders, and PBR assets (deferred to Stages 5–6).
- Creative intro video rendered on `zoto` RTX 4090 (deferred to Stage 8; `zoto` GPU is currently reserved for an urgent video).
- Paid asset APIs, TRELLIS.2 models, Stable Audio 3 clips, and multiplayer (explicitly excluded).
