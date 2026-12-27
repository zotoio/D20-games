import { readFileSync } from "node:fs";
import path from "node:path";
import { importCycles, importGraph, packageUses, upwardImports } from "@demos/testkit";
import { describe, expect, it } from "vitest";
import { BODY_IDS } from "../src/content/bodies.ts";
import { SHIP_IDS } from "../src/content/ships/index.ts";
import { STATION_IDS } from "../src/content/stations.ts";

/** From the bottom up. A file may import from its own folder and from lines above it here. See ARCHITECTURE.md. */
const LAYERS = [["content"], ["world"], ["render", "audio", "game"], ["view"], ["ui"], ["app"], ["qa"], ["main.ts"], ["showcase"]];

const src = importGraph(path.resolve(import.meta.dirname, "../src"));

describe("architecture", () => {
  it("only imports downwards", () => {
    expect(src.size).toBeGreaterThan(90);
    expect(upwardImports(src, LAYERS)).toEqual([]);
  });

  it("has no loading cycles", () => {
    expect(importCycles(src)).toEqual([]);
  });

  it("keeps rendering out of content and world generation", () => {
    for (const layer of ["content", "world"]) expect(packageUses(src, layer, /^(?!@demos\/core$)/)).toEqual([]);
  });

  it("lets the rules of the game use Three only for its maths", () => {
    expect(packageUses(src, "game", /^(?!(@demos\/core|three|zod)$)/)).toEqual([]);
    const names = new Set<string>();
    for (const f of src.keys()) {
      if (!f.startsWith("game/")) continue;
      const text = readFileSync(path.resolve(import.meta.dirname, "../src", f), "utf8");
      for (const m of text.matchAll(/import (?:type )?\{([^}]*)\} from "three"/g)) for (const n of m[1]!.split(",")) names.add(n.trim().replace(/^type /, ""));
    }
    names.delete("");
    expect([...names].filter((n) => !["Vector3", "Quaternion", "Matrix4"].includes(n))).toEqual([]);
  });

  it("never names a particular ship, world or station in the rules", () => {
    const ids = [...SHIP_IDS, ...BODY_IDS, ...STATION_IDS].map((i) => `"${i}"`);
    const found = [...src.keys()].filter((f) => /^(world|game|view)\//.test(f)).flatMap((f) => ids.filter((i) => readFileSync(path.resolve(import.meta.dirname, "../src", f), "utf8").includes(i)).map((i) => `${f}: ${i}`));
    expect(found).toEqual([]);
  });

  it("takes all chance in the rules from the seed", () => {
    expect([...src.keys()].filter((f) => /^(content|world|game)\//.test(f) && readFileSync(path.resolve(import.meta.dirname, "../src", f), "utf8").includes("Math.random"))).toEqual([]);
  });
});
