import { PAINT, SIGNAL } from "../../../content/palette.ts";
import type { FixtureModel } from "./types.ts";

export const cargoterm: FixtureModel = (k, [w, d, h], c) => {
  k.of("dark").box(w * 0.5, h - 0.25, d * 0.5, PAINT.slate, [0, (h - 0.25) / 2, -0.04]).box(w, 0.42, 0.09, PAINT.graphite, [0, h - 0.05, 0], [-0.35, 0, 0], 0.03);
  c.screen("cargo", w - 0.12, 0.32, [0, h - 0.035, 0.047], [-0.35, 0, 0]);
  k.of("paint").box(w * 0.6, 0.06, d, PAINT.ochre, [0, 0.03, 0]);
};

export const airlock: FixtureModel = (k, [w, d, h]) => {
  k.of("paint").box(w, h, d, PAINT.ochre, [0, 1.25, 0], undefined, 0.02);
  k.of("dark").box(w - 0.08, h * 0.4, 0.03, PAINT.ink, [0, 1.33, d / 2]);
  k.of("lit", 3).box(w - 0.14, 0.03, 0.01, SIGNAL.resource, [0, 1.38, d / 2 + 0.018], undefined, 0).box(w - 0.14, 0.03, 0.01, SIGNAL.instrument, [0, 1.31, d / 2 + 0.018], undefined, 0);
  k.of("gloss").cyl(0.05, 0.055, 0.05, SIGNAL.hostile, [0, 1.15, d / 2 + 0.02], [Math.PI / 2, 0, 0], 18);
  k.of("metal").torus(0.065, 0.01, PAINT.steel, [0, 1.15, d / 2 + 0.01]);
};

export const roverdock: FixtureModel = (k, [w, d, h], c) => {
  k.of("paint").box(w, h, d, PAINT.ochre, [0, h / 2, 0], undefined, 0.04);
  k.of("dark").box(w - 0.1, 0.3, 0.03, PAINT.ink, [0, h - 0.22, d / 2]);
  c.screen("cargo", w - 0.16, 0.24, [0, h - 0.22, d / 2 + 0.018]);
  k.of("rubber").pipe([[0.2, 0.5, d / 2], [0.32, 0.3, d / 2 + 0.3], [0.1, 0.06, d / 2 + 0.6], [0.5, 0.04, d / 2 + 0.9]], 0.03, PAINT.ink);
};

/** The slots a stack stands in. The crates themselves come and go with the cargo. */
export const crates: FixtureModel = () => undefined;
