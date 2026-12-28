# Highland Fury — Progress Log

- **2026-12-28 — Unified Direction ("Merge them. 1 game" / "Beast of each" / "Organic, hq wierd"):**
  - Created `games/highland-fury` cleanly on branch `cursor/highland-fury-fd9f` (dev port `5210`, preview port `5211`), leaving existing games untouched and never vendoring plugins into `.cursor/`.
  - Combined the strongest architecture and mechanics from Beach Cows (`cursor/beach-cows-greybox-adad`) and Fury Fluff (`cursor/fury-fluff-greybox-47b1`):
    - First-person camera with pointer-lock + drag/edge-turn fallback (`LookControls`) and playable farmyard → coastal path → beach pasture intro.
    - Articulated, animatable Highland cow rigs for all adults and calves with curved `TubeGeometry` horns, layered matte wool flanks, eccentric deadpan head-tilts, and multi-lock hair hanging over the eyes that physically parts aside when brushed (`B` / Right Click).
    - Cross-generation Lineage / Pedigree system (`Gen 1`: Mairi × Torquil → `Gen 2`: Bramble & Peatling) where brushing/feeding parents boosts inherited calf friendliness and Seaside Fair Value, shown live in the HUD and `[L]` Lineage Panel.
    - Meadow restoration (8 scarred coastal patches + Central Pasture health + golden seed pods), calm-vs-anger Highland Rage Charge trade-off (`F` / Left Click scatters held seeds unless calmed with `Shift`), and `Q` Angry Bellow luring of Rival Bull Barnacle into Robotic Mowers (`Robo-Trimmer` & final-wave `Mega-Mulcher`).
    - Organic matte procedural canvas textures (`roughness 0.80–0.96`, zero glossy vapourware) in a Munsell-harmonised northern coastal palette.
    - Organic adaptive Tone.js soundtrack (`@demos/audio`) with windswept coastal drone, Mixolydian/Dorian plucks, brush/snort foley, chord-locked `HarmonicEngine`, 2-bar `LoopVoice`, and `DropRig` on Rage Charge.
  - Note: `zoto` GPU was not touched; intro MP4 will be rendered on `zoto` after playtesting.
