#!/usr/bin/env node
// Verifies D20-games project-local plugin hints, CRUX memories, Spec System config,
// and probes installed user-level plugins from zotoio/zoto-agents.
import path from "node:path";
import {
  checkRepoScaffolding,
  discoverUserPlugins,
  loadPluginPins,
  smokeTestD20Mcp,
  smokeTestInstalledHooks,
} from "./lib/plugins-check.ts";

const repoRoot = path.resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);

const jsonOut = args.includes("--json");
const requireInstalled = args.includes("--require-installed") || args.includes("--strict");
const smokeMcp = args.includes("--smoke-mcp");
const smokeHooks = args.includes("--smoke-hooks");

const extraRoots = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--plugin-root" && args[i + 1]) {
    extraRoots.push(path.resolve(args[i + 1]));
    i++;
  }
}

const pins = loadPluginPins(repoRoot);
const repo = checkRepoScaffolding(repoRoot, pins);
const userPlugins = discoverUserPlugins(pins, { extraRoots });

let mcpResult = null;
if (smokeMcp) {
  const d20 = userPlugins.find((p) => p.name === "open-game-studio" && p.pluginRoot);
  mcpResult = d20?.pluginRoot
    ? smokeTestD20Mcp(d20.pluginRoot)
    : { ok: false, tools: [], missingTools: [], error: "open-game-studio user-level plugin not found for --smoke-mcp" };
}

const hookResults = smokeHooks ? smokeTestInstalledHooks(userPlugins, repoRoot) : [];

const missingOrOutdated = userPlugins.filter((p) => p.status !== "ok");
const ok =
  repo.ok &&
  (!requireInstalled || missingOrOutdated.length === 0) &&
  (!smokeMcp || Boolean(mcpResult?.ok)) &&
  (!smokeHooks || hookResults.every((r) => r.ok));

const payload = {
  ok,
  marketplace: pins.marketplace,
  repo,
  userPlugins,
  ...(smokeMcp ? { mcpSmoke: mcpResult } : {}),
  ...(smokeHooks ? { hookSmoke: hookResults } : {}),
};

if (jsonOut) {
  console.log(JSON.stringify(payload, null, 2));
} else {
  console.log(`D20-games plugin check (marketplace: ${pins.marketplace.repo} @ ${pins.marketplace.pinnedCommit.slice(0, 12)})`);
  console.log(`Repo scaffolding: ${repo.ok ? "OK" : "FAILED"} (${repo.memoriesFound.length} CRUX memories indexed)`);
  for (const err of repo.errors) console.error(`  ERROR: ${err}`);
  for (const warn of repo.warnings) console.warn(`  WARN: ${warn}`);

  console.log("\nUser-level plugins:");
  for (const p of userPlugins) {
    const versionInfo = p.installedVersion ? `${p.installedVersion} (min ${p.requiredVersion})` : `not found (min ${p.requiredVersion})`;
    const extras = p.pluginRoot ? ` [hooks=${p.hasHooks}, mcp=${p.hasMcp}, skills=${p.skillsCount}]` : "";
    console.log(`  - ${p.name}: ${p.status.toUpperCase()} — ${versionInfo}${extras}`);
  }

  if (missingOrOutdated.length > 0) {
    console.log("\nInstall or update missing/outdated user-level plugins from zotoio/zoto-agents:");
    console.log("  Cursor:      Settings -> Plugins -> add marketplace zotoio/zoto-agents, install open-game-studio, crux-compress, zoto-spec-system");
    console.log("  Claude Code: /plugin marketplace add zotoio/zoto-agents && /plugin install open-game-studio@zoto-agents crux-compress@zoto-agents zoto-spec-system@zoto-agents");
    console.log("  Codex:       codex plugin marketplace add zotoio/zoto-agents (then install via /plugins)");
  }

  if (mcpResult) {
    console.log(`\nD20 MCP smoke test: ${mcpResult.ok ? "PASSED" : "FAILED"}`);
    if (mcpResult.ok) {
      console.log(`  Server: ${mcpResult.serverName}@${mcpResult.serverVersion} (protocol ${mcpResult.protocolVersion}), ${mcpResult.tools.length} tools`);
    } else if (mcpResult.error) {
      console.error(`  ERROR: ${mcpResult.error}`);
    }
  }

  if (hookResults.length > 0) {
    console.log("\nHook smoke tests:");
    for (const h of hookResults) {
      console.log(`  - ${h.plugin}: ${h.ok ? "PASSED" : "FAILED"}${h.checks.length ? ` (${h.checks.join("; ")})` : ""}`);
      if (h.error) console.error(`    ERROR: ${h.error}`);
    }
  }
}

process.exit(ok ? 0 : 1);
