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

PR #12 (`feat(showcase): per-game D20 landing pages`) merged into intermediate branch `cursor/d20-ai-game-guide-1cd6`, **not** into `main`. Live game subdomains still serve the playable canvas at `/` (no `/play/` showcase yet).

To bring showcase pages onto `main` **without** dragging unrelated WIP:

1. Rebase or merge `cursor/d20-ai-game-guide-1cd6` onto latest `main` (picks up PR #13 hero/showcase-library work and this intent-prompt PR).
2. Resolve conflicts only in `apps/landing` if both touched the same files — starter prompt strings live in `studio.ts` / manifests; showcase routing lives under `packages/showcase-ui` and game Vite configs.
3. In `packages/showcase-ui/src/render-game-landing.ts` `buildPromptsSection`, mirror the main guide: render `manifest.starterPrompts` as copyable intent starters (with Copy buttons), keep `manifest.prompts` labeled as historical archival text. After this PR, `GameManifestSchema` already includes `starterPrompts`.
4. Do **not** merge unrelated open branches (`helios-*`, `prism-*`, audio, etc.) into that landing PR.

Minimal `buildPromptsSection` shape after rebase onto main:

```ts
// 1) starterPrompts → "Starter prompt in this vein" (intent, copyable)
// 2) prompts → "Prompts that built this example" (historical, archival)
```

Until that rebase lands, the **main guide** at `d20.zoto.io` already shows both kinds on each game card.

## PR #13 overlap

PR #13 (merged to `main`) kept the tool-named starter prompts while updating hero copy, removing the 4-step section, and adding the 3rd-party library showcase. This change **rewrites those same retained starters**; it does not conflict with PR #13's hero/library work. Rebase any open branch that still has the old tool-soup strings onto latest `main`.
