import { readFileSync } from "node:fs";
import path from "node:path";
import { importCycles, importGraph, packageUses, upwardImports } from "@demos/testkit";
import { describe, expect, it } from "vitest";
import { COW_KINDS } from "../src/content/cows.ts";
import { FOOD_KINDS } from "../src/content/foods.ts";
import { MOWER_KINDS, OBSTACLE_KINDS, RIVAL_BULL_KINDS, RIVAL_FARMER_KINDS } from "../src/content/threats.ts";

const LAYERS = [["content"], ["world"], ["render", "audio", "game"], ["ui"], ["app"], ["qa"], ["main.ts"], ["showcase"]];
const root = path.resolve(import.meta.dirname, "..");
const read = (f: string) => readFileSync(path.join(root, f), "utf8");
const src = importGraph(path.join(root, "src"));

describe("architecture", () => {
  it("only imports downwards, without cycles", () => {
    expect(src.size).toBeGreaterThan(14);
    expect(upwardImports(src, LAYERS)).toEqual([]);
    expect(importCycles(src)).toEqual([]);
  });

  it("keeps Three.js and DOM packages out of content, world, and game", () => {
    for (const layer of ["content", "world", "game"]) {
      expect(packageUses(src, layer, /^(?!(@demos\/(core|audio)|zod)$)/)).toEqual([]);
    }
  });

  it("never branches on a particular content id outside content tables", () => {
    const ids = [
      ...COW_KINDS,
      ...FOOD_KINDS,
      ...MOWER_KINDS,
      ...RIVAL_FARMER_KINDS,
      ...RIVAL_BULL_KINDS,
      ...OBSTACLE_KINDS,
    ].map((id) => `"${id}"`);
    const leaks = [...src.keys()]
      .filter((f) => !/^(content|qa)\//.test(f))
      .flatMap((f) => ids.filter((id) => read(`src/${f}`).includes(id)).map((id) => `${f}: ${id}`));
    expect(leaks).toEqual([]);
  });

  it("draws all simulation randomness from SeededRng, never Math.random", () => {
    const leaks = [...src.keys()].filter(
      (f) => /^(content|world|game)\//.test(f) && read(`src/${f}`).includes("Math.random"),
    );
    expect(leaks).toEqual([]);
  });
});

describe("safety", () => {
  it("uses a strict self-only CSP on play/index.html", () => {
    const policy = /Content-Security-Policy"\s+content="([^"]+)"/.exec(read("play/index.html"))?.[1] ?? "";
    const rule = (name: string) =>
      policy
        .split(";")
        .map((r) => r.trim())
        .find((r) => r.startsWith(name));
    expect(rule("default-src")).toBe("default-src 'self'");
    expect(rule("connect-src")).toBe("connect-src 'self' data: blob:");
    expect(policy).not.toMatch(/https?:|\*/);
    expect(rule("script-src")).not.toContain("'unsafe-inline'");
    // Draco and KTX2 need WebAssembly compilation. The shipped decoder glue does not call eval.
    expect(rule("script-src")).toContain("'wasm-unsafe-eval'");
    expect(rule("script-src")).not.toContain("'unsafe-eval'");
    // The stock Basis glue builds embind invokers with the Function constructor.
    expect(read("public/assets/basis/basis_transcoder.js")).not.toContain("newFunc(Function");
  });

  it("binds dev and preview servers to loopback 127.0.0.1 only", () => {
    expect(read("package.json").match(/--host \S+/g)).toEqual(["--host 127.0.0.1", "--host 127.0.0.1"]);
    expect(read("vite.config.ts").match(/host: "[^"]+"/g)).toEqual(['host: "127.0.0.1"', 'host: "127.0.0.1"']);
  });

  it("never writes markup via innerHTML or document.write", () => {
    const leaks = [...src.keys()].filter((f) =>
      /innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(read(`src/${f}`)),
    );
    expect(leaks).toEqual([]);
  });
});
