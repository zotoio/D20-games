# Agent Plugins & CRUX Memories Setup

`D20-games` uses **user-level agent plugins** rather than vendoring plugin code into the repository. Each workstation installs three peer plugins from the public [zotoio/zoto-agents](https://github.com/zotoio/zoto-agents) marketplace, while this repository keeps only short agent hints, a pinned version manifest (`.zoto/plugins.json`), Spec System config (`.zoto/spec-system/config.yml`), and public-safe CRUX memories (`.crux/`, `CRUX.md`, `memories/`).

## Repository Roles

| Repository | Role |
| --- | --- |
| [`zotoio/D20`](https://github.com/zotoio/D20) | Canonical upstream plugin source that aggregates 44 reviewed open-source game-making tools and optional local-GPU / Hugging Face model pipelines into the Open Game Studio toolchain. |
| [`zotoio/zoto-agents`](https://github.com/zotoio/zoto-agents) | Public plugin marketplace publishing `open-game-studio`, `crux-compress`, and `zoto-spec-system` as user-level plugins for Cursor, Claude Code, and Codex. |
| [`zotoio/D20-games`](https://github.com/zotoio/D20-games) (this repo) | Public monorepo of playable example games and the `d20.zoto.io` showcase built by the D20 team. |

## Pinned Plugin Versions

Authoritative pins live in [`.zoto/plugins.json`](../.zoto/plugins.json).

| Plugin | Min Version | Marketplace Path (`zotoio/zoto-agents`) | Upstream Source & Pin | License |
| --- | --- | --- | --- | --- |
| `open-game-studio` | `1.2.0` | `plugins/open-game-studio` | `zotoio/D20` `v1.2.0` (`2409a08d05485460380e2f6936e24611a8c399d9`; inspected `main` `8ca7ccacaf8e4da6ecaa47adb0a230a0c61b97fd`) | MIT |
| `crux-compress` | `2.11.8` | `plugins/crux-compress` | `zotoio/CRUX-Compress` `v2.11.8` (`a60bf6c40600c8185735df9106ee7073cb78320c`; inspected `main` `a5530ce1590a3ad26bbba46857d5b39c9c586944`) | MIT |
| `zoto-spec-system` | `0.10.0` | `plugins/zoto-spec-system` | `zotoio/zoto-agents` `v0.10.0` (`0e95f510a02a684d7b058b2233cf8a8514f72402`, marketplace `0.9.1`) | MIT |

**Prerequisites on each workstation:** Node.js `>= 22.18` (tested on `v22.24.0`), pnpm `10.x` (workspace pinned to `pnpm@10.33.4`), Python `>= 3.10` (`python3` on `PATH`, tested on `3.12.3`), and PyYAML (`>= 6.0`, tested on `6.0.1`) for rebuilding `.crux/memory-index.yml`.

## 1. Install User-Level Plugins

Install all three plugins from **`zotoio/zoto-agents`** using your client's built-in plugin installer — never copy plugin files into `.cursor/` inside `D20-games`.

### Cursor (recommended)

1. Open Cursor Settings → **Plugins / Marketplaces** and add **`zotoio/zoto-agents`** (manifest: `.cursor-plugin/marketplace.json`).
2. Install these three user-level plugins:
   - **Open Game Studio** (`open-game-studio`)
   - **CRUX Compress** (`crux-compress`)
   - **Spec System** (`zoto-spec-system`)
3. Reload the Cursor window so hooks, rules, commands, skills, and MCP registrations take effect.

### Claude Code

```text
/plugin marketplace add zotoio/zoto-agents
/plugin install open-game-studio@zoto-agents
/plugin install crux-compress@zoto-agents
/plugin install zoto-spec-system@zoto-agents
```

### Codex

```bash
codex plugin marketplace add zotoio/zoto-agents
```

Then open `/plugins` and install `open-game-studio`, `crux-compress`, and `zoto-spec-system`.

### Other Agent Plugins v1.1.0 / Agent Skills Clients

Clients supporting [Agent Plugins v1.1.0](https://agent-plugins.org/specification) (VS Code, GitHub Copilot, Google Antigravity, Kiro, Grok Build, OpenHands, etc.) can install `zotoio/D20` directly using existing CLIs from a local checkout:

```bash
# Plugins + portable hooks
pnpm dlx plugins add /path/to/D20 --target cursor   # or claude-code, vscode, github-copilot, codex

# Skills only (any Agent Skills client)
pnpm dlx skills add /path/to/D20
```

## 2. Enable & Verify User-Level Hooks

In Cursor, installing the three user-level plugins registers their hooks automatically via each plugin's `hooks/hooks.json` (no project `.cursor/hooks.json` is needed):

| Plugin | User-Level Hooks | Runtime |
| --- | --- | --- |
| `open-game-studio` | `sessionStart` (workspace engine detection), `beforeShellExecution` / `PreToolUse` (security guard blocking `.env` reads, destructive git/shell, `--api-key`, non-loopback dev/AI binds, unconfirmed live publish), `afterFileEdit` / `PostToolUse` (vulnerable Vite/Capacitor/Tauri/Godot checks) | `node` |
| `crux-compress` | `sessionStart` (pending compressions, stale memory index, stale `[memory:*]` ref nudges), `afterFileEdit` (`crux-detect-changes.py`, `crux-detect-memory-changes.py`), `afterAgentResponse` (`crux-track-memory-references.py` auto-tracking `[memory:{title}]` citations) | `python3` |
| `zoto-spec-system` | `sessionStart` (unprocessed spec nudge), `stop` (`zoto-onstop-check.mjs` subtask status consistency check) | `node` |

**To ensure CRUX memory hooks run at user level:**

1. Confirm Cursor **Hooks** are enabled in Cursor Settings (do not disable plugin hooks).
2. Confirm `python3 --version` succeeds on the `PATH` Cursor inherits (hooks run `python3 "${CURSOR_PLUGIN_ROOT:-.}"/hooks/crux-*.py` against `CURSOR_PROJECT_DIR`).
3. Confirm `enableMemories` is `"true"` in `.crux/crux-memories.json` (already enabled in this repo).
4. **Do not** run the legacy project-level CRUX installer (`install.py`) into `.cursor/` in `D20-games` — having both user-level plugin files and project `.cursor/` copies loads every CRUX agent/rule twice and runs every hook twice.

## 3. MCP Servers & Credentials

### `d20-open-game-studio` (Local stdio MCP)

Bundled in `open-game-studio`'s root `mcp.json` (`skills/ai-asset-pipeline/mcp/d20_mcp_server.py`, protocol `2024-11-05`, stdio-only, paths strictly confined to `project_root`). Exposes 7 tools:

- `d20_handoff_validate` — validate a design-approved production handoff JSON
- `d20_handoff_compile` — compile handoff to a deterministic batch manifest
- `d20_batch_start` / `d20_batch_await` — run and wait on local-GPU asset batches
- `d20_workflow_compose` / `d20_workflow_execute` — compose/run phase skill workflows
- `d20_external_skill_check` — verify external skills against D20's pinned admission list

Local **NVIDIA GPUs and Linux are optional** (see [HARDWARE-EXPECTATIONS.md](HARDWARE-EXPECTATIONS.md)). If you opt into the local-GPU pipeline on a capable workstation, its shared install root defaults to `~/.local/share/ogs-local-gpu` (override with `export OGS_LOCAL_GPU_ROOT=/custom/path`), and ComfyUI binds strictly to `127.0.0.1`.

### `crux-memories` (Optional User-Level Semantic Search MCP)

For semantic search across `.crux/memory-index.yml` and `memories/` across all projects, you may optionally install the standalone CRUX MCP server at user level (`~/.cursor/mcp.json` + `~/.crux-mcp-server/`):

```bash
curl -fsSL https://raw.githubusercontent.com/zotoio/CRUX-Compress/main/install.py | python3 - --with-mcp-server
```

Without it, agents still recall memories cleanly via `.crux/memory-index.yml` and `/crux-recall`.

### Credentials & Approval Policy

- **Environment variables only:** Any optional credentials (`HF_TOKEN`, `ACESTEP_API_KEY`, paid asset API keys) MUST be supplied via environment variables in your shell or agent secrets manager — never committed to `D20-games`, never passed via `--api-key` CLI flags, and never written to plaintext config files.
- **No auto-enabled editor MCPs:** Never auto-enable Blender MCP, Unity MCP, Unreal EngineWire MCP, or Genex Desktop native plugins without explicit user approval (they can run arbitrary code inside live desktop tools).

## 4. Using CRUX Memories & Spec System

1. **Start of session (Recall):** Read `.crux/memory-index.yml` (or run `/crux-recall` / semantic MCP search) and open matching `memories/**/*.memory.md` files. Annotate influenced statements inline with `[memory:{title}]` so `crux-track-memory-references.py` updates `.crux/reference-tracking/`.
2. **Spec-backed planning:** Run `/D20-inception` (or `/z-d20-inception`) for structured game planning across stages 1–4, handing off to `/z-spec-create` → `/z-spec-judge` → `/z-spec-execute`. `.zoto/spec-system/config.yml` already enables `extensions.memory` bound to `crux-memories`.
3. **Capture context (Record):** Run `/crux-remember` for durable decisions, changes, security scan coverage, and unresolved issues, and `/crux-dream` after spec execution. Update existing memory files in place instead of duplicating, and rebuild `.crux/memory-index.yml` before committing.
4. **Public repo hygiene:** Never store secrets, tokens, personal data, or private machine paths in memories or `.crux/reference-tracking/`. See [`memories/README.md`](../memories/README.md).

## 5. Verification & Drift Checks

Run the workspace verification script at any time:

```bash
# Validate repo scaffolding, drift, and report detected user-level plugins
pnpm check:plugins

# Strict workstation check (exits non-zero if any required user-level plugin is missing/outdated)
pnpm check:plugins --require-installed

# Smoke-test installed plugin MCP server (initialize + tools/list) and hooks
pnpm check:plugins --smoke-mcp --smoke-hooks

# Machine-readable JSON output for agents
pnpm check:plugins --json
```

Environment overrides for non-standard local checkouts: `D20_PLUGIN_ROOT`, `CRUX_PLUGIN_ROOT`, `ZOTO_SPEC_PLUGIN_ROOT`, or `--plugin-root <dir>` (repeatable).

Full repo CI check (includes plugin scaffolding, pin drift, CRUX memory index sync, and public leak tests):

```bash
pnpm check
```

## 6. Reproducible Pinned Updates

1. Update the three user-level plugins on each workstation via `zotoio/zoto-agents` (or pull the new marketplace revision).
2. Update the pinned versions, tags, and commit SHAs in `.zoto/plugins.json`.
3. If `crux-compress` bumped versions, run `/z-crux-init` in `D20-games` to refresh `CRUX.md`, the `<CRUX>` block in `AGENTS.md`, and `.crux/crux.json`.
4. Run `pnpm check` and `pnpm check:plugins --require-installed --smoke-mcp --smoke-hooks`, then commit the pin update in a PR.

## 7. Security Guards & Third-Party Notices

- **Keep D20's security defaults intact:** loopback binds (`127.0.0.1`), `vite >= 8.3.7` (`GHSA-p4f5-76q4-ffq7`), `@capacitor/android|ios >= 8.5.1` / `9.x` (`CVE-2026-103922`), Tauri `>= 2.11.1` with explicit strict CSP, no Godot `str_to_var()` on untrusted files, never install `weedsjs`/`pixelfx` by npm name, confirm spend and live publishing (`butler push`, package publish, releases), and check model-weight licenses separately from code licenses.
- **Upstream audits & notices:** All 44 game-dev upstream repositories, commit pins, CVEs, and licenses are documented in [`zotoio/D20/SECURITY-REVIEW.md`](https://github.com/zotoio/D20/blob/main/SECURITY-REVIEW.md) and [`zotoio/D20/THIRD_PARTY_NOTICES.md`](https://github.com/zotoio/D20/blob/main/THIRD_PARTY_NOTICES.md). `open-game-studio`, `crux-compress` (`zotoio/CRUX-Compress`), and `zoto-spec-system` (`zotoio/zoto-agents`) are each MIT-licensed.

## 8. Manual Workstation Checklist

Because user-level plugins live outside the repository, perform these steps once on each computer:

- [ ] Add `zotoio/zoto-agents` marketplace in Cursor / Claude Code / Codex.
- [ ] Install (or upgrade) `open-game-studio >= 1.2.0`, `crux-compress >= 2.11.8`, and `zoto-spec-system >= 0.10.0` at user level, then reload the IDE window.
- [ ] Verify Cursor Hooks are enabled and `node >= 22.18` + `python3 >= 3.10` (+ `PyYAML`) are on `PATH`.
- [ ] Run `pnpm check:plugins --require-installed --smoke-mcp --smoke-hooks`.
- [ ] *(Optional)* Install user-level `crux-memories` MCP server (`--with-mcp-server`) for semantic memory search.
- [ ] *(Optional, GPU hosts only)* Configure any needed API/HF tokens via environment variables and run `setup_local_gpu.py --dry-run` from the installed `open-game-studio` plugin.
