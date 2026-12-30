# Agent Plugins & CRUX Memories

`D20-games` relies on **user-level** agent plugins published by [`zotoio/zoto-agents`](https://github.com/zotoio/zoto-agents) rather than vendoring plugin code into `.cursor/`.

## Quick Start

**First-time install** (installs `open-game-studio`, `crux-compress`, and `zoto-spec-system`, registers hooks & MCP, initializes `~/.crux/`, and saves a standalone updater to `~/.local/share/zoto-agents/user-plugins.mjs`):

```bash
git clone --depth 1 https://github.com/zotoio/zoto-agents.git /tmp/zoto-agents-install \
  && node /tmp/zoto-agents-install/scripts/user-plugins.mjs install --install-crux-mcp \
  && node ~/.local/share/zoto-agents/user-plugins.mjs verify
```

Omit `--install-crux-mcp` if you do not need the optional semantic-search `crux-memories` MCP server (installed via `uv` or `pipx` — never pipe `curl` into `python3`, which D20's security guard blocks). Reload your Cursor window after installing.

**Update & verify anytime** (from any repo, without keeping a `zoto-agents` clone):

```bash
node ~/.local/share/zoto-agents/user-plugins.mjs update --ref main
node ~/.local/share/zoto-agents/user-plugins.mjs verify
pnpm check:plugins --require-installed
```

For Claude Code, Codex, or other Agent Plugins v1.1.0 / Agent Skills clients, see the upstream [`zoto-agents` user-level install guide](https://github.com/zotoio/zoto-agents/blob/main/docs/user-level-install.md) and [`zoto-agents` README](https://github.com/zotoio/zoto-agents#install).

---

## Repository Roles

| Repository | Role |
| --- | --- |
| [`zotoio/D20`](https://github.com/zotoio/D20) | Canonical plugin source aggregating 44 reviewed open-source game tools and optional Hugging Face / local-GPU model pipelines. |
| [`zotoio/zoto-agents`](https://github.com/zotoio/zoto-agents) | Public plugin publisher and user-level installer (`scripts/user-plugins.mjs`) for `open-game-studio`, `crux-compress`, and `zoto-spec-system`. |
| [`zotoio/D20-games`](https://github.com/zotoio/D20-games) (this repo) | Public monorepo of playable example games and the `d20.zoto.io` showcase; keeps only hints, version floors, Spec System config, and public-safe CRUX memories. |

## Required User-Level Plugins

Minimum versions live in [`.zoto/plugins.json`](../.zoto/plugins.json) (newer compatible releases work without repo edits):

| Plugin | Min Version | Upstream Source | Highlights |
| --- | --- | --- | --- |
| `open-game-studio` | `1.2.0` | `zotoio/D20` (synced commit `8ca7ccacaf8e4da6ecaa47adb0a230a0c61b97fd`) | 19 game-dev skills, security/session/post-edit hooks, `d20-open-game-studio` stdio MCP, `/D20-inception` |
| `crux-compress` | `2.11.8` | `zotoio/CRUX-Compress` (`v2.11.8`) | CRUX compression, memory commands/agents/skills, user-level Python memory hooks |
| `zoto-spec-system` | `0.10.0` | `zotoio/zoto-agents` (`plugins/zoto-spec-system`) | `/z-spec-*` spec creation, judging, execution, `/D20-inception` handoff, on-stop hook |

**Prerequisites:** Node.js `>= 22.18` (tested on `v22.24.0`), pnpm `10.x` (`pnpm@10.33.4`), Python `>= 3.10` (`python3` on `PATH`, tested on `3.12.3`), and `PyYAML` (`>= 6.0`, tested on `6.0.1`).

## CRUX Memories (Project + User Scope)

CRUX memories are enabled in `.crux/crux-memories.json` and wired into `.zoto/spec-system/config.yml` (`extensions.memory.enabled: true`, `plugin: crux-memories`). See [`memories/README.md`](../memories/README.md).

- **Recall both project and user memories:** At the start of work, check **both** this repo's `.crux/memory-index.yml` (`/crux-recall` or `crux-memories` MCP) **and** user-level `~/.crux/memory-index.yml` when cross-repo context applies. Inside a CRUX-enabled repo (`.crux/crux-memories.json`), the `crux-memories` MCP server returns **only project memories** and does not merge `~/.crux/memories`.
- **Annotate inline:** Cite memories that inform your work as `[memory:{title}]` so the user-level `afterAgentResponse` hook tracks references in `.crux/reference-tracking/`.
- **Record as you go:** Capture durable decisions, changes, security scan results, and unresolved issues with `/crux-remember` (or `/crux-dream` after `/z-spec-execute`), updating existing topics in place and rebuilding `.crux/memory-index.yml`.
- **Public repo hygiene:** Never commit secrets, tokens, personal data, or private machine paths into memories or trackers.

## User-Level Hooks

`user-plugins.mjs install` registers all three plugins' hooks at user level (`~/.cursor/plugins/local/<plugin>/hooks/hooks.json`):

- **`open-game-studio`** (`node`): `sessionStart` engine detection, `beforeShellExecution` / `PreToolUse` security guard (blocks `.env` reads, destructive shell/git, `--api-key`, piped `curl`-to-shell/Python installers, non-loopback dev/AI binds, unconfirmed live publish), and `afterFileEdit` / `PostToolUse` dependency/config checks.
- **`crux-compress`** (`python3`): `sessionStart` nudges, `afterFileEdit` (`crux-detect-changes.py`, `crux-detect-memory-changes.py`), and `afterAgentResponse` (`crux-track-memory-references.py`).
- **`zoto-spec-system`** (`node`): `sessionStart` spec nudge and `stop` status consistency check.

Keep Cursor Hooks enabled in Cursor Settings and `python3` + `node` on `PATH`. **Do not** copy `.cursor/hooks/` into `D20-games` (that runs every hook twice).

## MCP Servers & Credentials

- **`d20-open-game-studio` (stdio MCP):** Registered in `~/.cursor/mcp.json` by `user-plugins.mjs install`. Exposes 7 tools (`d20_handoff_validate`, `d20_handoff_compile`, `d20_batch_start`, `d20_batch_await`, `d20_workflow_execute`, `d20_workflow_compose`, `d20_external_skill_check`), confining paths strictly to `project_root`. Local NVIDIA GPUs and Linux are **optional** (see [HARDWARE-EXPECTATIONS.md](HARDWARE-EXPECTATIONS.md)); if used, the shared GPU root defaults to `~/.local/share/ogs-local-gpu` (`OGS_LOCAL_GPU_ROOT` override) and ComfyUI binds to `127.0.0.1` only.
- **`crux-memories` (optional semantic-search MCP):** Installed and registered in `~/.cursor/mcp.json` via `user-plugins.mjs install --install-crux-mcp` (or `update --ref main --install-crux-mcp`).
- **`d20-decision-organism` (optional repo stdio MCP):** `pnpm organism:mcp` serves graph query, trifoil rank, force-directed layout, and local telemetry tools. Register it at user level if wanted. It is not vendored into `.cursor/`.
- **Environment variables only:** Supply any optional credentials (`HF_TOKEN`, `ACESTEP_API_KEY`, paid asset API keys) via environment variables — never committed, never via `--api-key` CLI flags, and never in plaintext config files.
- **Approval required for editor MCPs:** Never auto-enable Blender MCP, Unity MCP, Unreal EngineWire MCP, or Genex Desktop native plugins without explicit user approval.
- **Telemetry:** D20 skill, hook, and MCP usage is recorded locally under `.d20/telemetry/`. Central OTEL export is opt-in via `D20_TELEMETRY_OPT_IN=1` and either `D20_OTEL_ENDPOINT` or `D20_OTEL_USE_BOTZ=1` for `https://mcp.botz.ai`. mcp.botz.ai requires GitHub SSO and a valid approved account.

## Verification & Repo Checks

```bash
pnpm check:plugins                                  # validate repo scaffolding + report user-level plugins
pnpm check:plugins --require-installed              # fail if any user-level plugin is missing/outdated
pnpm check:plugins --smoke-mcp --smoke-hooks        # smoke-test D20 MCP + installed hooks
pnpm check                                          # full repo lint, typecheck, tests, build, scan:public
```

Non-standard plugin locations can be supplied via `D20_PLUGIN_ROOT`, `CRUX_PLUGIN_ROOT`, `ZOTO_SPEC_PLUGIN_ROOT`, or `--plugin-root <dir>`.

## Security Guards & Third-Party Notices

Keep D20's security defaults intact: loopback binds (`127.0.0.1`), `vite >= 8.3.7` (`GHSA-p4f5-76q4-ffq7`), `@capacitor/android|ios >= 8.5.1` / `9.x` (`CVE-2026-103922`), Tauri `>= 2.11.1` with explicit strict CSP, no Godot `str_to_var()` on untrusted inputs, never install `weedsjs`/`pixelfx` by npm name, confirm paid API calls and live publishing, and review model-weight licenses separately from code licenses.

Full upstream audits and licenses for all 44 game-dev repositories live in [`zotoio/D20/SECURITY-REVIEW.md`](https://github.com/zotoio/D20/blob/main/SECURITY-REVIEW.md) and [`zotoio/D20/THIRD_PARTY_NOTICES.md`](https://github.com/zotoio/D20/blob/main/THIRD_PARTY_NOTICES.md). `open-game-studio`, `crux-compress` (`zotoio/CRUX-Compress`), and `zoto-spec-system` (`zotoio/zoto-agents`) are each MIT-licensed.
