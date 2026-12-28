# D20-games Repository Memories (CRUX Compress)

Project-local **CRUX Compress** memory scaffolding for this public monorepo. Durable, public-safe notes for humans and AI assistants working across `D20-games`.

| Path | Purpose |
| --- | --- |
| `memories/{type}/*.memory.md` | Memory bodies (YAML frontmatter + markdown) |
| `.crux/crux-memories.json` | Memory feature flags and storage paths (`enableMemories` is `"true"`) |
| `.crux/memory-index.yml` | Generated priority index — check here first at session start |
| `.crux/reference-tracking/` | Reference counts updated by the user-level CRUX `afterAgentResponse` hook |
| `CRUX.md` | Read-only CRUX specification |

All CRUX commands, skills, agents, rules, and hooks come from the **user-level** `crux-compress` plugin installed via [zotoio/zoto-agents](https://github.com/zotoio/zoto-agents/blob/main/docs/user-level-install.md) — do **not** vendor them into `.cursor/`. See [docs/AGENT-PLUGINS.md](../docs/AGENT-PLUGINS.md).

## Recall (Start of Work)

1. Check **both** project memories (`.crux/memory-index.yml`, `/crux-recall`, or the `crux-memories` MCP server) **and** user-level `~/.crux/memory-index.yml` when cross-repo context applies — inside a CRUX-enabled repo, `crux-memories` MCP returns only project memories and does not merge `~/.crux/memories`.
2. Read the matching `memories/{type}/{slug}.memory.md` file(s).
3. Cite memories that influenced your work inline as `[memory:{title}]` so the user-level CRUX `afterAgentResponse` hook tracks references automatically.

## Record (As You Go)

1. Search `.crux/memory-index.yml` first — **update an existing memory in place** (bump `modified`) rather than creating duplicates.
2. Record durable **decisions**, **what changed**, **security scan scope/results**, and **unresolved issues** using `/crux-remember` (or `/crux-dream` after `/z-spec-execute`).
3. Rebuild the index whenever memories change (requires Python 3 + PyYAML):

```bash
python3 /path/to/crux-compress/skills/crux-skill-memory-index/scripts/memory-index.py \
  --config .crux/crux-memories.json
```

4. Commit updated `memories/**/*.memory.md` and `.crux/memory-index.yml` together.

## Public Repository Rules

**Never commit** secrets, API keys, tokens, credentials, personal data, or private machine paths into memories or trackers. `D20-games` is a public repository.
