/**
 * Exports high-detail procedural wildlife meshes for Blender refinement.
 *   node --experimental-strip-types scripts/export-wildlife-src.mjs
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { SPECIES } from "../src/content/species/index.ts";
import { breed } from "../src/world/breeding.ts";
import { grow } from "../src/render/creatures/plans/index.ts";

const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "artifacts/wildlife-src");
await mkdir(out, { recursive: true });

const only = new Set(process.argv.slice(2));
const report = [];

for (const s of SPECIES) {
  if (only.size && !only.has(s.id)) continue;
  const g = breed(1977, s, 0, 0);
  const body = grow(g, 2.15);
  const geo = body.geometry;
  const pos = geo.getAttribute("position");
  const nor = geo.getAttribute("normal");
  const hip = geo.getAttribute("aHip");
  const knee = geo.getAttribute("aKnee");
  const sway = geo.getAttribute("aSway");
  const role = geo.getAttribute("aRole");
  const idx = geo.getIndex();
  const pack = {
    id: s.id,
    plan: s.plan,
    voice: s.voice,
    hide: g.hide,
    mark: g.mark,
    belly: g.belly,
    horn: g.horn,
    form: s.form,
    body: s.body,
    neck: body.neck,
    height: body.height,
    length: body.length,
    radius: body.radius,
    positions: Array.from(pos.array),
    normals: Array.from(nor.array),
    hips: Array.from(hip.array),
    knees: Array.from(knee.array),
    sways: Array.from(sway.array),
    roles: Array.from(role.array),
    indices: idx ? Array.from(idx.array) : [],
  };
  await writeFile(path.join(out, `${s.id}.json`), JSON.stringify(pack));
  const tris = pack.indices.length / 3;
  report.push({ id: s.id, plan: s.plan, tris, verts: pos.count });
  console.log(s.id, tris, "tris");
}

await writeFile(path.join(out, "index.json"), JSON.stringify(report, null, 2));
console.log("exported", report.length);
