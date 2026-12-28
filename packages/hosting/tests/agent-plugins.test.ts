import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  EXPECTED_D20_MCP_TOOLS,
  checkRepoScaffolding,
  discoverUserPlugins,
  findVendoredPluginDuplicates,
  loadPluginPins,
  semverGte,
  smokeTestD20Mcp,
} from "../../../scripts/lib/plugins-check.ts";
import { scanPublicDirectory } from "../src/index.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");

const Sha40 = z.string().regex(/^[0-9a-f]{40}$/);
const Semver = z.string().regex(/^\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?$/);

const PluginPinsSchema = z
  .object({
    schemaVersion: z.literal(1),
    installMode: z.literal("user-level"),
    marketplace: z
      .object({
        name: z.literal("zoto-agents"),
        repo: z.literal("zotoio/zoto-agents"),
        url: z.literal("https://github.com/zotoio/zoto-agents"),
        ref: z.string().min(1),
        installerScript: z.literal("scripts/user-plugins.mjs"),
        installedHelper: z.literal("~/.local/share/zoto-agents/user-plugins.mjs"),
        installerDocs: z.string().url(),
      })
      .strict(),
    repositories: z
      .object({
        pluginSource: z.object({ repo: z.literal("zotoio/D20"), url: z.string().url(), role: z.string().min(10) }).strict(),
        marketplace: z.object({ repo: z.literal("zotoio/zoto-agents"), url: z.string().url(), role: z.string().min(10) }).strict(),
        examplesMonorepo: z.object({ repo: z.literal("zotoio/D20-games"), url: z.string().url(), role: z.string().min(10) }).strict(),
      })
      .strict(),
    plugins: z
      .array(
        z
          .object({
            name: z.enum(["open-game-studio", "crux-compress", "zoto-spec-system"]),
            displayName: z.string().min(1),
            minVersion: Semver,
            marketplacePath: z.string().regex(/^plugins\/[a-z0-9-]+$/),
            upstreamRepo: z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/),
            upstreamUrl: z.string().url(),
            syncedCommit: Sha40.optional(),
            license: z.literal("MIT"),
            envOverride: z.string().regex(/^[A-Z0-9_]+$/),
            provides: z
              .object({
                skills: z.number().int().positive().optional(),
                hooks: z.boolean().optional(),
                mcpServer: z.string().min(1).optional(),
                mcpServerOptional: z.string().min(1).optional(),
                commands: z.array(z.string().min(1)).optional(),
              })
              .strict(),
          })
          .strict(),
      )
      .length(3),
  })
  .strict();

const CruxVersionSchema = z.object({ version: Semver }).strict();

const CruxMemoriesConfigSchema = z.object({
  platform: z.string().min(1),
  flags: z.array(z.record(z.string(), z.enum(["true", "false"]))).min(1),
  cruxMemories: z.object({
    storage: z.object({
      memoriesDir: z.literal("memories"),
      agentMemoriesDir: z.literal("memories/agents"),
      indexFile: z.literal(".crux/memory-index.yml"),
    }),
    referenceTracking: z.object({
      enabled: z.literal(true),
      trackingDir: z.literal(".crux/reference-tracking"),
      indicatorFormat: z.literal("[memory:{title}]"),
    }),
  }),
});

describe("D20-games user-level plugin hints and CRUX memory scaffolding", () => {
  it("validates .zoto/plugins.json, .crux/crux.json, and .crux/crux-memories.json with strict Zod schemas", async () => {
    const rawPins = JSON.parse(await readFile(path.join(REPO_ROOT, ".zoto/plugins.json"), "utf8"));
    const pins = PluginPinsSchema.parse(rawPins);
    expect(pins.plugins.map((p) => p.name)).toEqual(["open-game-studio", "crux-compress", "zoto-spec-system"]);
    expect(pins.plugins.find((p) => p.name === "open-game-studio")?.syncedCommit).toBe(
      "8ca7ccacaf8e4da6ecaa47adb0a230a0c61b97fd",
    );
    expect(pins.plugins.find((p) => p.name === "zoto-spec-system")?.minVersion).toBe("0.10.0");

    const rawCrux = JSON.parse(await readFile(path.join(REPO_ROOT, ".crux/crux.json"), "utf8"));
    const crux = CruxVersionSchema.parse(rawCrux);
    const cruxMin = pins.plugins.find((p) => p.name === "crux-compress")?.minVersion ?? "0.0.0";
    expect(semverGte(crux.version, cruxMin)).toBe(true);

    const rawMem = JSON.parse(await readFile(path.join(REPO_ROOT, ".crux/crux-memories.json"), "utf8"));
    const mem = CruxMemoriesConfigSchema.parse(rawMem);
    const mergedFlags = Object.assign({}, ...mem.flags);
    expect(mergedFlags.enableMemories).toBe("true");
  });

  it("passes repo scaffolding, memory index sync, and no-vendoring checks without drift", () => {
    const pins = loadPluginPins(REPO_ROOT);
    const result = checkRepoScaffolding(REPO_ROOT, pins);
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.vendoredDuplicates).toEqual([]);
    expect(result.memoriesFound).toContain("memories/core/d20-ecosystem-and-user-plugins.memory.md");
    expect(result.memoriesFound).toContain("memories/core/d20-games-workspace-conventions.memory.md");
  });

  it("keeps existing AGENTS.md rules intact alongside concise user-plugin hints, dual memory recall, and safe installer docs", async () => {
    const agents = await readFile(path.join(REPO_ROOT, "AGENTS.md"), "utf8");
    expect(agents).toContain('<CRUX agents="always">');
    expect(agents).toContain("zotoio/D20");
    expect(agents).toContain("zotoio/zoto-agents");
    expect(agents).toContain("user-plugins.mjs");
    expect(agents).toContain("~/.crux");
    expect(agents).toContain("pnpm check:plugins");
    expect(agents).toContain("Use pnpm, never npm.");
    expect(agents).toContain("Simulation runs at a fixed 1/60 s step.");
    expect(agents).toContain("pnpm check && pnpm qa");

    const guide = await readFile(path.join(REPO_ROOT, "docs/AGENT-PLUGINS.md"), "utf8");
    expect(guide).toContain("scripts/user-plugins.mjs install");
    expect(guide).toContain("--install-crux-mcp");
    expect(guide).toContain("~/.local/share/zoto-agents/user-plugins.mjs update --ref main");
    expect(guide).toContain("8ca7ccacaf8e4da6ecaa47adb0a230a0c61b97fd");
    expect(guide).toContain("~/.crux/memory-index.yml");
    expect(guide).not.toMatch(/curl[^\n]*\|\s*(?:python3?|sh|bash)\b/i);
    expect(guide).not.toContain("0.9.1");
  });

  it("contains zero secrets, tokens, or private machine paths across plugin docs, configs, and memories", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "d20-games-plugin-scan-"));
    try {
      for (const rel of [".crux", ".zoto", "memories", "docs", "AGENTS.md", "CLAUDE.md", "CRUX.md"]) {
        await cp(path.join(REPO_ROOT, rel), path.join(tmp, rel), { recursive: true });
      }
      const scan = await scanPublicDirectory(tmp);
      expect(scan.filesScanned).toBeGreaterThan(8);
      expect(scan.findings).toEqual([]);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });
});

describe("plugins-check discovery, drift detection, and MCP smoke helper", () => {
  it("compares semver versions accurately", () => {
    expect(semverGte("1.2.0", "1.2.0")).toBe(true);
    expect(semverGte("2.11.8", "2.11.0")).toBe(true);
    expect(semverGte("0.7.0", "0.10.0")).toBe(false);
    expect(semverGte("1.1.9", "1.2.0")).toBe(false);
  });

  it("discovers user-level plugins inside hash-named Cursor cache directories and prefers highest version", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "d20-user-plugins-"));
    try {
      // Simulate Cursor marketplace hash cache + outdated spec-system + up-to-date local override
      const cacheD20 = path.join(tmp, ".cursor/plugins/cache/zoto-agents/99999999/deadbeef01");
      await mkdir(path.join(cacheD20, ".cursor-plugin"), { recursive: true });
      await mkdir(path.join(cacheD20, "hooks"), { recursive: true });
      await mkdir(path.join(cacheD20, "skills/game-director"), { recursive: true });
      await writeFile(path.join(cacheD20, ".cursor-plugin/plugin.json"), JSON.stringify({ name: "open-game-studio", version: "1.2.0" }));
      await writeFile(path.join(cacheD20, "hooks/hooks.json"), JSON.stringify({ version: 1, hooks: {} }));
      await writeFile(path.join(cacheD20, "mcp.json"), JSON.stringify({ mcpServers: {} }));
      await writeFile(path.join(cacheD20, "skills/game-director/SKILL.md"), "---\nname: game-director\n---\n");

      const cacheSpecOld = path.join(tmp, ".cursor/plugins/cache/zoto-agents/82949303/oldhash");
      await mkdir(path.join(cacheSpecOld, ".cursor-plugin"), { recursive: true });
      await writeFile(path.join(cacheSpecOld, ".cursor-plugin/plugin.json"), JSON.stringify({ name: "zoto-spec-system", version: "0.7.0" }));

      const pins = loadPluginPins(REPO_ROOT);
      const found = discoverUserPlugins(pins, { roots: [path.join(tmp, ".cursor/plugins")], env: {} });
      const byName = Object.fromEntries(found.map((f) => [f.name, f]));

      expect(byName["open-game-studio"].status).toBe("ok");
      expect(byName["open-game-studio"].installedVersion).toBe("1.2.0");
      expect(byName["open-game-studio"].hasHooks).toBe(true);
      expect(byName["open-game-studio"].hasMcp).toBe(true);
      expect(byName["open-game-studio"].skillsCount).toBe(1);

      expect(byName["zoto-spec-system"].status).toBe("outdated");
      expect(byName["zoto-spec-system"].installedVersion).toBe("0.7.0");

      expect(byName["crux-compress"].status).toBe("missing");
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });

  it("flags vendored plugin duplicates under .cursor/ and unindexed memory drift", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "d20-drift-"));
    try {
      for (const rel of [".crux", ".zoto", "memories", "docs", "AGENTS.md", "CLAUDE.md", "CRUX.md"]) {
        await cp(path.join(REPO_ROOT, rel), path.join(tmp, rel), { recursive: true });
      }
      await mkdir(path.join(tmp, ".cursor/hooks"), { recursive: true });
      await writeFile(path.join(tmp, ".cursor/hooks/crux-session-start.py"), "# duplicate\n");
      await writeFile(
        path.join(tmp, "memories/core/unindexed-test.memory.md"),
        "---\nid: \"x1\"\ntitle: \"Unindexed\"\ndescription: \"Drift\"\ntype: \"core\"\ncreated: 2026-12-28\nmodified: 2026-12-28\ntags: [test]\n---\nBody\n",
      );

      expect(findVendoredPluginDuplicates(tmp)).toContain(".cursor/hooks");
      const pins = loadPluginPins(tmp);
      const result = checkRepoScaffolding(tmp, pins);
      expect(result.ok).toBe(false);
      expect(result.errors.some((e) => e.includes("unindexed-test.memory.md"))).toBe(true);
      expect(result.errors.some((e) => e.includes("Vendored plugin duplicates"))).toBe(true);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });

  it("smoke-tests MCP stdio initialize + tools/list handshake", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "d20-mcp-stub-"));
    try {
      const stub = path.join(tmp, "stub_mcp.py");
      const toolDefs = EXPECTED_D20_MCP_TOOLS.map((name) => ({ name }));
      await writeFile(
        stub,
        [
          "import json, sys",
          `TOOLS = ${JSON.stringify(toolDefs)}`,
          "for line in sys.stdin:",
          "    line = line.strip()",
          "    if not line: continue",
          "    req = json.loads(line)",
          "    m = req.get('method')",
          "    if m == 'initialize':",
          "        sys.stdout.write(json.dumps({'jsonrpc':'2.0','id':req['id'],'result':{'protocolVersion':'2024-11-05','capabilities':{'tools':{}},'serverInfo':{'name':'d20-open-game-studio','version':'1.0.0'}}}) + '\\n')",
          "        sys.stdout.flush()",
          "    elif m == 'tools/list':",
          "        sys.stdout.write(json.dumps({'jsonrpc':'2.0','id':req['id'],'result':{'tools':TOOLS}}) + '\\n')",
          "        sys.stdout.flush()",
          "",
        ].join("\n"),
      );
      const res = smokeTestD20Mcp(tmp, { serverScript: stub });
      expect(res.ok).toBe(true);
      expect(res.serverName).toBe("d20-open-game-studio");
      expect(res.tools).toEqual([...EXPECTED_D20_MCP_TOOLS]);
      expect(res.missingTools).toEqual([]);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });
});
