import { spawnSync } from "node:child_process";
import { type Dirent, existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";

export interface PluginPin {
  name: string;
  displayName: string;
  minVersion: string;
  marketplacePath: string;
  upstreamRepo: string;
  upstreamUrl: string;
  syncedCommit?: string;
  license: string;
  envOverride: string;
  provides: {
    skills?: number;
    hooks?: boolean;
    mcpServer?: string;
    mcpServerOptional?: string;
    commands?: string[];
  };
}

export interface PluginPinsManifest {
  schemaVersion: number;
  installMode: "user-level";
  marketplace: {
    name: string;
    repo: string;
    url: string;
    ref: string;
    installerScript: string;
    installedHelper: string;
    installerDocs: string;
  };
  repositories: Record<string, { repo: string; url: string; role: string }>;
  plugins: PluginPin[];
}

export interface RepoScaffoldingResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  memoriesFound: string[];
  vendoredDuplicates: string[];
}

export interface DiscoveredPlugin {
  name: string;
  requiredVersion: string;
  status: "ok" | "outdated" | "missing";
  installedVersion: string | null;
  pluginRoot: string | null;
  manifestPath: string | null;
  hasHooks: boolean;
  hasMcp: boolean;
  skillsCount: number;
}

export interface McpSmokeResult {
  ok: boolean;
  serverName?: string;
  serverVersion?: string;
  protocolVersion?: string;
  tools: string[];
  missingTools: string[];
  error?: string;
}

export interface HookSmokeResult {
  plugin: string;
  ok: boolean;
  checks: string[];
  error?: string;
}

export const EXPECTED_D20_MCP_TOOLS = [
  "d20_handoff_validate",
  "d20_handoff_compile",
  "d20_batch_start",
  "d20_batch_await",
  "d20_workflow_execute",
  "d20_workflow_compose",
  "d20_external_skill_check",
] as const;

const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)(?:[-+][A-Za-z0-9.-]+)?$/;
const SHA40_RE = /^[0-9a-f]{40}$/;

export function parseSemver(version: string): [number, number, number] | null {
  const match = SEMVER_RE.exec(String(version).trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function semverGte(installed: string, required: string): boolean {
  const a = parseSemver(installed);
  const b = parseSemver(required);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return true;
}

export function loadPluginPins(repoRoot: string): PluginPinsManifest {
  const manifestPath = path.join(repoRoot, ".zoto", "plugins.json");
  if (!existsSync(manifestPath)) {
    throw new Error(`Missing plugin pin manifest: ${manifestPath}`);
  }
  const raw = JSON.parse(readFileSync(manifestPath, "utf8")) as PluginPinsManifest;
  if (raw.schemaVersion !== 1 || raw.installMode !== "user-level") {
    throw new Error("Invalid .zoto/plugins.json: expected schemaVersion=1 and installMode='user-level'");
  }
  if (!raw.marketplace?.repo || !raw.marketplace?.installerScript || !raw.marketplace?.installedHelper) {
    throw new Error("Invalid .zoto/plugins.json: marketplace must declare repo, installerScript, and installedHelper");
  }
  if (!Array.isArray(raw.plugins) || raw.plugins.length === 0) {
    throw new Error("Invalid .zoto/plugins.json: plugins must be a non-empty array");
  }
  for (const p of raw.plugins) {
    if (!parseSemver(p.minVersion)) {
      throw new Error(`Invalid minVersion for plugin ${p.name}: ${p.minVersion}`);
    }
    if (p.syncedCommit !== undefined && !SHA40_RE.test(p.syncedCommit)) {
      throw new Error(`Invalid syncedCommit SHA for plugin ${p.name}`);
    }
  }
  return raw;
}

function listMemoryFiles(dir: string, repoRoot: string): string[] {
  if (!existsSync(dir)) return [];
  const results: string[] = [];
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      results.push(...listMemoryFiles(full, repoRoot));
    } else if (ent.isFile() && (ent.name.endsWith(".memory.md") || ent.name.endsWith(".memory.crux.md"))) {
      results.push(path.relative(repoRoot, full).split(path.sep).join("/"));
    }
  }
  return results.sort();
}

export function findVendoredPluginDuplicates(repoRoot: string): string[] {
  const suspicious: string[] = [];
  const directChecks = [
    ".cursor/plugins",
    ".cursor/hooks",
    ".cursor/hooks.json",
    ".cursor/rules/_CRUX-RULE.mdc",
    ".cursor/rules/crux",
    ".cursor/agents/crux",
    ".cursor/commands/crux",
    ".cursor/skills/crux",
  ];
  for (const rel of directChecks) {
    if (existsSync(path.join(repoRoot, rel))) {
      suspicious.push(rel);
    }
  }

  for (const bucket of [".cursor/agents", ".cursor/commands", ".cursor/skills", ".cursor/rules"]) {
    const fullBucket = path.join(repoRoot, bucket);
    if (!existsSync(fullBucket)) continue;
    for (const ent of readdirSync(fullBucket, { withFileTypes: true })) {
      if (/^(crux|zoto-spec|d20|open-game-studio)/i.test(ent.name)) {
        suspicious.push(`${bucket}/${ent.name}`);
      }
    }
  }
  return [...new Set(suspicious)].sort();
}

export function checkRepoScaffolding(repoRoot: string, pins: PluginPinsManifest): RepoScaffoldingResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const cruxPin = pins.plugins.find((p) => p.name === "crux-compress");
  const minCruxVersion = cruxPin?.minVersion ?? "2.11.8";

  // 1. CRUX.md + .crux/crux.json (must match each other and satisfy >= minVersion)
  const cruxSpecPath = path.join(repoRoot, "CRUX.md");
  const cruxJsonPath = path.join(repoRoot, ".crux", "crux.json");
  let specVersion: string | null = null;
  let jsonVersion: string | null = null;

  if (!existsSync(cruxSpecPath)) {
    errors.push("Missing CRUX.md at repo root (run init-crux or /z-crux-init)");
  } else {
    const specText = readFileSync(cruxSpecPath, "utf8");
    const m = /^version:\s*([0-9]+\.[0-9]+\.[0-9]+[^\s]*)/m.exec(specText);
    specVersion = m?.[1] ?? null;
    if (!specVersion || !semverGte(specVersion, minCruxVersion)) {
      errors.push(`CRUX.md version (${specVersion ?? "missing"}) must be >= ${minCruxVersion}`);
    }
  }

  if (!existsSync(cruxJsonPath)) {
    errors.push("Missing .crux/crux.json");
  } else {
    const cruxJson = JSON.parse(readFileSync(cruxJsonPath, "utf8")) as { version?: string };
    jsonVersion = cruxJson.version ?? null;
    if (!jsonVersion || !semverGte(jsonVersion, minCruxVersion)) {
      errors.push(`.crux/crux.json version (${jsonVersion ?? "missing"}) must be >= ${minCruxVersion}`);
    }
  }

  if (specVersion && jsonVersion && specVersion !== jsonVersion) {
    errors.push(`CRUX.md (${specVersion}) and .crux/crux.json (${jsonVersion}) versions do not match`);
  }

  // 2. .crux/crux-memories.json
  const memCfgPath = path.join(repoRoot, ".crux", "crux-memories.json");
  if (!existsSync(memCfgPath)) {
    errors.push("Missing .crux/crux-memories.json");
  } else {
    const cfg = JSON.parse(readFileSync(memCfgPath, "utf8")) as {
      flags?: Array<Record<string, string>>;
      cruxMemories?: { storage?: { memoriesDir?: string; indexFile?: string } };
    };
    const flags = Object.assign({}, ...(cfg.flags ?? [])) as Record<string, string>;
    if (flags.enableMemories !== "true") {
      errors.push('.crux/crux-memories.json must set flags.enableMemories to "true"');
    }
    if (cfg.cruxMemories?.storage?.memoriesDir !== "memories") {
      errors.push('.crux/crux-memories.json storage.memoriesDir should be "memories"');
    }
    if (cfg.cruxMemories?.storage?.indexFile !== ".crux/memory-index.yml") {
      errors.push('.crux/crux-memories.json storage.indexFile should be ".crux/memory-index.yml"');
    }
  }

  // 3. memories/ + .crux/memory-index.yml sync
  const memoriesFound = listMemoryFiles(path.join(repoRoot, "memories"), repoRoot);
  if (memoriesFound.length === 0) {
    errors.push("No *.memory.md files found under memories/");
  }
  for (const rel of memoriesFound) {
    const text = readFileSync(path.join(repoRoot, rel), "utf8");
    if (!text.startsWith("---\n")) {
      errors.push(`Memory file missing YAML frontmatter: ${rel}`);
      continue;
    }
    const endIdx = text.indexOf("\n---\n", 4);
    if (endIdx < 0) {
      errors.push(`Memory file frontmatter not terminated: ${rel}`);
      continue;
    }
    const fm = text.slice(4, endIdx);
    for (const key of ["id:", "title:", "description:", "type:", "created:", "modified:", "tags:"]) {
      if (!fm.includes(key)) {
        errors.push(`Memory file ${rel} missing frontmatter field ${key}`);
      }
    }
  }

  const indexPath = path.join(repoRoot, ".crux", "memory-index.yml");
  if (!existsSync(indexPath)) {
    errors.push("Missing .crux/memory-index.yml");
  } else {
    const indexText = readFileSync(indexPath, "utf8");
    for (const rel of memoriesFound) {
      if (!indexText.includes(`file: ${rel}`)) {
        errors.push(`.crux/memory-index.yml is out of sync (missing ${rel})`);
      }
    }
    const indexedFiles = [...indexText.matchAll(/^\s+file:\s+(.+)$/gm)].map((m) => m[1].trim());
    for (const rel of indexedFiles) {
      if (!existsSync(path.join(repoRoot, rel))) {
        errors.push(`.crux/memory-index.yml references missing file: ${rel}`);
      }
    }
  }

  // 4. .zoto/spec-system/config.yml
  const specCfgPath = path.join(repoRoot, ".zoto", "spec-system", "config.yml");
  if (!existsSync(specCfgPath)) {
    errors.push("Missing .zoto/spec-system/config.yml");
  } else {
    const specText = readFileSync(specCfgPath, "utf8");
    if (!/^\s*enabled:\s*true\b/m.test(specText) || !/^\s*plugin:\s*crux-memories\b/m.test(specText)) {
      errors.push(".zoto/spec-system/config.yml must enable extensions.memory (enabled: true, plugin: crux-memories)");
    }
  }

  // 4b. Decision organism graph, CLI, and MCP stay in-repo; plugins stay user-level.
  for (const rel of [
    "docs/decision-organism.md",
    "docs/decision-organism.graph.json",
    "docs/decision-organism.schema.json",
    "scripts/organism.mjs",
    "scripts/organism-mcp.mjs",
    "scripts/hooks/d20-telemetry.mjs",
  ]) {
    if (!existsSync(path.join(repoRoot, rel))) {
      errors.push(`Missing ${rel}`);
    }
  }

  // 5. Agent hint files (AGENTS.md, CLAUDE.md, docs/AGENT-PLUGINS.md, memories/README.md)
  const agentsPath = path.join(repoRoot, "AGENTS.md");
  if (!existsSync(agentsPath)) {
    errors.push("Missing AGENTS.md");
  } else {
    const agentsText = readFileSync(agentsPath, "utf8");
    if (!agentsText.includes('<CRUX agents="always">') || !agentsText.includes("</CRUX>")) {
      errors.push('AGENTS.md missing <CRUX agents="always">...</CRUX> block');
    }
    for (const needle of [
      "zotoio/zoto-agents",
      "open-game-studio",
      "crux-compress",
      "zoto-spec-system",
      "user-plugins.mjs",
      ".crux/memory-index.yml",
      "~/.crux",
      "[memory:{title}]",
      "docs/AGENT-PLUGINS.md",
    ]) {
      if (!agentsText.includes(needle)) {
        errors.push(`AGENTS.md missing expected hint/reference: ${needle}`);
      }
    }
  }

  for (const rel of ["CLAUDE.md", "docs/AGENT-PLUGINS.md", "memories/README.md"]) {
    const full = path.join(repoRoot, rel);
    if (!existsSync(full)) {
      errors.push(`Missing documentation file: ${rel}`);
    } else {
      const text = readFileSync(full, "utf8");
      if (!text.includes("zotoio/zoto-agents")) {
        errors.push(`${rel} should reference zotoio/zoto-agents`);
      }
      if (/curl\b[^\n]*\|\s*(?:python3?|sh|bash)\b/.test(text)) {
        errors.push(`${rel} must not recommend curl piped to an interpreter (blocked by D20 security guard)`);
      }
    }
  }

  // 6. Ensure no vendored duplicate plugins in .cursor/
  const vendoredDuplicates = findVendoredPluginDuplicates(repoRoot);
  if (vendoredDuplicates.length > 0) {
    errors.push(`Vendored plugin duplicates detected in repo (install at user level instead): ${vendoredDuplicates.join(", ")}`);
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    memoriesFound,
    vendoredDuplicates,
  };
}

interface PluginCandidate {
  name: string;
  version: string;
  pluginRoot: string;
  manifestPath: string;
  mtimeMs: number;
}

const MANIFEST_REL_PATHS = [
  ".cursor-plugin/plugin.json",
  ".claude-plugin/plugin.json",
  "plugin.json",
];

function readManifestInDir(dir: string): PluginCandidate | null {
  for (const rel of MANIFEST_REL_PATHS) {
    const full = path.join(dir, rel);
    if (!existsSync(full)) continue;
    try {
      const parsed = JSON.parse(readFileSync(full, "utf8")) as { name?: string; version?: string };
      if (typeof parsed.name === "string" && typeof parsed.version === "string") {
        return {
          name: parsed.name,
          version: parsed.version,
          pluginRoot: dir,
          manifestPath: full,
          mtimeMs: statSync(full).mtimeMs,
        };
      }
    } catch {
      // ignore unreadable/malformed candidate outside our manifest
    }
  }
  return null;
}

function scanForPlugins(dir: string, depth: number, wanted: Set<string>, out: PluginCandidate[], visited: Set<string>): void {
  if (depth < 0 || !existsSync(dir)) return;
  const resolved = path.resolve(dir);
  if (visited.has(resolved)) return;
  visited.add(resolved);

  const direct = readManifestInDir(resolved);
  if (direct && wanted.has(direct.name)) {
    out.push(direct);
    return;
  }

  if (depth === 0) return;
  let entries: Dirent[];
  try {
    entries = readdirSync(resolved, { withFileTypes: true });
  } catch {
    return;
  }
  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    if (ent.name === "node_modules" || ent.name === ".git" || ent.name === "dist") continue;
    scanForPlugins(path.join(resolved, ent.name), depth - 1, wanted, out, visited);
  }
}

export function defaultUserPluginRoots(env: NodeJS.ProcessEnv = process.env, homeDir: string = os.homedir()): string[] {
  const codexHome = env.CODEX_HOME ?? path.join(homeDir, ".codex");
  return [
    env.D20_PLUGIN_ROOT,
    env.CRUX_PLUGIN_ROOT,
    env.ZOTO_SPEC_PLUGIN_ROOT,
    path.join(homeDir, ".cursor", "plugins", "local"),
    path.join(homeDir, ".cursor", "plugins", "cache"),
    path.join(homeDir, ".cursor", "plugins"),
    path.join(homeDir, ".claude", "plugins"),
    path.join(codexHome, "plugins", "local"),
    path.join(codexHome, "plugins"),
  ].filter((p): p is string => Boolean(p && p.trim().length > 0));
}

function countSkillDirs(pluginRoot: string): number {
  const skillsDir = path.join(pluginRoot, "skills");
  if (!existsSync(skillsDir)) return 0;
  let count = 0;
  for (const ent of readdirSync(skillsDir, { withFileTypes: true })) {
    if (ent.isDirectory() && existsSync(path.join(skillsDir, ent.name, "SKILL.md"))) {
      count++;
    }
  }
  return count;
}

export function discoverUserPlugins(
  pins: PluginPinsManifest,
  options: { roots?: string[]; extraRoots?: string[]; env?: NodeJS.ProcessEnv; homeDir?: string } = {},
): DiscoveredPlugin[] {
  const roots = [
    ...(options.extraRoots ?? []),
    ...(options.roots ?? defaultUserPluginRoots(options.env, options.homeDir)),
  ];
  const wanted = new Set(pins.plugins.map((p) => p.name));
  const candidates: PluginCandidate[] = [];
  const visited = new Set<string>();

  for (const root of roots) {
    scanForPlugins(root, 5, wanted, candidates, visited);
  }

  return pins.plugins.map((pin): DiscoveredPlugin => {
    const matches = candidates.filter((c) => c.name === pin.name);
    if (matches.length === 0) {
      return {
        name: pin.name,
        requiredVersion: pin.minVersion,
        status: "missing",
        installedVersion: null,
        pluginRoot: null,
        manifestPath: null,
        hasHooks: false,
        hasMcp: false,
        skillsCount: 0,
      };
    }

    matches.sort((a, b) => {
      const va = parseSemver(a.version) ?? [0, 0, 0];
      const vb = parseSemver(b.version) ?? [0, 0, 0];
      for (let i = 0; i < 3; i++) {
        if (va[i] !== vb[i]) return vb[i] - va[i];
      }
      return b.mtimeMs - a.mtimeMs;
    });

    const best = matches[0];
    const ok = semverGte(best.version, pin.minVersion);
    return {
      name: pin.name,
      requiredVersion: pin.minVersion,
      status: ok ? "ok" : "outdated",
      installedVersion: best.version,
      pluginRoot: best.pluginRoot,
      manifestPath: best.manifestPath,
      hasHooks: existsSync(path.join(best.pluginRoot, "hooks", "hooks.json")) || existsSync(path.join(best.pluginRoot, "hooks.json")),
      hasMcp: existsSync(path.join(best.pluginRoot, "mcp.json")),
      skillsCount: countSkillDirs(best.pluginRoot),
    };
  });
}

export function smokeTestD20Mcp(
  pluginRoot: string,
  options: { pythonBin?: string; serverScript?: string; timeoutMs?: number } = {},
): McpSmokeResult {
  const pythonBin = options.pythonBin ?? "python3";
  const serverScript = options.serverScript ?? path.join(pluginRoot, "skills", "ai-asset-pipeline", "mcp", "d20_mcp_server.py");
  if (!existsSync(serverScript)) {
    return {
      ok: false,
      tools: [],
      missingTools: [...EXPECTED_D20_MCP_TOOLS],
      error: `MCP server script not found: ${serverScript}`,
    };
  }

  const messages = [
    {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2024-11-05",
        capabilities: {},
        clientInfo: { name: "d20-games-check-plugins", version: "1.0.0" },
      },
    },
    { jsonrpc: "2.0", method: "notifications/initialized" },
    { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} },
  ];

  const res = spawnSync(pythonBin, [serverScript], {
    cwd: pluginRoot,
    input: `${messages.map((m) => JSON.stringify(m)).join("\n")}\n`,
    encoding: "utf8",
    timeout: options.timeoutMs ?? 15000,
  });

  if (res.error) {
    return { ok: false, tools: [], missingTools: [...EXPECTED_D20_MCP_TOOLS], error: String(res.error) };
  }
  if (res.status !== 0) {
    return {
      ok: false,
      tools: [],
      missingTools: [...EXPECTED_D20_MCP_TOOLS],
      error: `MCP server exited ${res.status}: ${(res.stderr || "").trim()}`,
    };
  }

  const lines = (res.stdout || "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  let serverName: string | undefined;
  let serverVersion: string | undefined;
  let protocolVersion: string | undefined;
  let tools: string[] = [];

  for (const line of lines) {
    let msg: { id?: number; result?: Record<string, unknown> };
    try {
      msg = JSON.parse(line) as { id?: number; result?: Record<string, unknown> };
    } catch {
      continue;
    }
    if (msg.id === 1 && msg.result) {
      protocolVersion = String(msg.result.protocolVersion ?? "");
      const info = msg.result.serverInfo as { name?: string; version?: string } | undefined;
      serverName = info?.name;
      serverVersion = info?.version;
    }
    if (msg.id === 2 && msg.result && Array.isArray(msg.result.tools)) {
      tools = (msg.result.tools as Array<{ name?: string }>)
        .map((t) => t.name)
        .filter((n): n is string => typeof n === "string");
    }
  }

  const missingTools = EXPECTED_D20_MCP_TOOLS.filter((t) => !tools.includes(t));
  return {
    ok: Boolean(serverName && missingTools.length === 0),
    serverName,
    serverVersion,
    protocolVersion,
    tools,
    missingTools,
    error: !serverName
      ? "MCP initialize response missing serverInfo.name"
      : missingTools.length > 0
        ? `Missing expected MCP tools: ${missingTools.join(", ")}`
        : undefined,
  };
}

export function smokeTestInstalledHooks(discovered: DiscoveredPlugin[], repoRoot: string): HookSmokeResult[] {
  const results: HookSmokeResult[] = [];

  const d20 = discovered.find((d) => d.name === "open-game-studio" && d.pluginRoot);
  if (d20?.pluginRoot) {
    const checks: string[] = [];
    const guardPath = path.join(d20.pluginRoot, "hooks", "security-guard.mjs");
    const sessionPath = path.join(d20.pluginRoot, "hooks", "session-context.mjs");
    if (!existsSync(guardPath) || !existsSync(sessionPath)) {
      results.push({ plugin: "open-game-studio", ok: false, checks, error: "Missing hooks/security-guard.mjs or hooks/session-context.mjs" });
    } else {
      const envRead = spawnSync(process.execPath, [guardPath], {
        cwd: d20.pluginRoot,
        input: JSON.stringify({
          hook_event_name: "PreToolUse",
          session_id: "smoke",
          cwd: repoRoot,
          tool_use_id: "smoke-1",
          tool_name: "Read",
          tool_input: { path: path.join(repoRoot, ".env.local") },
          tool_profile: { name: "file.read", input: { path: path.join(repoRoot, ".env.local") } },
        }),
        encoding: "utf8",
        timeout: 10000,
      });
      const forcePush = spawnSync(process.execPath, [guardPath], {
        cwd: d20.pluginRoot,
        input: JSON.stringify({
          hook_event_name: "PreToolUse",
          session_id: "smoke",
          cwd: repoRoot,
          tool_use_id: "smoke-2",
          tool_name: "Shell",
          tool_input: { command: "git push --force origin main" },
          tool_profile: { name: "shell", input: { command: "git push --force origin main" } },
        }),
        encoding: "utf8",
        timeout: 10000,
      });
      const session = spawnSync(process.execPath, [sessionPath], {
        cwd: d20.pluginRoot,
        input: JSON.stringify({ hook_event_name: "SessionStart", session_id: "smoke", cwd: repoRoot }),
        encoding: "utf8",
        timeout: 10000,
      });

      const envOut = envRead.stdout.trim() ? (JSON.parse(envRead.stdout) as { decision?: string }) : null;
      const forceOut = forcePush.stdout.trim() ? (JSON.parse(forcePush.stdout) as { decision?: string }) : null;
      const ok = envRead.status === 0 && envOut?.decision === "deny" && forcePush.status === 0 && forceOut?.decision === "deny" && session.status === 0;
      if (envOut?.decision === "deny") checks.push("security-guard denied .env.local read");
      if (forceOut?.decision === "deny") checks.push("security-guard denied git push --force");
      if (session.status === 0) checks.push("session-context exited 0");
      results.push({
        plugin: "open-game-studio",
        ok,
        checks,
        error: ok ? undefined : "One or more open-game-studio hook smoke checks failed",
      });
    }
  }

  const crux = discovered.find((d) => d.name === "crux-compress" && d.pluginRoot);
  if (crux?.pluginRoot) {
    const checks: string[] = [];
    const sessionPy = path.join(crux.pluginRoot, "hooks", "crux-session-start.py");
    if (!existsSync(sessionPy)) {
      results.push({ plugin: "crux-compress", ok: false, checks, error: "Missing hooks/crux-session-start.py" });
    } else {
      const res = spawnSync("python3", [sessionPy], {
        cwd: repoRoot,
        env: { ...process.env, CURSOR_PROJECT_DIR: repoRoot, CURSOR_PLUGIN_ROOT: crux.pluginRoot },
        input: "{}\n",
        encoding: "utf8",
        timeout: 10000,
      });
      const ok = res.status === 0;
      if (ok) checks.push("crux-session-start.py exited 0");
      results.push({
        plugin: "crux-compress",
        ok,
        checks,
        error: ok ? undefined : `crux-session-start.py exited ${res.status}: ${(res.stderr || "").trim()}`,
      });
    }
  }

  const spec = discovered.find((d) => d.name === "zoto-spec-system" && d.pluginRoot);
  if (spec?.pluginRoot) {
    const hooksJson = path.join(spec.pluginRoot, "hooks", "hooks.json");
    if (!existsSync(hooksJson)) {
      results.push({ plugin: "zoto-spec-system", ok: false, checks: [], error: "Missing hooks/hooks.json" });
    } else {
      try {
        const parsed = JSON.parse(readFileSync(hooksJson, "utf8")) as { hooks?: Record<string, unknown> };
        const ok = Boolean(parsed.hooks && typeof parsed.hooks === "object");
        results.push({
          plugin: "zoto-spec-system",
          ok,
          checks: ok ? ["hooks/hooks.json valid JSON"] : [],
          error: ok ? undefined : "Invalid hooks/hooks.json structure",
        });
      } catch (err) {
        results.push({ plugin: "zoto-spec-system", ok: false, checks: [], error: String(err) });
      }
    }
  }

  return results;
}
