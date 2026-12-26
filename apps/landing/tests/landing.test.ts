import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { contrastRatio } from "@demos/core";
import { describe, expect, it } from "vitest";
import { COLOPHON_SWATCHES, PALETTE_BY_VAR, PALETTE_TOKENS, gameAccentColors } from "../src/content/palette.ts";
import { EIGHT_STAGES, SECURITY_HOOKS, STUDIO_RULES, STUDIO_SKILLS } from "../src/content/studio.ts";

describe("Munsell landing palette", () => {
  it("resolves every token to valid hex and maintains WCAG AA text contrast", () => {
    for (const token of PALETTE_TOKENS) {
      expect(token.hex).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(COLOPHON_SWATCHES).toHaveLength(6);

    const pairs: Array<[string, string, number]> = [
      ["--ink-primary", "--bg-void", 12],
      ["--ink-primary", "--bg-surface", 10],
      ["--ink-primary", "--bg-elevated", 9],
      ["--ink-secondary", "--bg-surface", 7],
      ["--ink-muted", "--bg-surface", 4.5],
      ["--ink-muted", "--bg-elevated", 4.5],
      ["--accent-gold", "--bg-void", 7],
      ["--accent-gold", "--bg-surface", 6],
      ["--accent-gold-ink", "--accent-gold", 7],
      ["--accent-teal", "--bg-surface", 5],
      ["--accent-coral", "--bg-surface", 4.5],
    ];

    for (const [fgVar, bgVar, minRatio] of pairs) {
      const fg = PALETTE_BY_VAR[fgVar]!.color;
      const bg = PALETTE_BY_VAR[bgVar]!.color;
      expect(contrastRatio(fg, bg), `${fgVar} on ${bgVar}`).toBeGreaterThanOrEqual(minRatio);
    }
  });

  it("computes per-game Munsell accents cleanly", () => {
    const aegis = gameAccentColors("5BG 6.8/8", "7.5YR 6.8/10");
    expect(aegis.primary).toMatch(/^#[0-9a-f]{6}$/);
    expect(aegis.primarySoft).toMatch(/^rgba\(/);
  });
});

describe("D20 Open Game Studio v1.1.0 showcase tables", () => {
  it("documents all 4 studio rules, 8 stages, 16 skills, and 3 portable hooks", () => {
    expect(STUDIO_RULES).toHaveLength(4);
    expect(EIGHT_STAGES).toHaveLength(8);
    expect(STUDIO_SKILLS).toHaveLength(16);
    expect(SECURITY_HOOKS).toHaveLength(3);
  });
});

describe("DOM safety", () => {
  it("never uses innerHTML or outerHTML anywhere in apps/landing/src", async () => {
    const srcDir = path.resolve(import.meta.dirname, "../src");
    const files: string[] = [];
    async function walk(dir: string): Promise<void> {
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) await walk(full);
        else if (entry.name.endsWith(".ts")) files.push(full);
      }
    }
    await walk(srcDir);
    expect(files.length).toBeGreaterThan(3);
    for (const file of files) {
      const text = await readFile(file, "utf8");
      expect(text, file).not.toMatch(/\.(?:innerHTML|outerHTML)\b/);
      expect(text, file).not.toMatch(/insertAdjacentHTML/);
    }
  });
});
