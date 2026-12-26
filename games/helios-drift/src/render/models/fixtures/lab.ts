import { PAINT, SIGNAL } from "../../../content/palette.ts";
import type { FixtureModel } from "./types.ts";

const AMBER = SIGNAL.instrument;

/** A round table with chrome projector heads & polished reflective emitter deck. The globe over it is drawn by the view. */
export const holotable: FixtureModel = (k, [w, , h], c) => {
  const R = w / 2;
  k.of("dark").cyl(R * 0.72, R * 0.82, 0.5, PAINT.graphite, [0, 0.25, 0], undefined, 16).cyl(R * 0.52, R * 0.64, 0.3, PAINT.slate, [0, 0.62, 0], undefined, 16);
  k.of("chrome").torus(R * 0.65, 0.018, PAINT.steel, [0, 0.48, 0], [Math.PI / 2, 0, 0], 24, 6);
  k.of("gloss").cyl(R, R * 0.92, 0.12, PAINT.bone, [0, h - 0.14, 0], undefined, 24);
  k.of("chrome").torus(R * 0.99, 0.014, PAINT.steel, [0, h - 0.08, 0], [Math.PI / 2, 0, 0], 32, 6);
  k.of("crystal").cyl(R * 0.73, R * 0.73, 0.022, 0x101c24, [0, h - 0.07, 0], undefined, 40);
  k.of("lit", 2.4).torus(R * 0.745, 0.013, AMBER, [0, h - 0.06, 0], [Math.PI / 2, 0, 0], 48);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    k.of("dark").box(0.13, 0.1, 0.11, PAINT.slate, [Math.cos(a) * R * 0.85, h - 0.05, Math.sin(a) * R * 0.85], [0, -a, 0], 0.015);
    k.of("brass").cyl(0.032, 0.04, 0.03, PAINT.brass, [Math.cos(a) * R * 0.82, h - 0.012, Math.sin(a) * R * 0.82], undefined, 12);
    k.of("lit", 4.2).ball(0.022, 0xffc98a, [Math.cos(a) * R * 0.8, h, Math.sin(a) * R * 0.8], undefined, 10);
  }
  k.of("dark").box(0.72, 0.045, 0.24, PAINT.slate, [0, h - 0.06, R * 0.94], [0.4, 0, 0], 0.012);
  k.of("chrome").box(0.54, 0.014, 0.014, PAINT.steel, [0, h - 0.04, R * 0.945 + 0.09], [0.4, 0, 0], 0.003);
  c.screen("scan", 0.5, 0.16, [0, h - 0.03, R * 0.945], [-1.17, 0, 0]);
};

export const labbench: FixtureModel = (k, [w, d, h], c) => {
  k.of("gloss").box(w, h - 0.2, d, PAINT.bone, [0, (h - 0.2) / 2, 0], undefined, 0.018);
  k.of("dark");
  for (let i = 0; i < 4; i++) {
    k.box(w / 4 - 0.03, 0.34, 0.022, PAINT.ash, [-w / 2 + (i + 0.5) * (w / 4), 0.6, d / 2], undefined, 0.01);
    k.of("chrome").box(0.12, 0.014, 0.022, PAINT.steel, [-w / 2 + (i + 0.5) * (w / 4), 0.7, d / 2 + 0.016], undefined, 0.004).of("dark");
  }
  k.of("chrome").box(w, 0.032, d + 0.024, PAINT.steel, [0, h - 0.19, 0], undefined, 0.008);
  // Machined optical microscope, reflective crystal sample jars and illuminated bio-glove box.
  k.of("dark").box(0.21, 0.042, 0.25, PAINT.graphite, [-w * 0.3, h - 0.15, 0], undefined, 0.01);
  k.of("chrome").rod([-w * 0.3, h - 0.14, -0.08], [-w * 0.3, h + 0.2, -0.04], 0.028, PAINT.steel, 12).rod([-w * 0.3, h + 0.02, 0.05], [-w * 0.3, h + 0.27, -0.02], 0.034, PAINT.steel, 12);
  k.of("brass").torus(0.038, 0.008, PAINT.brass, [-w * 0.3, h + 0.12, 0.025], [Math.PI / 2, 0, 0], 12, 5);
  for (let i = 0; i < 4; i++) {
    k.of("crystal").cyl(0.05, 0.05, 0.16, [0x4c9e82, 0x9b5492, 0xb09644, 0x4c8ab8][i]!, [-0.1 + i * 0.13, h - 0.1, -0.16], undefined, 16);
    k.of("chrome").cyl(0.054, 0.054, 0.022, PAINT.steel, [-0.1 + i * 0.13, h - 0.015, -0.16], undefined, 14);
  }
  k.of("gloss").box(0.62, 0.41, 0.43, 0xd6d6cf, [w * 0.3, h + 0.03, -0.05], undefined, 0.05);
  k.of("crystal").box(0.52, 0.25, 0.022, 0x1e3844, [w * 0.3, h + 0.07, 0.165], undefined, 0.01);
  k.of("lit", 2.8).box(0.44, 0.012, 0.3, 0xe8f2ec, [w * 0.3, h + 0.2, 0.02], undefined, 0);
  c.screen("scan", 0.42, 0.26, [0.05, h + 0.22, -d / 2 + 0.06]);
};

/** A chart table for a fight: the tactical plot display lies flat beneath reflective glass & chrome grab rails. */
export const plot: FixtureModel = (k, [w, d, h], c) => {
  k.of("dark").box(w * 0.6, h - 0.14, d * 0.6, PAINT.graphite, [0, (h - 0.14) / 2, 0], undefined, 0.03).box(w, 0.12, d, PAINT.slate, [0, h - 0.07, 0], undefined, 0.04);
  k.of("chrome");
  k.both((s) => k.rod([s * (w / 2 + 0.03), h, -d / 2 + 0.1], [s * (w / 2 + 0.03), h, d / 2 - 0.1], 0.018, PAINT.steel, 10));
  c.screen("tactical", w - 0.2, d - 0.2, [0, h - 0.004, 0], [-Math.PI / 2, 0, 0]);
};
