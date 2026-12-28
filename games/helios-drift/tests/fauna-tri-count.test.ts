import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BIOMES } from "../src/content/biomes/index.ts";
import type { FaunaKind } from "../src/content/biomes/types.ts";
import { buildFaunaSpecies, disposeFaunaSpecies } from "../src/render/models/fauna.ts";

function tris(g: { index: { count: number } | null; attributes: { position?: { count: number } } } | undefined): number {
  if (!g) return 0;
  if (g.index) return g.index.count / 3;
  return (g.attributes.position?.count ?? 0) / 3;
}

function count(kind: FaunaKind, lite: boolean): number {
  const def = Object.values(BIOMES).flatMap((b) => b.fauna).find((f) => f.kind === kind)!;
  const sp = buildFaunaSpecies(def, lite);
  let n = tris(sp.body) + tris(sp.eyes);
  if (sp.wings) n += tris(sp.wings.innerL) + tris(sp.wings.outerL) + tris(sp.wings.innerR) + tris(sp.wings.outerR) + tris(sp.wings.tail);
  if (sp.legs) n += (tris(sp.legs.upper) + tris(sp.legs.lower)) * sp.legs.hips.length;
  if (sp.tail) n += tris(sp.tail.geo);
  if (sp.head) n += tris(sp.head.geo) + tris(sp.head.eyes);
  disposeFaunaSpecies(sp);
  return Math.round(n);
}

describe("fauna triangle budget", () => {
  it("keeps full and lite builds under the 30k web asset cap", () => {
    const report: Record<string, { full: number; lite: number }> = {};
    for (const kind of ["skyray", "crawler", "beetle", "strider"] as FaunaKind[]) {
      const full = count(kind, false);
      const lite = count(kind, true);
      report[kind] = { full, lite };
      expect(full, `${kind} full`).toBeLessThanOrEqual(30_000);
      expect(lite, `${kind} lite`).toBeLessThan(full);
    }
    writeFileSync(new URL("../artifacts/fauna-detail/triangles-after.json", import.meta.url), `${JSON.stringify(report, null, 2)}\n`);
  });
});
