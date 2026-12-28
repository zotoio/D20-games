---
id: "d20ec01"
title: "D20 three-repository ecosystem and user-level plugin architecture"
description: "zotoio/D20 is the canonical plugin source; zotoio/zoto-agents is the public marketplace distributing open-game-studio, crux-compress, and zoto-spec-system as user-level plugins; zotoio/D20-games is the public example-games monorepo and never vendors plugins."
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
| `zotoio/D20` | Canonical upstream plugin source that aggregates 44 reviewed OSS game-making tools and optional local-GPU / Hugging Face model pipelines into the Open Game Studio toolchain. |
| `zotoio/zoto-agents` | Public agent plugin marketplace publishing `open-game-studio` (`plugins/open-game-studio`), `crux-compress` (`plugins/crux-compress`), and `zoto-spec-system` (`plugins/zoto-spec-system`) for Cursor, Claude Code, and Codex. |
| `zotoio/D20-games` | Public monorepo of playable example games and the `d20.zoto.io` showcase built by the D20 team. |

## User-Level Plugin Decision

- Install `open-game-studio` (`>= 1.2.0`), `crux-compress` (`>= 2.11.8`), and `zoto-spec-system` (`>= 0.10.0`) as **user-level plugins** from the `zotoio/zoto-agents` marketplace on each workstation.
- **Do not vendor or duplicate** plugin hooks, skills, agents, commands, or rules into `.cursor/` inside `D20-games` (vendoring duplicates agent loading and runs every hook twice).
- `D20-games` keeps only short agent hints (`AGENTS.md`, `CLAUDE.md`, `docs/AGENT-PLUGINS.md`), the pinned version manifest (`.zoto/plugins.json`), project-local CRUX memory scaffolding (`.crux/`, `CRUX.md`, `memories/`), and Spec System config (`.zoto/spec-system/config.yml`).
- Run `pnpm check:plugins` to verify repo scaffolding and detect missing or outdated user-level plugins.

## Security Boundaries

- `D20-games` is **public**: never commit secrets, tokens, personal data, or private machine paths into code, configs, or memories.
- All MCP or model credentials must come from environment variables only.
- Keep D20's security hooks intact; never auto-enable editor MCPs or bypass user approval gates.
