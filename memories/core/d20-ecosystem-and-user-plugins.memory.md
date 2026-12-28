---
id: "d20ec01"
title: "D20 three-repository ecosystem and user-level plugin architecture"
description: "zotoio/D20 is the plugin source; zotoio/zoto-agents publishes open-game-studio, crux-compress, and zoto-spec-system with a single user-level installer; zotoio/D20-games is the public example-games monorepo and never vendors plugins."
type: "core"
strength: 2
created: 2026-12-28
modified: 2026-12-28
source: "d20-games-repo-setup"
tags: [d20, zoto-agents, user-plugins, crux-compress, zoto-spec-system, architecture]
---

## Three-Repository Roles

| Repository | Role |
| --- | --- |
| `zotoio/D20` | Canonical upstream plugin source aggregating open-source game tools and Hugging Face / local-GPU models into the Open Game Studio toolchain. |
| `zotoio/zoto-agents` | Public plugin publisher distributing `open-game-studio` (`plugins/open-game-studio`, synced to D20 `8ca7ccacaf8e4da6ecaa47adb0a230a0c61b97fd`), `crux-compress` (`plugins/crux-compress`), and `zoto-spec-system` (`plugins/zoto-spec-system` `0.10.0+`) via `scripts/user-plugins.mjs`. |
| `zotoio/D20-games` | Public monorepo of playable example games and the `d20.zoto.io` showcase built by the D20 team. |

## User-Level Plugin & Memory Workflow

- Install, update, and verify all three **user-level** plugins with `zoto-agents`'s `scripts/user-plugins.mjs` (`install`, optionally `--install-crux-mcp`; then `node ~/.local/share/zoto-agents/user-plugins.mjs update --ref main` and `verify`). Never pipe `curl` into `python3` (blocked by D20's security guard).
- **Do not vendor or duplicate** plugin hooks, skills, agents, commands, or rules into `.cursor/` inside `D20-games`.
- `D20-games` keeps only concise hints (`AGENTS.md`, `CLAUDE.md`, `docs/AGENT-PLUGINS.md`), minimum version requirements (`.zoto/plugins.json`), project-local CRUX memories (`.crux/`, `CRUX.md`, `memories/`), and Spec System config (`.zoto/spec-system/config.yml`).
- When recalling memories inside `D20-games`, check **both** project `.crux/memory-index.yml` (served by `crux-memories` MCP) and user-level `~/.crux/memory-index.yml`, because `crux-memories` MCP returns only project memories inside a CRUX-enabled repo.

## Security Boundaries

- `D20-games` is **public**: never commit secrets, tokens, personal data, or private machine paths into code, configs, or memories.
- All MCP or model credentials must come from environment variables only.
- Keep D20's security hooks intact; never auto-enable editor MCPs or bypass user approval gates.
