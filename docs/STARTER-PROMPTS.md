# Starter prompts vs historical generation prompts

## Decision (2026-12-27)

D20's job is to convert **intent** into frameworks, tools, and best practices. Website starter prompts therefore describe the game idea, player experience, mood, and goals — not named libraries or implementation steps. A short `/D20-inception` line is allowed so paste-into-agent flows reach the plugin; the rest of the wording stays intent-only.

**Do not** add generated TRELLIS.2 models or Stable Audio 3 sound to existing showcase games unless a future product decision explicitly opts in. Keep those pipelines available in the D20 catalog for new builds that need them after hardware/licence checks.

## Two prompt kinds

| Kind | Field | Audience | Mutable? |
| --- | --- | --- | --- |
| **Starter** | `starterPrompts` in `games/<slug>/d20-game.json`, plus `STARTER_PROMPTS` on the main guide | New users pasting into an agent | Yes — keep intent-first |
| **Historical** | `prompts` in `games/<slug>/d20-game.json` (also mirrored in README) | Archive of what actually built each shipped example | No — preserve verbatim / approved briefs |

Main guide game cards render both: starters first (“in this vein”), then historical (“that built this example”).

## Integrating per-game landing pages (PR #12)

Per-game D20 showcase pages (`packages/showcase-ui`) and `/play/` routing are integrated onto `main`:

- Each game subdomain serves its Munsell showcase landing page at `/` and its playable build at `/play/`.
- `packages/showcase-ui/src/render-game-landing.ts` (`buildPromptsSection`) mirrors the main guide:
  1. `manifest.starterPrompts` → `"Starter prompt in this vein"` (intent-first, copyable with Copy button)
  2. `manifest.prompts` → `"Prompts that built this example"` (historical archival text, copyable with Copy button)
- Both the main guide (`d20.zoto.io`) and every per-game showcase (`<slug>.d20.zoto.io/`) keep starters intent-first and historical prompts preserved verbatim.

## PR #13 overlap

PR #13 (merged to `main`) kept the tool-named starter prompts while updating hero copy, removing the 4-step section, and adding the 3rd-party library showcase. This change **rewrites those same retained starters**; it does not conflict with PR #13's hero/library work. Rebase any open branch that still has the old tool-soup strings onto latest `main`.
