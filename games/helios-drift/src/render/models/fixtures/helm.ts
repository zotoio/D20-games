import { PAINT, SIGNAL } from "../../../content/palette.ts";
import type { Kit } from "../../kit.ts";
import type { FixtureModel } from "./types.ts";

const AMBER = SIGNAL.instrument;

function seat(k: Kit, headrest: boolean): void {
  k.of("dark").cyl(0.09, 0.13, 0.3, PAINT.graphite, [0, 0.15, 0.04]).box(0.44, 0.04, 0.44, PAINT.slate, [0, 0.31, 0.04]);
  k.of("cloth").box(0.5, 0.12, 0.5, PAINT.clay, [0, 0.42, -0.02], [0.05, 0, 0], 0.05);
  k.box(0.09, 0.14, 0.48, 0x5e3c2e, [0.25, 0.47, -0.02], [0.05, 0, 0], 0.04).box(0.09, 0.14, 0.48, 0x5e3c2e, [-0.25, 0.47, -0.02], [0.05, 0, 0], 0.04);
  k.at([0, 0.45, 0.24], [0.16, 0, 0], () => {
    k.of("dark").box(0.54, 0.76, 0.08, PAINT.graphite, [0, 0.4, 0.05], undefined, 0.05);
    k.of("cloth");
    for (const [y, h] of [[0.16, 0.24], [0.42, 0.22], [0.65, 0.18]] as const) k.box(0.4, h, 0.09, PAINT.clay, [0, y, -0.02], undefined, 0.035);
    k.both((s) => k.box(0.09, 0.62, 0.13, 0x5e3c2e, [s * 0.24, 0.4, -0.03], [0, s * 0.3, 0], 0.04));
    if (headrest) k.box(0.3, 0.2, 0.1, 0x5e3c2e, [0, 0.88, -0.02], undefined, 0.04);
    // Harness.
    k.of("cloth");
    k.both((s) => k.box(0.045, 0.62, 0.012, PAINT.ochre, [s * 0.11, 0.46, -0.075], [0, 0, s * 0.06], 0));
    k.of("metal").box(0.08, 0.07, 0.025, PAINT.steel, [0, 0.2, -0.085]);
  });
}

/** The pilot's seat, its armrest controls, and a dash that runs to the windows. */
export const helm: FixtureModel = (k, _size, c) => {
  seat(k, true);
  k.both((s) => {
    k.of("dark").box(0.15, 0.05, 0.46, PAINT.graphite, [s * 0.37, 0.66, -0.04]).box(0.1, 0.34, 0.12, PAINT.slate, [s * 0.37, 0.48, 0.08]);
    k.of("lit", 1.4);
    for (let i = 0; i < 4; i++) k.box(0.018, 0.006, 0.018, i === 1 ? SIGNAL.resource : AMBER, [s * 0.4, 0.688, 0.02 + i * 0.04], undefined, 0);
  });
  // Stick to the right, throttle to the left.
  k.of("rubber").rod([0.37, 0.68, -0.18], [0.36, 0.84, -0.22], 0.022, PAINT.ink).box(0.05, 0.08, 0.055, PAINT.graphite, [0.36, 0.86, -0.225], [-0.2, 0, 0], 0.015);
  k.of("lit", 1.6).box(0.014, 0.012, 0.014, SIGNAL.hostile, [0.36, 0.905, -0.215], undefined, 0);
  k.of("dark").box(0.06, 0.03, 0.2, PAINT.ink, [-0.37, 0.69, -0.16]);
  k.of("metal").rod([-0.37, 0.69, -0.18], [-0.37, 0.79, -0.21], 0.012, PAINT.steel);
  k.of("rubber").box(0.1, 0.035, 0.04, PAINT.ochre, [-0.37, 0.8, -0.215], undefined, 0.012);

  const wall = c.room.z[0] - c.at.z;
  const half = Math.min((c.room.x[1] - c.room.x[0]) / 2 - 0.05, 1.7);
  const depth = Math.max(0.2, -wall - 0.92);
  k.of("dark");
  // The box under the windows, then a sculpted glare shield with metallic trim and annunciator brow.
  const shieldW = Math.min(half * 2, 2.15);
  k.box(half * 2, 0.5, depth, PAINT.graphite, [0, 0.32, wall + depth / 2], undefined, 0.04);
  k.box(half * 2, 0.12, depth + 0.16, PAINT.slate, [0, 0.64, wall + depth / 2 + 0.06], [0.06, 0, 0], 0.03);
  k.of("rubber").box(shieldW, 0.038, 0.32, PAINT.graphite, [0, 0.905, -0.93], [0.1, 0, 0], 0.014);
  k.of("metal").box(shieldW - 0.04, 0.012, 0.018, PAINT.steel, [0, 0.892, -0.772], [0.1, 0, 0], 0.004);
  // Master caution / standby annunciator strip tucked beneath the glare shield brow.
  k.of("dark").box(0.56, 0.036, 0.036, PAINT.ink, [0, 0.868, -0.79], [-0.15, 0, 0], 0.008);
  k.of("lit", 1.35);
  for (let i = 0; i < 6; i++) {
    const col = i === 0 || i === 5 ? SIGNAL.resource : i === 2 || i === 3 ? SIGNAL.friendly : AMBER;
    k.box(0.036, 0.01, 0.008, col, [-0.2 + i * 0.08, 0.868, -0.771], [-0.15, 0, 0], 0);
  }
  // Milled display housings with alloy corner bevel trim.
  k.of("dark");
  k.box(0.62, 0.42, 0.07, PAINT.slate, [0, 0.69, -0.83], [-0.42, 0, 0], 0.02);
  k.of("metal").box(0.58, 0.37, 0.014, PAINT.steel, [0, 0.698, -0.798], [-0.42, 0, 0], 0.006);
  k.both((s) => {
    k.of("dark").box(0.54, 0.4, 0.07, PAINT.slate, [s * 0.56, 0.69, -0.72], [-0.42, -s * 0.42, 0], 0.02);
    k.of("metal").box(0.5, 0.35, 0.014, PAINT.steel, [s * 0.552, 0.698, -0.69], [-0.42, -s * 0.42, 0], 0.006);
    // Side rotary avionics knobs on the outer dash wings.
    for (let j = 0; j < 2; j++) {
      k.of("metal").cyl(0.018, 0.021, 0.024, PAINT.steel, [s * (0.86 + j * 0.06), 0.67, -0.61 + j * 0.04], [0.4, 0, 0], 10);
    }
  });
  c.screen("nav", 0.54, 0.33, [0, 0.705, -0.787], [-0.42, 0, 0]);
  c.screen("flight", 0.46, 0.31, [-0.545, 0.705, -0.68], [-0.42, 0.42, 0]);
  c.screen("systems", 0.46, 0.31, [0.545, 0.705, -0.68], [-0.42, -0.42, 0]);
  // A row of guarded switches with machined protective rails under the middle display.
  k.of("dark").box(0.62, 0.032, 0.17, PAINT.graphite, [0, 0.505, -0.68], [0.12, 0, 0], 0.01);
  k.of("metal");
  for (let i = 0; i < 9; i++) {
    const sx = -0.24 + i * 0.06;
    k.box(0.012, 0.032, 0.012, PAINT.steel, [sx, 0.53, -0.68], [i % 3 === 0 ? 0.5 : -0.5, 0, 0], 0.003);
    if (i % 4 === 0) k.box(0.005, 0.026, 0.042, PAINT.ochre, [sx - 0.022, 0.526, -0.68], [0.12, 0, 0], 0.002);
  }
  k.of("lit", 1.35);
  for (let i = 0; i < 9; i++) k.box(0.016, 0.004, 0.01, i % 4 === 0 ? SIGNAL.resource : AMBER, [-0.24 + i * 0.06, 0.523, -0.635], [0.12, 0, 0], 0);
  // Pedals.
  k.of("metal");
  k.both((s) => k.box(0.12, 0.2, 0.02, PAINT.steel, [s * 0.14, 0.13, -0.72], [-0.7, 0, 0], 0.01));
};

export const copilot: FixtureModel = (k, _size, c) => {
  seat(k, true);
  k.of("dark").box(0.72, 0.62, 0.32, PAINT.graphite, [0, 0.36, -0.86], undefined, 0.04).box(0.62, 0.36, 0.05, PAINT.slate, [0, 0.78, -0.76], [-0.4, 0, 0]);
  c.screen("tactical", 0.52, 0.28, [0, 0.79, -0.73], [-0.4, 0, 0]);
};
