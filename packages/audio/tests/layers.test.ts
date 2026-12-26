import path from "node:path";
import { importCycles, importGraph, packageUses } from "@demos/testkit";
import { expect, it } from "vitest";

const src = importGraph(path.resolve(import.meta.dirname, "../src"));

it("keeps the synthesiser out of everything but `tone`, so rules and tests can use the rest", () => {
  const pure = [...src.keys()].filter((f) => !f.startsWith("tone/"));
  expect(pure.length).toBeGreaterThan(7);
  for (const f of pure) expect(packageUses(src, f, /^(?!@demos\/core$)/)).toEqual([]);
  expect(pure.flatMap((f) => src.get(f)!.filter((i) => i.to?.startsWith("tone/")))).toEqual([]);
  expect(importCycles(src)).toEqual([]);
});
