import { describe, expect, it } from "vitest";
import { importCycles, readImports, upwardImports, type Import, type ImportGraph } from "../src/index.ts";

const graph = (files: Record<string, (string | [string])[]>): ImportGraph =>
  new Map(Object.entries(files).map(([f, to]) => [f, to.map((t): Import => (typeof t === "string" ? { spec: t, to: t, typeOnly: false } : { spec: t[0], to: t[0], typeOnly: true }))]));

describe("imports", () => {
  it("reads every form and knows which ones vanish at run time", () => {
    const source = [
      'import a from "a";',
      'import type { B } from "b";',
      'import { type C, type D } from "c";',
      'import {\n  type E,\n  f,\n} from "d";',
      'export * from "e";',
      'export type * from "f";',
      'import "g";',
      'const h = await import("h");',
      '// import i from "i";',
      'import type from "j";',
    ].join("\n");
    expect(Object.fromEntries(readImports(source).map((i) => [i.spec, i.typeOnly]))).toEqual({ a: false, b: true, c: true, d: false, e: false, f: true, g: false, h: false, j: false });
  });

  it("reports imports that point up, sideways or from a folder with no layer", () => {
    const g = graph({ "low/a.ts": ["high/b.ts"], "high/b.ts": ["low/a.ts"], "high/c.ts": ["high/b.ts"], "beside/d.ts": ["high/b.ts"], "new/e.ts": [] });
    expect(upwardImports(g, [["low"], ["high", "beside"]])).toEqual(["low/a.ts -> high/b.ts", "beside/d.ts -> high/b.ts", "new/e.ts is in no known layer"]);
  });

  it("finds loops, and ignores ones that are only types", () => {
    expect(importCycles(graph({ a: ["b"], b: ["c"], c: ["a"] }))).toEqual(["a -> b -> c -> a"]);
    expect(importCycles(graph({ a: ["b"], b: [["a"]] }))).toEqual([]);
  });
});
