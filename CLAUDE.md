# Claude Code Guide

Follow [AGENTS.md](AGENTS.md) for all workspace conventions, CRUX memory recall/recording rules, and verification commands.

Install the three required **user-level** plugins from the public [zotoio/zoto-agents](https://github.com/zotoio/zoto-agents) marketplace (do not vendor plugins into this repo):

```text
/plugin marketplace add zotoio/zoto-agents
/plugin install open-game-studio@zoto-agents
/plugin install crux-compress@zoto-agents
/plugin install zoto-spec-system@zoto-agents
```

Then run `pnpm check:plugins` and read [docs/AGENT-PLUGINS.md](docs/AGENT-PLUGINS.md) and `.crux/memory-index.yml`.
