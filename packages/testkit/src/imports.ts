import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

export interface Import {
  /** What the source says, such as `three` or `../world/types.ts`. */
  spec: string;
  /** The file it points at, relative to the root. Null for packages. */
  to: string | null;
  /** Erased when the code runs, so it cannot form a loading cycle. */
  typeOnly: boolean;
}
/** Every source file under a folder, by its path from there, with what it imports. */
export type ImportGraph = ReadonlyMap<string, readonly Import[]>;

const SOURCE = /\.(ts|mts|js|mjs)$/;
const STATEMENT = /^[ \t]*(?:import|export)\b(?:\s+(type)\b(?!\s*(?:,|from)))?([^;"'`=]*?)\bfrom\s*["']([^"']+)["']/gm;
const BARE = /^[ \t]*import\s*["']([^"']+)["']/gm;
const DYNAMIC = /\bimport\(\s*["']([^"']+)["']\s*\)/g;

/** True for `{ type A, type B }`, where nothing named survives to run time. */
const onlyTypes = (names: string): boolean => {
  const inner = /^\s*\{([\s\S]*)\}\s*$/.exec(names)?.[1];
  const parts = inner?.split(",").map((p) => p.trim()).filter(Boolean) ?? [];
  return parts.length > 0 && parts.every((p) => p.startsWith("type "));
};

export function readImports(source: string): { spec: string; typeOnly: boolean }[] {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  return [
    ...[...code.matchAll(STATEMENT)].map((m) => ({ spec: m[3]!, typeOnly: m[1] === "type" || onlyTypes(m[2]!) })),
    ...[...code.matchAll(BARE), ...code.matchAll(DYNAMIC)].map((m) => ({ spec: m[1]!, typeOnly: false })),
  ];
}

export function importGraph(root: string): ImportGraph {
  const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => SOURCE.test(f)).map((f) => f.split(path.sep).join("/")).sort();
  return new Map(
    files.map((file) => [
      file,
      readImports(readFileSync(path.join(root, file), "utf8")).map((i) => ({ ...i, to: i.spec.startsWith(".") ? path.posix.normalize(path.posix.join(path.posix.dirname(file), i.spec)) : null })),
    ]),
  );
}

/** The top folder a file is in, or its own name when it is at the root. */
const layerOf = (file: string): string => file.split("/")[0]!;

/**
 * Imports that point up the stack. `layers` runs from the bottom up, and layers listed together
 * may not use each other. Any folder that is not listed is reported too, so a new one has to be given a place.
 */
export function upwardImports(graph: ImportGraph, layers: readonly (readonly string[])[]): string[] {
  const rank = new Map(layers.flatMap((names, i) => names.map((n) => [n, i] as const)));
  const wrong: string[] = [];
  for (const [file, imports] of graph) {
    const from = layerOf(file);
    if (!rank.has(from)) wrong.push(`${file} is in no known layer`);
    for (const { to } of imports) {
      if (!to || to.startsWith("..")) continue;
      const target = layerOf(to);
      if (target !== from && (rank.get(target) ?? Infinity) >= (rank.get(from) ?? -1)) wrong.push(`${file} -> ${to}`);
    }
  }
  return wrong;
}

/** Loops between files that would load each other, each written as a chain. */
export function importCycles(graph: ImportGraph): string[] {
  const done = new Set<string>();
  const found: string[] = [];
  const walk = (file: string, trail: readonly string[]): void => {
    const at = trail.indexOf(file);
    if (at >= 0) {
      found.push([...trail.slice(at), file].join(" -> "));
      return;
    }
    if (done.has(file)) return;
    for (const i of graph.get(file) ?? []) if (i.to && !i.typeOnly) walk(i.to, [...trail, file]);
    done.add(file);
  };
  for (const file of graph.keys()) walk(file, []);
  return found;
}

/** Files in `layer` that import a package matching `pattern`. */
export function packageUses(graph: ImportGraph, layer: string, pattern: RegExp): string[] {
  return [...graph].filter(([f]) => layerOf(f) === layer).flatMap(([f, imports]) => imports.filter((i) => !i.to && pattern.test(i.spec)).map((i) => `${f} -> ${i.spec}`));
}
