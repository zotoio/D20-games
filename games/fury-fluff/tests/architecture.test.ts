import { readFileSync } from "node:fs";
import path from "node:path";
import { importCycles, importGraph, packageUses, upwardImports } from "@demos/testkit";
import { describe, expect, it } from "vitest";
import { MOWER_IDS, OBSTACLE_IDS, RIVAL_IDS } from "../src/content/entities.ts";

/** Strictly downward-only layer stack. */
const LAYERS = [
  ["content"],
  ["world"],
  ["game"],
  ["render", "audio"],
  ["ui"],
  ["app"],
  ["qa"],
  ["main.ts"],
  ["showcase"],
];

const srcRoot = path.resolve(import.meta.dirname, "../src");
const src = importGraph(srcRoot);

describe("fury-fluff architecture", () => {
  it("only imports downwards without cycles", () => {
    expect(src.size).toBeGreaterThanOrEqual(12);
    expect(upwardImports(src, LAYERS)).toEqual([]);
    expect(importCycles(src)).toEqual([]);
  });

  it("keeps Three.js and DOM out of content, world, and game", () => {
    for (const layer of ["content", "world", "game"]) {
      expect(packageUses(src, layer, /^(?!@demos\/core$)/)).toEqual([]);
    }
  });

  it("never calls Math.random inside content, world, or game", () => {
    const offenders = [...src.keys()].filter(
      (f) => /^(content|world|game)\//.test(f) && readFileSync(path.resolve(srcRoot, f), "utf8").includes("Math.random"),
    );
    expect(offenders).toEqual([]);
  });

  it("never hardcodes entity ids inside src/game", () => {
    const ids = [...MOWER_IDS, ...RIVAL_IDS, ...OBSTACLE_IDS].map((id) => `"${id}"`);
    const found = [...src.keys()]
      .filter((f) => f.startsWith("game/"))
      .flatMap((f) => {
        const text = readFileSync(path.resolve(srcRoot, f), "utf8");
        return ids.filter((id) => text.includes(id)).map((id) => `${f}: ${id}`);
      });
    expect(found).toEqual([]);
  });

  it("never uses innerHTML, outerHTML, or insertAdjacentHTML in src/ui", () => {
    for (const f of src.keys()) {
      if (!f.startsWith("ui/")) continue;
      const text = readFileSync(path.resolve(srcRoot, f), "utf8");
      expect(text, f).not.toMatch(/\.(?:innerHTML|outerHTML)\b/);
      expect(text, f).not.toMatch(/insertAdjacentHTML/);
    }
  });
});
