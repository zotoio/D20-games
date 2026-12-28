# Beach Cows — Game Progress

## Current Stage
**Pitch Photo-Gloss + Cow Brushing & Family Lineage Build — Complete on stacked branch `cursor/beach-cows-gloss-lineage-adad` (preserving PR #24 grey box untouched on `cursor/beach-cows-greybox-adad`).**

## Decisions Made
- Built in `games/beach-cows` inside `zotoio/D20-games`, reusing `@demos/core`, `@demos/render`, `@demos/audio`, `@demos/showcase-ui`, and `@demos/testkit` with **zero new third-party dependencies**.
- **Brushing Mechanic (`F` / Left-Click)**: brushing a cow raises `friendship` (`0..100`), visibly polishes `gloss` (`0..1`), boosts Fair Gold `value`, increases feed score bonuses, triggers a sweeping FP wooden brush animation (`WeaponMotionSpring`) and gentle warm golden sheen motes, and plays a harmonic `@demos/audio` brush cue.
- **Multi-Generation Family Lineage (`L`)**: pure Three.js-free `src/content/lineage.ts` table (`silkyCoat`, `warmHeart`, `boldChaser`, `seaweedGourmet`, `goldenPedigree`), deterministic `breedCalfRecord()` using `SeededRng`, dynamic active herd up to `RULES.maxActiveCows = 5`, blended coat/patch hides, visible Family Tree modal (`L`) with `Reset Bloodline`, and strict Zod v2 `localStorage` persistence (`BeachCowsSaveSchema`).
- **Pitch Photo-Gloss Visual Upgrade**: procedural PBR canvas textures (`src/render/textures.ts`), seamless sculpted capsule-body cows & calves with dynamic `MeshPhysicalMaterial` `clearcoat`/`roughness` driven by `cow.gloss`, `ACESFilmicToneMapping`, soft shadows, golden-hour sky dome + one-shot `PMREM` reflections, reflective animated ocean water, glossy wet shoreline sand, clapboard red barn, post-and-rail fences, Seaside Fair timber archway, glossy blue-and-cream cattle truck, sculpted brass Golden Bell, banking seagulls, and toned-down non-strobing warning cones & lanterns.
- **Pitch Brief & Live Screenshots**: authored `design/pitch.md` and captured 1280×720 screenshots directly from the production build (`pitch-beach-gloss.png`, `pitch-farm-intro.png`, `pitch-lineage-tree.png`) with verified zero GPU geometry/texture leaks across 3× restarts.
- **Balance & Quality Gates**: all 6 D20 40-seed bot gates pass (`idle` 0/40, `careful` 40/40, `greedy` 40/40 with higher mean score from brushing + seaweed + lineage); full repo `pnpm check`, `pnpm check:plugins --require-installed`, and `pnpm --filter beach-cows qa` pass cleanly.

## Checkpoints
- Stage 1 (Pitch & Inception): **Approved** (2026-12-28)
- Stage 2 (Grey box — PR #24): **Preserved untouched** on `cursor/beach-cows-greybox-adad`
- Pitch Photo-Gloss + Brushing & Lineage (Stacked PR): **Built, Verified & Pitch-Ready** (2026-12-28)
