import { PAINT, SIGNAL } from "../../../content/palette.ts";
import type { Kit } from "../../kit.ts";
import type { FixtureModel } from "./types.ts";

const AMBER = SIGNAL.instrument;

/** A cabinet with a cut-back face, vents and rows of tell-tales. */
function cabinet(k: Kit, w: number, d: number, h: number, color: number): void {
  k.of("paint").box(w, h, d, color, [0, h / 2, 0], undefined, 0.03);
  k.of("dark").box(w - 0.08, h - 0.2, 0.03, PAINT.graphite, [0, h / 2 + 0.02, d / 2], undefined, 0.012).box(w + 0.02, 0.1, d + 0.02, PAINT.ink, [0, 0.05, 0], undefined, 0.01);
  for (let i = 0; i < 6; i++) k.box(w * 0.6, 0.014, 0.012, PAINT.ink, [0, 0.22 + i * 0.035, d / 2 + 0.018], undefined, 0);
}
function telltales(k: Kit, w: number, y: number, z: number, seed: number): void {
  k.of("lit", 1.7);
  const n = Math.floor(w / 0.075);
  for (let r = 0; r < 2; r++) for (let i = 0; i < n; i++) {
    const v = (seed * 7 + i * 13 + r * 5) % 9;
    if (v > 6) continue;
    k.box(0.03, 0.012, 0.006, v === 0 ? SIGNAL.friendly : v === 1 ? SIGNAL.resource : AMBER, [-w / 2 + 0.05 + i * 0.075, y + r * 0.035, z], undefined, 0);
  }
}

export const avionics: FixtureModel = (k, [w, d, h], c) => {
  cabinet(k, w, d, h, PAINT.ash);
  c.screen("systems", w * 0.62, 0.34, [-w * 0.13, 1.42, d / 2 + 0.022]);
  telltales(k, w * 0.8, 1.06, d / 2 + 0.018, 3);
  k.of("rubber").pipe([[w * 0.36, 1.5, d / 2 + 0.03], [w * 0.4, 1.2, d / 2 + 0.07], [w * 0.34, 0.9, d / 2 + 0.03]], 0.014, PAINT.ochre).pipe([[w * 0.3, 1.5, d / 2 + 0.03], [w * 0.33, 1.25, d / 2 + 0.06], [w * 0.27, 0.95, d / 2 + 0.03]], 0.012, PAINT.clay);
  k.of("metal");
  for (let i = 0; i < 5; i++) k.box(0.16, 0.05, 0.02, PAINT.steel, [-w * 0.32 + i * 0.19, 0.82, d / 2 + 0.02], undefined, 0.006);
};

export const corepanel: FixtureModel = (k, [w, d, h], c) => {
  cabinet(k, w, d, h, PAINT.slate);
  // A round port onto the core.
  k.of("metal").torus(0.24, 0.035, PAINT.steel, [w * 0.18, 1.3, d / 2 + 0.03]);
  k.of("crystal").cyl(0.22, 0.22, 0.02, 0x24180a, [w * 0.18, 1.3, d / 2 + 0.02], [Math.PI / 2, 0, 0], 24);
  k.of("lit", 3.2).torus(0.12, 0.018, 0xffa246, [w * 0.18, 1.3, d / 2 + 0.035]).cyl(0.045, 0.045, 0.02, 0xffd9a0, [w * 0.18, 1.3, d / 2 + 0.03], [Math.PI / 2, 0, 0]);
  c.screen("power", w * 0.3, 0.42, [-w * 0.28, 1.32, d / 2 + 0.022]);
  telltales(k, w * 0.8, 0.9, d / 2 + 0.018, 5);
  k.of("paint").box(w - 0.1, 0.05, 0.008, PAINT.warn, [0, 1.68, d / 2 + 0.018], undefined, 0);
};

export const reactor: FixtureModel = (k, [w, , h]) => {
  const R = w / 2;
  k.of("dark").cyl(R, R * 1.04, 0.3, PAINT.slate, [0, 0.15, 0], undefined, 32).cyl(R * 0.8, R * 0.9, 0.3, PAINT.graphite, [0, 0.45, 0], undefined, 32);
  k.of("metal").lathe([[R * 0.5, 0.6], [R * 0.78, 0.8], [R * 0.8, 1.05], [R * 0.52, 1.25]], PAINT.steel).lathe([[R * 0.52, 3], [R * 0.8, 3.2], [R * 0.78, 3.45], [R * 0.5, 3.65]], PAINT.steel);
  k.of("lit", 3.4).cyl(R * 0.4, R * 0.4, 1.8, 0xff9a3c, [0, 2.12, 0], undefined, 28);
  k.of("crystal").cyl(R * 0.5, R * 0.5, 0.08, 0x4a2c10, [0, 1.3, 0], undefined, 28);
  // Coils stacked on the column, and the bars that hold them.
  k.of("metal");
  for (let i = 0; i < 5; i++) k.torus(R * 0.52, 0.075, i % 2 ? PAINT.brass : 0x7a4a2a, [0, 1.42 + i * 0.36, 0], [Math.PI / 2, 0, 0], 32);
  k.of("dark");
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    k.box(0.12, 3.1, 0.18, PAINT.slate, [Math.cos(a) * R * 0.7, 2.12, Math.sin(a) * R * 0.7], [0, -a, 0], 0.03);
  }
  k.cyl(R * 0.55, R * 0.5, h - 3.6, PAINT.graphite, [0, (h + 3.65) / 2, 0], undefined, 24);
  k.of("metal");
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const p = (r: number, y: number): [number, number, number] => [Math.cos(a) * r, y, Math.sin(a) * r];
    k.pipe([p(R * 0.75, 3.4), p(R * 1.05, 3.7), p(R * 1.1, h)], 0.09, i % 2 ? PAINT.steel : PAINT.brass);
  }
  k.of("paint").torus(R * 1.02, 0.03, PAINT.warn, [0, 0.31, 0], [Math.PI / 2, 0, 0], 40);
};

export const enginebank: FixtureModel = (k, [w, d, h], c) => {
  cabinet(k, w, d, h, PAINT.slate);
  for (const x of [-0.6, 0.6]) {
    k.of("metal").torus(0.2, 0.03, PAINT.steel, [x, 1.5, d / 2 + 0.03]);
    k.of("gloss").cyl(0.19, 0.19, 0.02, 0xd8cfba, [x, 1.5, d / 2 + 0.02], [Math.PI / 2, 0, 0], 24);
    k.of("lit", 0.8).box(0.012, 0.15, 0.01, SIGNAL.hostile, [x + 0.03, 1.55, d / 2 + 0.038], [0, 0, -0.5], 0);
  }
  c.screen("power", 0.5, 0.34, [0, 1.5, d / 2 + 0.022]);
  telltales(k, w * 0.85, 1.08, d / 2 + 0.018, 8);
  k.of("rubber");
  for (let i = 0; i < 4; i++) k.of("metal").rod([-0.75 + i * 0.5, 0.78, d / 2 + 0.02], [-0.75 + i * 0.5, 0.88, d / 2 + 0.13], 0.014, PAINT.steel).of("gloss").ball(0.032, i === 3 ? SIGNAL.hostile : PAINT.ochre, [-0.75 + i * 0.5, 0.89, d / 2 + 0.14]);
};

export const lifesupport: FixtureModel = (k, [w, d, h]) => {
  k.of("paint").box(w, 0.7, d, PAINT.ash, [0, 0.35, 0]);
  k.of("gloss");
  for (let i = 0; i < 3; i++) k.cyl(0.19, 0.19, h - 0.9, i === 1 ? 0x7f9a94 : PAINT.bone, [-w / 2 + 0.28 + i * (w / 3), 0.7 + (h - 0.9) / 2, 0], undefined, 20).ball(0.19, i === 1 ? 0x7f9a94 : PAINT.bone, [-w / 2 + 0.28 + i * (w / 3), h - 0.2, 0], [1, 0.5, 1]);
  k.of("metal");
  for (let i = 0; i < 3; i++) k.torus(0.195, 0.014, PAINT.steel, [-w / 2 + 0.28 + i * (w / 3), 1.1, 0], [Math.PI / 2, 0, 0], 20).pipe([[-w / 2 + 0.28 + i * (w / 3), h - 0.12, 0], [-w / 2 + 0.28 + i * (w / 3), h + 0.1, -0.08], [0, h + 0.16, -d / 2]], 0.025, PAINT.brass);
  k.of("dark");
  for (let i = 0; i < 7; i++) k.box(0.03, 0.5, 0.02, PAINT.ink, [-0.55 + i * 0.09, 0.36, d / 2 + 0.005], undefined, 0);
  telltales(k, 0.5, 0.45, d / 2 + 0.006, 4);
};

/** The board you stand at in a fight: fuses, busbars and six big handles. */
export const junction: FixtureModel = (k, [w, d, h], c) => {
  cabinet(k, w, d, h, PAINT.slate);
  c.screen("power", 0.7, 0.44, [0, 1.6, d / 2 + 0.022]);
  k.of("metal");
  for (let i = 0; i < 3; i++) k.box(0.04, 0.66, 0.02, PAINT.brass, [-0.5 + i * 0.5, 0.98, d / 2 + 0.03], undefined, 0.006);
  for (let i = 0; i < 6; i++) {
    const x = -0.68 + i * 0.27;
    k.of("dark").box(0.17, 0.24, 0.05, PAINT.ink, [x, 0.98, d / 2 + 0.05], undefined, 0.01);
    k.of("metal").rod([x, 0.98, d / 2 + 0.07], [x, 1.08, d / 2 + 0.17], 0.013, PAINT.steel);
    k.of("gloss").box(0.1, 0.03, 0.03, i < 2 ? PAINT.ochre : i < 4 ? 0x5c7f9c : 0xa5483a, [x, 1.09, d / 2 + 0.18], undefined, 0.01);
    k.of("lit", 2.2).box(0.05, 0.014, 0.006, i % 2 ? AMBER : SIGNAL.resource, [x, 1.13, d / 2 + 0.02], undefined, 0);
  }
  k.of("rubber");
  for (const [x, col] of [[-0.75, PAINT.ochre], [-0.68, PAINT.clay], [0.7, PAINT.ink], [0.77, PAINT.ochre]] as const) k.pipe([[x, 0.7, d / 2 + 0.03], [x * 1.05, 0.4, d / 2 + 0.09], [x, 0.06, d / 2 + 0.05]], 0.022, col);
  k.of("paint").box(w - 0.1, 0.06, 0.008, PAINT.warn, [0, h - 0.12, d / 2 + 0.018], undefined, 0);
};

export const gunmount: FixtureModel = (k, [w, d, h]) => {
  k.of("dark").box(w, 0.3, d, PAINT.graphite, [0, 0.15, 0]).box(w * 0.3, h - 0.5, d * 0.7, PAINT.slate, [-w * 0.3, h / 2, -0.05]);
  k.of("metal").box(w * 0.95, 0.34, 0.34, 0x5f6468, [0.02, 1.12, 0], undefined, 0.05).cyl(0.13, 0.13, w * 0.5, 0x44484c, [w * 0.3, 1.12, 0], [0, 0, Math.PI / 2]).torus(0.16, 0.03, PAINT.steel, [w * 0.12, 1.12, 0], [0, Math.PI / 2, 0]);
  // The feed: a chute of cells curling in from below.
  k.of("dark").box(0.3, 0.72, 0.26, PAINT.slate, [0.1, 0.65, 0.05], [0, 0, 0.1]);
  k.of("metal");
  for (let i = 0; i < 6; i++) k.cyl(0.035, 0.035, 0.22, PAINT.brass, [0.02 + i * 0.015, 0.4 + i * 0.1, 0.13], [Math.PI / 2, 0, 0], 10);
  k.of("rubber").rod([-0.34, 1.32, 0.1], [-0.34, 1.5, 0.2], 0.022, PAINT.ink);
  k.of("paint").box(w * 0.9, 0.05, 0.01, PAINT.warn, [0, 0.28, d / 2], undefined, 0);
  telltales(k, 0.4, 1.4, 0.18, 2);
};

export const ammo: FixtureModel = (k, [w, d, h]) => {
  k.of("paint").box(w, h, d, PAINT.olive, [0, h / 2, -0.02], undefined, 0.03);
  k.of("dark").box(w - 0.14, h - 0.3, 0.05, PAINT.ink, [0, h / 2, d / 2 - 0.03]);
  for (let r = 0; r < 4; r++) {
    k.of("metal").box(w - 0.16, 0.02, 0.12, PAINT.steel, [0, 0.3 + r * 0.42, d / 2 + 0.01], undefined, 0.004);
    for (let i = 0; i < 6; i++) {
      k.of("metal").cyl(0.055, 0.06, 0.26, r === 0 ? 0x5a6468 : PAINT.brass, [-w / 2 + 0.2 + i * 0.16, 0.45 + r * 0.42, d / 2 + 0.01], undefined, 12);
      k.of("lit", 2).cyl(0.03, 0.03, 0.012, r === 0 ? SIGNAL.friendly : AMBER, [-w / 2 + 0.2 + i * 0.16, 0.586 + r * 0.42, d / 2 + 0.01], undefined, 10);
    }
  }
  k.of("paint").box(w - 0.2, 0.06, 0.01, PAINT.warn, [0, h - 0.08, d / 2 - 0.01], undefined, 0);
};

export const refinery: FixtureModel = (k, [w, d, h], c) => {
  k.of("dark").box(w, 0.5, d, PAINT.slate, [0, 0.25, 0]);
  k.of("metal").lathe([[0.42, 0.5], [0.52, 0.65], [0.52, 1.5], [0.36, 1.78], [0.16, 1.88], [0.16, h]], 0x7d7f80, [-w * 0.24, 0, 0]);
  for (const y of [0.75, 1.1, 1.45]) k.torus(0.53, 0.03, PAINT.steel, [-w * 0.24, y, 0], [Math.PI / 2, 0, 0]);
  // The melt shows through a slot.
  k.of("lit", 4.5).box(0.34, 0.07, 0.06, 0xff7a22, [-w * 0.24, 0.93, 0.5], undefined, 0.01);
  k.of("dark").box(0.44, 0.17, 0.08, PAINT.ink, [-w * 0.24, 0.93, 0.47], undefined, 0.02);
  k.of("paint").box(0.9, 1.3, d * 0.8, PAINT.ochre, [w * 0.26, 1.15, 0], undefined, 0.04);
  c.screen("refine", 0.6, 0.36, [w * 0.26, 1.42, d * 0.4 + 0.012]);
  telltales(k, 0.7, 1.05, d * 0.4 + 0.006, 6);
  k.of("metal").pipe([[-w * 0.05, 1.3, 0.1], [w * 0.05, 1.5, 0.2], [w * 0.1, 1.9, 0.1], [w * 0.26, 2.05, 0], [w * 0.26, 1.8, 0]], 0.05, PAINT.brass);
  k.of("dark").box(0.7, 0.16, 0.3, PAINT.graphite, [w * 0.26, 0.6, d / 2 + 0.06], [0.2, 0, 0]);
};

export const fuelproc: FixtureModel = (k, [w, d, h]) => {
  k.of("dark").box(w, 0.3, d, PAINT.slate, [0, 0.15, 0]);
  k.of("gloss");
  k.both((s) => k.lathe([[0, 0.3], [0.26, 0.42], [0.28, 0.6], [0.28, h - 0.5], [0.2, h - 0.3], [0, h - 0.24]], s > 0 ? 0x9fb0b4 : PAINT.bone, [s * 0.34, 0, 0]));
  k.of("metal");
  k.both((s) => k.torus(0.285, 0.02, PAINT.steel, [s * 0.34, 0.9, 0], [Math.PI / 2, 0, 0]).torus(0.285, 0.02, PAINT.steel, [s * 0.34, 1.5, 0], [Math.PI / 2, 0, 0]));
  k.pipe([[-0.34, h - 0.26, 0], [-0.34, h, 0], [0.34, h, 0], [0.34, h - 0.26, 0]], 0.04, PAINT.steel);
  k.of("lit", 2.4).box(0.03, 0.8, 0.02, 0x9fd4ea, [-0.34, 1.15, 0.285], undefined, 0).box(0.03, 0.5, 0.02, AMBER, [0.34, 1.05, 0.285], undefined, 0);
};

export const extractor: FixtureModel = (k, [w, d, h], c) => {
  k.of("paint").box(w, h - 0.35, d, PAINT.slate, [0, (h - 0.35) / 2, 0]);
  k.of("dark").box(w, 0.08, d * 0.9, PAINT.graphite, [0, h - 0.3, 0.02], [0.35, 0, 0]);
  c.screen("scan", w * 0.5, 0.32, [0, h - 0.08, -0.14], [-0.3, 0, 0]);
  k.box(w * 0.56, 0.38, 0.05, PAINT.graphite, [0, h - 0.09, -0.17], [-0.3, 0, 0]);
  k.both((s) => {
    k.of("rubber").rod([s * 0.62, h - 0.28, 0.06], [s * 0.6, h - 0.06, 0.12], 0.024, PAINT.ink);
    k.of("gloss").ball(0.04, PAINT.ochre, [s * 0.6, h - 0.05, 0.12]);
  });
  telltales(k, w * 0.7, 0.6, d / 2 + 0.006, 1);
};

export const pipes: FixtureModel = (k, [w, d, h]) => {
  k.of("metal");
  const runs: [number, number, number, number][] = [[-0.1, 0.4, 0.07, PAINT.steel], [0.02, 0.8, 0.09, PAINT.brass], [-0.08, 1.25, 0.06, PAINT.rust], [0.04, 1.6, 0.05, PAINT.steel], [-0.05, 1.95, 0.08, 0x6b7074]];
  for (const [x, y, r, c] of runs) {
    k.rod([x, y, -d / 2], [x, y, d / 2], r, c, 12);
    for (const z of [-d * 0.36, 0.1, d * 0.36]) k.torus(r + 0.015, 0.02, PAINT.slate, [x, y, z], undefined, 16);
  }
  k.of("gloss").torus(0.13, 0.018, 0xa5483a, [0.16, 0.8, 0.4], [0, Math.PI / 2, 0], 20);
  k.of("dark");
  for (const z of [-d * 0.36, d * 0.36]) k.box(w * 0.5, h, 0.06, PAINT.slate, [-w / 4, h / 2, z]);
};
