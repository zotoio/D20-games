import path from "node:path";
import { importCycles, importGraph, packageUses, upwardImports } from "@demos/testkit";
import { describe, expect, it } from "vitest";

/** From the bottom up. A file may import from its own folder and from lines above it here. See ARCHITECTURE.md. */
const LAYERS = [["types"], ["content"], ["world"], ["render", "audio", "net"], ["game"], ["ui"], ["app"], ["qa"], ["main.ts"], ["showcase"]];

const src = importGraph(path.resolve(import.meta.dirname, "../src"));
const server = importGraph(path.resolve(import.meta.dirname, "../server"));

describe("architecture", () => {
  it("only imports downwards", () => {
    expect(src.size).toBeGreaterThan(100);
    expect(upwardImports(src, LAYERS)).toEqual([]);
  });

  it("has no loading cycles", () => {
    expect(importCycles(src)).toEqual([]);
    expect(importCycles(server)).toEqual([]);
  });

  it("keeps rendering out of content and world generation", () => {
    for (const layer of ["content", "world"]) expect(packageUses(src, layer, /^(?!@demos\/core$)/)).toEqual([]);
  });

  it("keeps the server free of game code, so a host can run it on its own", () => {
    expect([...server].flatMap(([f, imports]) => imports.filter((i) => i.to?.startsWith("..")).map((i) => `${f} -> ${i.spec}`))).toEqual([]);
  });

  it("reaches the shared schemas only through the network and save layers", () => {
    const users = [...src].filter(([, imports]) => imports.some((i) => i.to?.startsWith("../server/"))).map(([f]) => f.split("/")[0]);
    expect(new Set(users)).toEqual(new Set(["net"]));
  });
});
