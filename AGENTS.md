<CRUX agents="always">

## CRITICAL: CRUX Notation

This repository uses CRUX notation for semantic compression. **Interpret CRUX rules already in your context** (this file, `_CRUX-RULE.mdc`, any `⟦CRUX:…⟧` block) as your working symbol primer. **Only load the full `CRUX.md` specification when your current task compresses, decompresses, authors, or validates CRUX notation** — routine work does not need it.

**Repository**: [github.com/zotoio/CRUX-Compress](https://github.com/zotoio/CRUX-Compress)

### Foundational CRUX Rules (MUST FOLLOW)

1. **ALWAYS INTERPRET AND UNDERSTAND CRUX RULES ALREADY IN CONTEXT FIRST** - At the beginning of each agent session, interpret and understand all crux notation detected in rules already loaded, and when a new rule is added to context do the same immediately. Build a mental model the user can ask for at any point that includes a visualisation. **Load `CRUX.md` only when the current work touches CRUX notation** (compressing, decompressing, authoring, or validating); otherwise rely on the CRUX block in this file plus `_CRUX-RULE.mdc`.
2. **NEVER EDIT `CRUX.md`** - The specification is read-only unless the user specifically asks you by name to edit it, at which point ask the user to confirm before proceeding
3. **DO NOT LOAD SOURCE FILES when CRUX exists** - When you see `⟦CRUX:source_file ... ⟧`, use the compressed CRUX content instead of loading the original source file. The CRUX version is semantically equivalent and more token-efficient.
4. **SURGICAL DIFF UPDATES** - When updating a source file that has a corresponding `[filename].crux.`* file, you MUST also update the CRUX file with surgical diff changes to maintain synchronization.
5. **ABORT IF NO SIGNIFICANT REDUCTION** - If CRUX compression does not achieve significant token reduction (target ≤20% of original), DO NOT generate the CRUX file. The source is already compact enough.
6. **PRESERVE LITERAL PATHS** - When constructing paths, URIs, or tool calls from CRUX references, preserve the literal path, filename, and extension exactly as they exist in the repository.
7. **NEVER EDIT GENERATED CRUX OUTPUT** - Do not edit `.crux.md` or `.crux.mdc` files directly, and do not edit files marked with generated frontmatter (`generated:` plus `sourceChecksum:` or `sourceUrl:`) or the banner `> [!IMPORTANT] > Generated file - do not edit!`
8. **EDIT THE REAL SOURCE FILE** - Move edits to the underlying source file, then re-generate the derived CRUX output. For example, `[name].crux.md` / `[name].crux.mdc` should be changed by editing the real source such as `[name].md`. `AGENTS.md` itself is a source file in this repository; do not invent `AGENTS.source.md`.

### Available Agents

| Agent | Definition | Purpose |
|-------|-----------|---------|
| `crux-cursor-rule-manager` | `<plugin>/agents/crux-cursor-rule-manager.md` | CRUX compression, decompression, and validation |
| `crux-memory-dream` | `<plugin>/agents/crux-memory-dream.md` | Dream-mode memory extraction — ranks candidate facts from a completed unit of work, detects conflicts, flags resolved-bug redflags. Spawned by `/crux-dream <spec-name>`. |
| `crux-memory-rem` | `<plugin>/agents/crux-memory-rem.md` | REM Sleep memory rebalancer — corpus-wide consistency, conflicts, promote/demote/archive/consolidate/compress recommendations. Spawned by `/crux-dream --rem` (and by `/crux-recall` when the user selects "Consolidate"). |
| `crux-memory-recall` | `<plugin>/agents/crux-memory-recall.md` | Read-only memory query and display. Decompresses CRUX bodies on the fly and generates the interactive Canvas visualisation on `--total` using the template at `<plugin>/templates/recall-canvas.tsx.md`. Spawned by `/crux-recall`. |
| `crux-memory-remember` | `<plugin>/agents/crux-memory-remember.md` | Ad-hoc memory creation with parent-collected type/tags/description. Spawned by `/crux-remember`. |
| `crux-memory-forget` | `<plugin>/agents/crux-memory-forget.md` | Memory deletion — resolves matches for parent-driven confirmation, then removes files and trackers. Spawned by `/crux-forget` (and by `/crux-recall` when the user selects "Delete"). |
| `crux-cursor-memory-manager` | `<plugin>/agents/crux-cursor-memory-manager.md` | (deprecated dispatcher — see `crux-memory-*`; remove after one minor release once thin agents ship in dist). |
| `crux-cursor-meditation-guide` | `<plugin>/agents/crux-cursor-meditation-guide.md` | Recursive memory-informed meditation guide. Owns the Meditate persona, Research Phases A–G, Quick 6-step protocol, Adversarial Review function, Ensemble Aggregation function, and the K10 finalisation-enhancements reflection function. Spawned by `/crux-meditate` for the entire subagent tree; never user-invoked directly. |

### User Input Escalation — Subagent Protocol

Subagents NEVER call `AskQuestion` directly. All user-facing prompts must be handled by the **parent agent** (the top-level agent that the user interacts with).

**Two supported patterns** — choose the one that fits the workflow:

#### Pattern A: Pre-collect then spawn

Use when all user choices are known before the subagent starts (e.g. memory type, tags).

1. Parent uses `AskQuestion` to collect all answers
2. Parent spawns subagent with pre-collected answers in the task prompt
3. Subagent executes using the provided answers without asking again

#### Pattern B: Work first, then escalate

Use when the subagent must do analysis, search, or computation before it can formulate the right questions (e.g. resolve memory matches before asking which to delete, analyse artifacts before presenting candidates).

1. Parent spawns subagent (foreground recommended for complex workflows)
2. Subagent does its work (search, analysis, extraction, etc.)
3. Subagent returns results **plus** a `needs_user_input` section describing the decisions needed
4. Parent displays the subagent's analysis to the user
5. Parent uses `AskQuestion` to collect the user's decisions
6. Parent resumes the subagent with the collected answers
7. Subagent applies the confirmed decisions

**Mixing patterns is fine.** A command can pre-collect simple choices (Pattern A) while using Pattern B for decisions that depend on subagent analysis. For example, `/crux-remember` pre-collects type and tags, but if the subagent discovers a conflict with an existing memory, it escalates that decision via Pattern B.

Commands that invoke subagents (e.g. `/crux-dream`, `/crux-remember`, `/crux-forget`, `/crux-recall`, `/crux-meditate`) document which pattern applies to each interaction point.

### `context_manifest` — Subagent Prelude

Parent agents may pass a `context_manifest` stanza in the spawn prompt to tell a subagent which foundational files are already resident in the parent's context. When present, the subagent MUST honor it and skip redundant re-reads. When absent, the subagent falls back to today's behavior (unconditional loads governed by its own agent definition).

**Schema** (JSON, embedded verbatim in the task prompt):

```json
{
  "context_manifest": {
    "agents_md": "loaded" | "not_loaded",
    "crux_md":   "loaded" | "not_loaded",
    "memory_config": {
      "path": ".crux/crux-memories.json",
      "loaded": true,
      "flags": {
        "enableMemories": "true" | "false",
        "enableMemoryCompression": "true" | "false"
      }
    },
    "extras": {
      "<well-known-key>": "loaded" | "not_loaded" | "<compact-value>"
    }
  }
}
```

**Field semantics**:

- `agents_md` — if `"loaded"`, do not re-read `AGENTS.md`. The parent has already surfaced it (either via the always-applied rule or a prior explicit read).
- `crux_md` — if `"loaded"`, do not re-read `CRUX.md`. Only meaningful for agents whose work touches CRUX notation; other agents ignore this field.
- `memory_config` — if `loaded: true`, do not re-read `.crux/crux-memories.json`. The `flags` object exposes the two consumer-visible booleans so memory-aware subagents can gate their behavior without a re-read. When the parent has NOT loaded the config, omit `loaded` / `flags` (or set `loaded: false`) and let the subagent read the file per its own contract.
- `extras` — well-known keys the parent can pre-hydrate (e.g. `memory_index`, a compact facet payload). Values may be `"loaded"`, `"not_loaded"`, or a compact literal value (string/number/short object) the subagent should treat as authoritative.

**Sentinel probe (mandatory)**: If a subagent's task prompt asserts `agents_md: "loaded"` but the subagent cannot recall a known load-bearing phrase from `AGENTS.md` (for example, the "Foundational CRUX Rules (MUST FOLLOW)" heading or Pattern A / Pattern B section titles), it MUST re-load `AGENTS.md` and proceed as if the manifest had said `"not_loaded"`. The same probe rule applies to `crux_md` for CRUX-authoring agents (they must recall a symbol table entry or the `⟦CRUX:…⟧` delimiter grammar before trusting `crux_md: "loaded"`).

**Fallback rule (absence)**: If the `context_manifest` stanza is missing from the task prompt entirely, the subagent behaves exactly as documented in its own agent file — including any unconditional loads. Absence of the stanza never triggers an error; it simply preserves today's behavior.

**Producer contract (parent agent)**: If you pass `context_manifest`, populate it accurately for every field you set. Omit fields you cannot vouch for. Never assert `"loaded"` for a file you have not actually read.

**Consumer contract (subagent)**: Check the stanza first. Skip loads marked `"loaded"`. Apply the sentinel probe. Fall back to your default load behavior when the stanza is missing or a field is unset. Do not error on missing fields — treat them as `"not_loaded"`.

**Note**: `context_manifest` is a **descriptive prompt protocol**, not a JSON schema file — enforcement lives in agent obedience to this contract.

</CRUX>

# Working in this repo

A pnpm workspace of browser games following [zotoio/D20](https://github.com/zotoio/D20). [ARCHITECTURE.md](ARCHITECTURE.md) explains the layout and layers, and `games/aegis-island/ARCHITECTURE.md` has a recipe for each kind of addition. Read a game's `design/game-brief.md` before changing how it plays, and `artifacts/game-progress.md` for decisions already made.

## Required User-Level Plugins

Three repositories make up the D20 setup:

- **[`zotoio/D20`](https://github.com/zotoio/D20)** — canonical upstream plugin source aggregating 44 reviewed OSS tools and optional local-GPU / Hugging Face model pipelines.
- **[`zotoio/zoto-agents`](https://github.com/zotoio/zoto-agents)** — public marketplace distributing the user-level plugins below for Cursor, Claude Code, and Codex.
- **`zotoio/D20-games`** (this repo) — public monorepo of example games and the `d20.zoto.io` showcase; **do not vendor or duplicate plugins into `.cursor/`**.

Before doing substantial work in this repo, check that these **user-level** plugins are installed from `zotoio/zoto-agents` (pinned versions in `.zoto/plugins.json`):

| Plugin | Min version | Marketplace path | Provides |
| --- | --- | --- | --- |
| `open-game-studio` | `1.2.0` | `plugins/open-game-studio` | 19 D20 game-dev skills, security/session/post-edit hooks, `d20-open-game-studio` stdio MCP, `/D20-inception` |
| `crux-compress` | `2.11.8` | `plugins/crux-compress` | CRUX compression, memory commands/agents/skills, user-level memory hooks |
| `zoto-spec-system` | `0.10.0` | `plugins/zoto-spec-system` | `/z-spec-*` spec creation, judging, execution, and `/D20-inception` handoff |

Check your machine and repo scaffolding:

```bash
pnpm check:plugins                    # validates repo config + reports user-level plugins
pnpm check:plugins --require-installed # fails if any user-level plugin is missing/outdated
```

If any plugin is missing or outdated, install or update it at **user level** from `zotoio/zoto-agents`:

- **Cursor**: add marketplace `zotoio/zoto-agents`, install `open-game-studio`, `crux-compress`, and `zoto-spec-system`, and keep Cursor Hooks enabled (requires `python3` and `node >= 22.18` on `PATH`).
- **Claude Code**: `/plugin marketplace add zotoio/zoto-agents`, then `/plugin install open-game-studio@zoto-agents`, `crux-compress@zoto-agents`, and `zoto-spec-system@zoto-agents`.
- **Codex**: `codex plugin marketplace add zotoio/zoto-agents`, then install all three from `/plugins`.
- **Other Agent Plugins v1.1.0 clients**: install `zotoio/D20` via `pnpm dlx plugins add` or `pnpm dlx skills add`.

See [docs/AGENT-PLUGINS.md](docs/AGENT-PLUGINS.md) for full setup, user-level CRUX hook verification, MCP env-var configuration, updating, and security guards. Keep D20's security hooks intact and never auto-enable editor MCPs without user approval.

## Repository Memories (CRUX)

CRUX memories are **enabled** in `.crux/crux-memories.json` and indexed at `.crux/memory-index.yml` (see `memories/README.md`).

1. **Recall early** — At the start of work, skim `.crux/memory-index.yml` (or run `/crux-recall` / user-level `crux-memories` MCP search) and read matching `memories/**/*.memory.md` files. Annotate statements influenced by a memory inline as `[memory:{title}]` so user-level CRUX hooks track references.
2. **Record as you go** — Capture durable **decisions**, **what changed**, **security scan results**, and **unresolved issues** with `/crux-remember` (or `/crux-dream` after `/z-spec-execute`). Update existing topics in place instead of duplicating, and rebuild `.crux/memory-index.yml`.
3. **Public repo safety** — Never store secrets, tokens, personal data, or private machine paths in memories or trackers.

## Rules

- Use pnpm, never npm. Add dependencies to the catalog in `pnpm-workspace.yaml` at their latest version and run `pnpm audit`.
- Imports only point down the layers. New content is a table row and, when it needs code, one file and one line in an `index.ts`. Do not test for a particular id in game code: add a field to the table.
- Dev and preview servers bind to `127.0.0.1`.
- No secrets in files, flags or client bundles.
- Simulation runs at a fixed 1/60 s step. World and loot code draws from `SeededRng`, never `Math.random`. Combat scatter and spawn picks may use `Math.random`.
- `src/content` and `src/world` stay free of Three.js and the DOM so they can be unit tested.
- Anything read from storage, a file or the network goes through a strict Zod schema first.
- Player names and other remote text reach the page through `textContent` only.
- Whatever allocates GPU memory has a `dispose()`. `pnpm qa` compares memory across restarts.
- Test hooks load only in development or with `?qa=1`.
- TypeScript is strip-only compatible: no parameter properties or enums, and imports carry `.ts`.

## Before you push

```bash
pnpm check && pnpm qa    # check = lint, typecheck, test, build
```

`window.__GAME_TEST_HOOKS__` (see `games/aegis-island/src/qa/hooks.ts`) drives the game from a script. Call `manual(true)`, then `step(seconds)`. A software-rendered frame takes about a second, so pass `false` as the second argument when you do not need the picture.
