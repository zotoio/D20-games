import path from "node:path";
import { importCycles, importGraph, packageUses, upwardImports } from "@demos/testkit";
import { expect, it } from "vitest";

/** From the bottom up. A file may import from its own folder and from the ones before it. */
const LAYERS = [["content"], ["world"], ["render"], ["game"], ["ui"], ["app"], ["qa"], ["main.ts"]];
const src = importGraph(path.resolve(import.meta.dirname, "../src"));

it("only imports downwards, without loops", () => {
  expect(upwardImports(src, LAYERS)).toEqual([]);
  expect(importCycles(src)).toEqual([]);
});

it("keeps rendering out of content and world", () => {
  for (const layer of ["content", "world"]) expect(packageUses(src, layer, /^(?!@demos\/core$)/)).toEqual([]);
});
