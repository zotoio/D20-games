import { PAINT, SIGNAL } from "../../../content/palette.ts";
import type { FixtureModel } from "./types.ts";

const LINEN = 0xb9ab92;
const BLANKET = 0x6d4637;

export const bunk: FixtureModel = (k, [w, d]) => {
  k.of("paint").box(w, 0.34, d, PAINT.ash, [0, 0.17, 0], undefined, 0.03);
  k.of("dark");
  for (const z of [-0.45, 0.45]) k.box(0.02, 0.2, 0.74, PAINT.slate, [w / 2, 0.17, z], undefined, 0.01).box(0.03, 0.02, 0.16, PAINT.steel, [w / 2 + 0.01, 0.24, z]);
  k.of("cloth").box(w - 0.06, 0.13, d - 0.06, LINEN, [0, 0.42, 0], undefined, 0.05);
  k.box(w - 0.03, 0.09, d * 0.62, BLANKET, [0, 0.485, d * 0.17], undefined, 0.035).box(w - 0.03, 0.05, 0.22, LINEN, [0, 0.52, -d * 0.14], [0.05, 0, 0], 0.02);
  k.box(w * 0.72, 0.12, 0.34, 0xd4c9b4, [0, 0.52, -d / 2 + 0.24], [0.08, 0, 0], 0.05);
  // A shelf, a book and a reading light.
  k.of("paint").box(w, 0.03, 0.2, PAINT.ash, [0, 0.98, -d / 2 + 0.1]);
  k.of("cloth").box(0.05, 0.19, 0.13, PAINT.navy, [-0.22, 1.09, -d / 2 + 0.1], undefined, 0.004).box(0.04, 0.17, 0.13, PAINT.clay, [-0.17, 1.08, -d / 2 + 0.1], undefined, 0.004).box(0.045, 0.2, 0.13, PAINT.olive, [-0.12, 1.095, -d / 2 + 0.1], [0, 0, -0.18], 0.004);
  k.of("lit", 3).box(0.2, 0.025, 0.04, 0xffcf96, [0.12, 0.955, -d / 2 + 0.12], undefined, 0.005);
};

/** A pod with its lid up and frost on the glass. */
export const cryopod: FixtureModel = (k, [w, d], c) => {
  k.of("paint").box(w, 0.42, d, PAINT.bone, [0, 0.23, 0], undefined, 0.09);
  k.of("dark").box(w + 0.03, 0.08, d - 0.2, PAINT.graphite, [0, 0.06, 0], undefined, 0.02).box(w - 0.12, 0.06, d - 0.22, PAINT.ink, [0, 0.45, 0.02], undefined, 0.02);
  k.of("cloth").box(w - 0.24, 0.08, d - 0.42, 0x7d8a8e, [0, 0.47, 0.03], undefined, 0.035).box(0.32, 0.09, 0.24, 0x99a4a6, [0, 0.52, -d / 2 + 0.4], undefined, 0.04);
  k.at([-w / 2 + 0.04, 0.5, 0], [0, 0, 1.08], () => {
    k.of("paint").box(0.06, 0.06, d - 0.12, PAINT.bone, [0.02, 0, 0]).box(0.06, 0.06, d - 0.12, PAINT.bone, [w - 0.1, 0, 0]);
    k.box(w - 0.08, 0.06, 0.1, PAINT.bone, [w / 2 - 0.04, 0, d / 2 - 0.1]).box(w - 0.08, 0.06, 0.1, PAINT.bone, [w / 2 - 0.04, 0, -d / 2 + 0.1]);
    k.of("crystal").box(w - 0.18, 0.02, d - 0.28, 0x8fb0bd, [w / 2 - 0.04, 0.01, 0], undefined, 0.005);
  });
  k.of("lit", 2.2);
  k.both((s) => k.box(0.012, 0.02, d - 0.5, 0x8ec8e0, [s * (w / 2 - 0.08), 0.485, 0.02], undefined, 0));
  k.of("metal").pipe([[0.2, 0.4, -d / 2], [0.2, 0.7, -d / 2 - 0.05], [0.05, 1.1, -d / 2 - 0.02]], 0.03, PAINT.steel).pipe([[0.3, 0.4, -d / 2], [0.3, 0.8, -d / 2 - 0.05], [0.18, 1.1, -d / 2 - 0.02]], 0.022, PAINT.brass);
  k.of("dark").box(0.3, 0.22, 0.05, PAINT.slate, [0.02, 0.66, d / 2 - 0.05], [-0.5, 0, 0]);
  c.screen("cryo", 0.25, 0.16, [0.02, 0.675, d / 2 - 0.02], [-0.5, 0, 0]);
};

export const galley: FixtureModel = (k, [w, d, h]) => {
  k.of("paint").box(w, 0.9, d, PAINT.ash, [0, 0.45, 0]).box(w, 0.62, d * 0.62, PAINT.bone, [0, h - 0.31, -d * 0.19]);
  k.of("metal").box(w, 0.04, d + 0.03, PAINT.steel, [0, 0.92, 0.01]);
  k.of("dark");
  for (let i = 0; i < 4; i++) k.box(w / 4 - 0.03, 0.66, 0.02, PAINT.slate, [-w / 2 + (i + 0.5) * (w / 4), 0.48, d / 2], undefined, 0.01);
  k.of("metal").cyl(0.17, 0.13, 0.1, PAINT.steel, [-w * 0.28, 0.9, 0.06]).pipe([[-w * 0.28, 0.94, -0.2], [-w * 0.28, 1.22, -0.18], [-w * 0.28, 1.18, 0]], 0.014, PAINT.steel);
  k.of("gloss").cyl(0.045, 0.038, 0.1, PAINT.clay, [0.1, 0.99, 0.1]).cyl(0.045, 0.038, 0.1, PAINT.navy, [0.24, 0.99, 0.02]).cyl(0.1, 0.11, 0.24, PAINT.graphite, [w * 0.33, 1.06, 0]);
  k.of("lit", 2.4).box(w - 0.2, 0.02, 0.05, 0xffd9a4, [0, h - 0.63, 0.02], undefined, 0);
  k.of("lit", 1.4).box(0.05, 0.05, 0.01, SIGNAL.resource, [w * 0.33, 1.1, 0.108], undefined, 0);
};

export const table: FixtureModel = (k, [w, d, h]) => {
  k.of("paint").box(w, 0.05, d, 0x9c8a6c, [0, h, 0], undefined, 0.02);
  k.of("dark").cyl(0.06, 0.06, h, PAINT.slate, [0, h / 2, 0]).box(0.7, 0.03, 0.5, PAINT.slate, [0, 0.02, 0]);
  k.of("cloth");
  k.both((s) => k.box(w * 0.86, 0.08, 0.32, PAINT.clay, [0, 0.45, s * (d / 2 + 0.24)], undefined, 0.03));
  k.of("dark");
  k.both((s) => k.box(0.08, 0.42, 0.08, PAINT.slate, [0, 0.21, s * (d / 2 + 0.24)]));
  k.of("gloss").cyl(0.045, 0.038, 0.1, PAINT.bone, [0.4, h + 0.07, 0.12]);
  k.of("cloth").box(0.3, 0.012, 0.21, 0xcfc6b2, [-0.3, h + 0.03, -0.05], [0, 0.3, 0], 0).box(0.3, 0.012, 0.21, 0xbfb59f, [-0.18, h + 0.036, 0.05], [0, -0.2, 0], 0);
};

export const medbed: FixtureModel = (k, [w, d, h]) => {
  k.of("paint").box(w * 0.7, 0.5, d * 0.7, PAINT.bone, [0, 0.3, 0], undefined, 0.05).box(w, 0.1, d, 0xd6d6cf, [0, 0.62, 0], undefined, 0.03);
  k.of("cloth").box(w - 0.1, 0.09, d - 0.1, 0x93aaa6, [0, 0.7, 0], undefined, 0.04).box(w * 0.6, 0.08, 0.3, 0xd9d6cb, [0, 0.77, -d / 2 + 0.25], undefined, 0.035);
  // An arm over the bed carries the lamp and the scanner.
  k.of("metal").pipe([[-w / 2 - 0.03, 0.5, -0.5], [-w / 2 - 0.05, 1.5, -0.5], [-w / 2 + 0.1, 1.9, -0.5], [0, 1.92, -0.3]], 0.032, PAINT.steel);
  k.of("paint").box(0.46, 0.07, 0.3, PAINT.bone, [0.02, 1.88, -0.16], undefined, 0.03);
  k.of("lit", 5).box(0.34, 0.012, 0.18, 0xeaf6f4, [0.02, 1.838, -0.16], undefined, 0);
  k.of("lit", 1.6).box(0.012, h * 0.04, d * 0.5, SIGNAL.friendly, [w / 2, 0.62, 0], undefined, 0);
};

export const locker: FixtureModel = (k, [w, d, h]) => {
  k.of("paint").box(w, h, d, PAINT.ash, [0, h / 2, 0], undefined, 0.02);
  k.of("dark");
  k.both((s) => {
    k.box(w / 2 - 0.03, h - 0.14, 0.02, PAINT.slate, [(s * w) / 4, h / 2, d / 2], undefined, 0.012);
    k.box(0.02, 0.16, 0.03, PAINT.steel, [s * 0.04, h * 0.5, d / 2 + 0.02]);
    for (let i = 0; i < 5; i++) k.box(w / 2 - 0.16, 0.012, 0.01, PAINT.ink, [(s * w) / 4, h - 0.24 - i * 0.03, d / 2 + 0.012], undefined, 0);
  });
  k.of("paint").box(w / 2 - 0.12, 0.05, 0.006, PAINT.ochre, [w / 4, h * 0.72, d / 2 + 0.013], undefined, 0);
};

/** Two suits on hangers, helmets above. */
export const suitrack: FixtureModel = (k, [w, d, h]) => {
  k.of("dark").box(w, h, 0.06, PAINT.graphite, [0, h / 2, -d / 2 + 0.03]).box(w, 0.08, d, PAINT.slate, [0, 0.04, 0]).box(w, 0.06, d, PAINT.slate, [0, h - 0.03, 0]);
  k.both((s) => {
    const x = s * w * 0.24;
    k.of("cloth").box(0.4, 0.56, 0.22, 0xb6ac96, [x, 1.16, 0], undefined, 0.09).box(0.17, 0.72, 0.18, 0xa89e88, [x - 0.1, 0.52, 0.01], undefined, 0.06).box(0.17, 0.72, 0.18, 0xa89e88, [x + 0.1, 0.52, 0.01], undefined, 0.06);
    k.both((a) => k.box(0.13, 0.58, 0.14, 0xb6ac96, [x + a * 0.26, 1.08, 0], [0, 0, a * 0.1], 0.05).box(0.11, 0.12, 0.12, PAINT.graphite, [x + a * 0.29, 0.76, 0.01], undefined, 0.04));
    k.of("rubber").box(0.16, 0.12, 0.28, PAINT.graphite, [x - 0.1, 0.14, 0.04], undefined, 0.04).box(0.16, 0.12, 0.28, PAINT.graphite, [x + 0.1, 0.14, 0.04], undefined, 0.04);
    k.of("dark").box(0.24, 0.16, 0.06, PAINT.slate, [x, 1.14, 0.13], undefined, 0.02);
    k.of("lit", 1.8).box(0.05, 0.015, 0.01, SIGNAL.instrument, [x - 0.05, 1.16, 0.165], undefined, 0).box(0.03, 0.015, 0.01, SIGNAL.resource, [x + 0.05, 1.16, 0.165], undefined, 0);
    k.of("paint").ball(0.165, 0xc8bfab, [x, 1.66, 0.02], [1, 1.05, 1.05]).torus(0.13, 0.03, PAINT.slate, [x, 1.5, 0.01], [Math.PI / 2, 0, 0], 18);
    k.of("crystal").ball(0.14, 0x2a1d0e, [x, 1.67, 0.07], [0.98, 0.8, 0.9]);
    k.of("cloth").box(0.42, 0.05, 0.226, PAINT.ochre, [x, 1.3, 0], undefined, 0.01);
  });
};
