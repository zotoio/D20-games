import { PAINT, SIGNAL } from "../../../content/palette.ts";
import type { FixtureModel } from "./types.ts";

const AMBER = SIGNAL.instrument;

/** A round table with projector heads. The globe over it is drawn by the view. */
export const holotable: FixtureModel = (k, [w, , h], c) => {
  const R = w / 2;
  k.of("dark").cyl(R * 0.7, R * 0.8, 0.5, PAINT.graphite, [0, 0.25, 0], undefined, 8).cyl(R * 0.5, R * 0.62, 0.3, PAINT.slate, [0, 0.62, 0], undefined, 8);
  k.of("paint").cyl(R, R * 0.92, 0.12, PAINT.bone, [0, h - 0.14, 0], undefined, 8);
  k.of("crystal").cyl(R * 0.72, R * 0.72, 0.02, 0x17140f, [0, h - 0.07, 0], undefined, 40);
  k.of("lit", 2.2).torus(R * 0.74, 0.012, AMBER, [0, h - 0.06, 0], [Math.PI / 2, 0, 0], 48);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    k.of("dark").box(0.12, 0.1, 0.1, PAINT.slate, [Math.cos(a) * R * 0.85, h - 0.05, Math.sin(a) * R * 0.85], [0, -a, 0]);
    k.of("lit", 4).ball(0.02, 0xffc98a, [Math.cos(a) * R * 0.8, h - 0.01, Math.sin(a) * R * 0.8]);
  }
  k.of("dark").box(0.7, 0.04, 0.22, PAINT.slate, [0, h - 0.06, R * 0.94], [0.4, 0, 0]);
  c.screen("scan", 0.5, 0.16, [0, h - 0.03, R * 0.945], [-1.17, 0, 0]);
};

export const labbench: FixtureModel = (k, [w, d, h], c) => {
  k.of("paint").box(w, h - 0.2, d, PAINT.bone, [0, (h - 0.2) / 2, 0]);
  k.of("dark");
  for (let i = 0; i < 4; i++) k.box(w / 4 - 0.03, 0.34, 0.02, PAINT.ash, [-w / 2 + (i + 0.5) * (w / 4), 0.6, d / 2], undefined, 0.01);
  k.of("metal").box(w, 0.03, d + 0.02, PAINT.steel, [0, h - 0.19, 0]);
  // A microscope, sample jars and a glove box.
  k.of("dark").box(0.2, 0.04, 0.24, PAINT.graphite, [-w * 0.3, h - 0.15, 0]).rod([-w * 0.3, h - 0.14, -0.08], [-w * 0.3, h + 0.2, -0.04], 0.028, PAINT.slate).rod([-w * 0.3, h + 0.02, 0.05], [-w * 0.3, h + 0.26, -0.02], 0.034, PAINT.bone);
  k.of("crystal");
  for (let i = 0; i < 4; i++) k.cyl(0.05, 0.05, 0.16, [0x5e8f7a, 0x8f5a86, 0x9a8a4c, 0x5a7f9c][i]!, [-0.1 + i * 0.13, h - 0.1, -0.16], undefined, 14);
  k.of("paint").box(0.6, 0.4, 0.42, 0xd6d6cf, [w * 0.3, h + 0.03, -0.05], undefined, 0.05);
  k.of("crystal").box(0.5, 0.24, 0.02, 0x3a4c50, [w * 0.3, h + 0.07, 0.165], undefined, 0.01);
  k.of("lit", 2.6).box(0.44, 0.012, 0.3, 0xe8f2ec, [w * 0.3, h + 0.2, 0.02], undefined, 0);
  c.screen("scan", 0.42, 0.26, [0.05, h + 0.22, -d / 2 + 0.06]);
};

/** A chart table for a fight: the plot is a display lying flat. */
export const plot: FixtureModel = (k, [w, d, h], c) => {
  k.of("dark").box(w * 0.6, h - 0.14, d * 0.6, PAINT.graphite, [0, (h - 0.14) / 2, 0]).box(w, 0.12, d, PAINT.slate, [0, h - 0.07, 0], undefined, 0.04);
  k.of("metal");
  k.both((s) => k.rod([s * (w / 2 + 0.03), h, -d / 2 + 0.1], [s * (w / 2 + 0.03), h, d / 2 - 0.1], 0.016, PAINT.steel));
  c.screen("tactical", w - 0.2, d - 0.2, [0, h - 0.004, 0], [-Math.PI / 2, 0, 0]);
};
