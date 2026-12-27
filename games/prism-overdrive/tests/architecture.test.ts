import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { importCycles, importGraph, packageUses, upwardImports } from "@demos/testkit";
import { describe, expect, it } from "vitest";
import { CIRCUIT_IDS } from "../src/content/circuits.ts";
import { CRAFT_IDS } from "../src/content/crafts.ts";
import { DIMENSION_IDS, LAW_IDS, PORTAL_IDS } from "../src/content/dimensions.ts";

/** From the bottom up. A file may import from its own folder and from lines above it here. See ARCHITECTURE.md. */
const LAYERS = [["content"], ["world"], ["render", "audio", "game"], ["view"], ["ui"], ["app"], ["qa"], ["main.ts"], ["showcase"]];
const root = path.resolve(import.meta.dirname, "..");
const read = (f: string) => readFileSync(path.join(root, f), "utf8");
const src = importGraph(path.join(root, "src"));

describe("architecture", () => {
  it("only imports downwards, without cycles", () => {
    expect(src.size).toBeGreaterThan(75);
    expect(upwardImports(src, LAYERS)).toEqual([]);
    expect(importCycles(src)).toEqual([]);
  });

  it("keeps rendering out of content and world generation, and out of the rules", () => {
    for (const layer of ["content", "world"]) expect(packageUses(src, layer, /^(?!@demos\/(core|audio|fractal|campaign)$)/)).toEqual([]);
    expect(packageUses(src, "game", /^(?!(@demos\/(core|audio|campaign)|@dimforge\/rapier3d-compat|yuka|zod)$)/)).toEqual([]);
  });

  it("never names a particular circuit, craft, dimension, law or portal outside the tables", () => {
    const ids = [...CIRCUIT_IDS, ...CRAFT_IDS, ...DIMENSION_IDS, ...LAW_IDS, ...PORTAL_IDS].map((i) => `"${i}"`);
    expect([...src.keys()].filter((f) => !/^(content|qa)\//.test(f)).flatMap((f) => ids.filter((i) => read(`src/${f}`).includes(i)).map((i) => `${f}: ${i}`))).toEqual([]);
  });

  it("takes all chance in the rules from the seed", () => {
    expect([...src.keys()].filter((f) => /^(content|world|game)\//.test(f) && read(`src/${f}`).includes("Math.random"))).toEqual([]);
  });
});

describe("safety", () => {
  it("lets the page talk to its own server only", () => {
    const policy = /Content-Security-Policy" content="([^"]+)"/.exec(read("play/index.html"))![1]!;
    const rule = (name: string) => policy.split(";").map((r) => r.trim()).find((r) => r.startsWith(name));
    expect(rule("default-src")).toBe("default-src 'self'");
    expect(rule("connect-src")).toBe("connect-src 'self' data: blob:");
    expect(policy).not.toMatch(/https?:|\*/);
    expect(rule("script-src")).not.toContain("'unsafe-inline'");
  });

  it("serves on loopback only", () => {
    expect(read("package.json").match(/--host \S+/g)).toEqual(["--host 127.0.0.1", "--host 127.0.0.1"]);
    expect(read("vite.config.ts").match(/host: "[^"]+"/g)).toEqual(['host: "127.0.0.1"', 'host: "127.0.0.1"']);
  });

  it("ships the hand model that was reviewed", () => {
    expect(createHash("sha256").update(readFileSync(path.join(root, "public/mediapipe/hand_landmarker.task"))).digest("hex")).toBe("fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1");
  });

  it("never writes markup from text", () => {
    expect([...src.keys()].filter((f) => /innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(read(`src/${f}`)))).toEqual([]);
  });
});
