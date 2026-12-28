import { readFileSync } from "node:fs";
import path from "node:path";
import { importCycles, importGraph, packageUses, upwardImports } from "@demos/testkit";
import { describe, expect, it } from "vitest";

/** Strict downward layer stack. A file may import only from its own layer or lower layers. */
const LAYERS = [
  ["content"],
  ["narrative"],
  ["world"],
  ["render", "audio", "game"],
  ["ui"],
  ["app"],
  ["qa"],
  ["main.ts"],
  ["showcase"],
];

const root = path.resolve(import.meta.dirname, "..");
const read = (f: string) => readFileSync(path.join(root, f), "utf8");
const src = importGraph(path.join(root, "src"));

describe("architecture", () => {
  it("only imports downwards, with zero cycles", () => {
    expect(src.size).toBeGreaterThanOrEqual(24);
    expect(upwardImports(src, LAYERS)).toEqual([]);
    expect(importCycles(src)).toEqual([]);
  });

  it("keeps rendering and DOM packages out of content, narrative, and world", () => {
    for (const layer of ["content", "narrative"]) {
      expect(packageUses(src, layer, /^(?!@demos\/core$)/)).toEqual([]);
    }
    expect(packageUses(src, "world", /^(?!(@demos\/core|zod)$)/)).toEqual([]);
  });

  it("never uses Math.random in content, narrative, world, or game", () => {
    const offenders = [...src.keys()].filter(
      (f) => /^(content|narrative|world|game)\//.test(f) && read(`src/${f}`).includes("Math.random"),
    );
    expect(offenders).toEqual([]);
  });
});

describe("safety & audio boundaries", () => {
  it("enforces strict self-only CSP in play/index.html", () => {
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
  });

  it("binds dev and preview servers strictly to 127.0.0.1", () => {
    expect(read("package.json").match(/--host \S+/g)).toEqual(["--host 127.0.0.1", "--host 127.0.0.1"]);
    expect(read("vite.config.ts").match(/host: "[^"]+"/g)).toEqual(['host: "127.0.0.1"', 'host: "127.0.0.1"']);
  });

  it("writes DOM strictly through textContent (zero innerHTML/document.write)", () => {
    const offenders = [...src.keys()].filter((f) =>
      /innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(read(`src/${f}`)),
    );
    expect(offenders).toEqual([]);
  });

  it("uses zero spoken TTS or Stable Audio 3 references in runtime source", () => {
    const offenders = [...src.keys()].filter((f) =>
      /speechSynthesis|SpeechSynthesisUtterance|stable-audio|kokoro|qwen3-tts/i.test(read(`src/${f}`)),
    );
    expect(offenders).toEqual([]);
  });
});
