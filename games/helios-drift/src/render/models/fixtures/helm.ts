import { PAINT, SIGNAL } from "../../../content/palette.ts";
import type { Kit } from "../../kit.ts";
import type { FixtureModel } from "./types.ts";

const AMBER = SIGNAL.instrument;

function seat(k: Kit, headrest: boolean): void {
  k.of("dark").cyl(0.095, 0.135, 0.3, PAINT.graphite, [0, 0.15, 0.04], undefined, 16).box(0.45, 0.042, 0.45, PAINT.slate, [0, 0.31, 0.04], undefined, 0.01);
  k.of("chrome").torus(0.115, 0.012, PAINT.steel, [0, 0.28, 0.04], [Math.PI / 2, 0, 0], 16, 6);
  k.of("cloth").box(0.5, 0.12, 0.5, PAINT.clay, [0, 0.42, -0.02], [0.05, 0, 0], 0.05);
  k.box(0.095, 0.145, 0.48, 0x5e3c2e, [0.25, 0.47, -0.02], [0.05, 0, 0], 0.04).box(0.095, 0.145, 0.48, 0x5e3c2e, [-0.25, 0.47, -0.02], [0.05, 0, 0], 0.04);
  k.at([0, 0.45, 0.24], [0.16, 0, 0], () => {
    k.of("dark").box(0.54, 0.78, 0.085, PAINT.graphite, [0, 0.4, 0.05], undefined, 0.05);
    k.of("chrome").rod([-0.24, 0.12, 0.09], [-0.24, 0.74, 0.09], 0.014, PAINT.steel, 8).rod([0.24, 0.12, 0.09], [0.24, 0.74, 0.09], 0.014, PAINT.steel, 8);
    k.of("cloth");
    for (const [y, h] of [[0.16, 0.24], [0.42, 0.22], [0.65, 0.18]] as const) k.box(0.4, h, 0.09, PAINT.clay, [0, y, -0.02], undefined, 0.035);
    k.both((s) => k.box(0.09, 0.62, 0.13, 0x5e3c2e, [s * 0.24, 0.4, -0.03], [0, s * 0.3, 0], 0.04));
    if (headrest) k.box(0.32, 0.21, 0.1, 0x5e3c2e, [0, 0.89, -0.02], undefined, 0.04);
    // Five-point harness straps + machined metallic quick-release buckle.
    k.of("cloth");
    k.both((s) => k.box(0.045, 0.62, 0.012, PAINT.ochre, [s * 0.11, 0.46, -0.075], [0, 0, s * 0.06], 0));
    k.of("chrome").box(0.085, 0.075, 0.028, PAINT.steel, [0, 0.2, -0.086], undefined, 0.008);
    k.of("gloss").cyl(0.022, 0.022, 0.012, SIGNAL.hostile, [0, 0.2, -0.102], [Math.PI / 2, 0, 0], 12);
  });
}

/** Machined MFD bezel with inner chrome rail, perimeter softkey buttons, corner screws & rotary brightness dial. */
function mfdBezel(k: Kit, w: number, h: number, pos: [number, number, number], rot: [number, number, number]): void {
  k.at(pos, rot, () => {
    k.of("dark").box(w + 0.08, h + 0.085, 0.068, PAINT.slate, [0, 0, -0.035], undefined, 0.018);
    // Raised brushed-titanium perimeter frame rails (hollow window so the live screen sits deeply recessed!).
    const rw = w + 0.028;
    const rh = h + 0.028;
    k.of("metal")
      .box(rw, 0.014, 0.022, PAINT.steel, [0, rh / 2, 0.003], undefined, 0.003)
      .box(rw, 0.014, 0.022, PAINT.steel, [0, -rh / 2, 0.003], undefined, 0.003)
      .box(0.014, rh, 0.022, PAINT.steel, [-rw / 2, 0, 0.003], undefined, 0.003)
      .box(0.014, rh, 0.022, PAINT.steel, [rw / 2, 0, 0.003], undefined, 0.003);
    // Tactile softkeys along bottom & side bezel edges + subtle backlit key legends.
    for (let i = 0; i < 6; i++) {
      const bx = -w * 0.38 + (i / 5) * w * 0.76;
      k.of("dark").box(0.026, 0.014, 0.016, PAINT.graphite, [bx, -h / 2 - 0.025, 0.004], undefined, 0.003);
      k.of("lit", 0.95).box(0.014, 0.003, 0.004, i === 0 ? SIGNAL.resource : AMBER, [bx, -h / 2 - 0.025, 0.013], undefined, 0);
    }
    for (const side of [-1, 1]) {
      for (let j = 0; j < 4; j++) {
        const by = -h * 0.3 + (j / 3) * h * 0.6;
        k.of("dark").box(0.014, 0.022, 0.015, PAINT.graphite, [side * (w / 2 + 0.024), by, 0.004], undefined, 0.003);
      }
      // Corner machined brass & steel rotary gain dials.
      k.of("chrome").cyl(0.013, 0.015, 0.022, PAINT.steel, [side * (w / 2 + 0.024), -h / 2 - 0.025, 0.008], [Math.PI / 2, 0, 0], 10);
      k.of("brass").cyl(0.008, 0.008, 0.008, PAINT.brass, [side * (w / 2 + 0.024), -h / 2 - 0.025, 0.021], [Math.PI / 2, 0, 0], 10);
    }
  });
}

/** The pilot's seat, HOTAS flight controls, backlit toggle deck, recessed glass MFDs & overhead switch console. */
export const helm: FixtureModel = (k, _size, c) => {
  seat(k, true);
  k.both((s) => {
    k.of("dark").box(0.16, 0.055, 0.48, PAINT.graphite, [s * 0.37, 0.66, -0.04], undefined, 0.014).box(0.11, 0.35, 0.13, PAINT.slate, [s * 0.37, 0.48, 0.08], undefined, 0.014);
    k.of("chrome").box(0.016, 0.012, 0.42, PAINT.steel, [s * 0.445, 0.686, -0.04], undefined, 0.003);
    k.of("lit", 1.45);
    for (let i = 0; i < 4; i++) k.box(0.018, 0.006, 0.018, i === 1 ? SIGNAL.resource : AMBER, [s * 0.4, 0.69, 0.02 + i * 0.042], undefined, 0);
  });

  // Right armrest: sculpted aerospace HOTAS Flight Stick (pleated boot, chrome gimbal, hat switch, trigger, safety guard).
  k.at([0.37, 0.688, -0.19], [0, 0, 0], () => {
    k.of("dark").cyl(0.055, 0.068, 0.026, PAINT.slate, [0, 0.01, 0], undefined, 16);
    k.of("chrome").torus(0.058, 0.006, PAINT.steel, [0, 0.022, 0], [Math.PI / 2, 0, 0], 16, 6);
    k.of("rubber").cyl(0.036, 0.048, 0.045, PAINT.ink, [0, 0.04, 0], undefined, 14).cyl(0.026, 0.038, 0.035, PAINT.ink, [0, 0.072, -0.006], [-0.14, 0, 0], 14);
    k.of("chrome").rod([0, 0.075, -0.008], [-0.008, 0.145, -0.032], 0.014, PAINT.steel, 12);
    k.of("rubber").box(0.046, 0.115, 0.054, PAINT.graphite, [-0.01, 0.185, -0.044], [-0.24, 0, 0.05], 0.018);
    k.of("dark").box(0.062, 0.038, 0.068, PAINT.slate, [-0.012, 0.238, -0.056], [-0.18, 0, 0.05], 0.012);
    // 4-way castle trim hat + red weapon pickle + metallic two-stage trigger.
    k.of("chrome").cyl(0.013, 0.01, 0.018, PAINT.steel, [-0.022, 0.262, -0.052], [-0.2, 0, 0], 10);
    k.of("gloss").cyl(0.011, 0.011, 0.016, SIGNAL.hostile, [0.008, 0.262, -0.062], [-0.2, 0, 0], 10);
    k.of("chrome").box(0.012, 0.038, 0.022, PAINT.steel, [-0.01, 0.198, -0.078], [0.35, 0, 0], 0.003);
    k.of("lit", 1.8).box(0.014, 0.008, 0.014, SIGNAL.hostile, [-0.012, 0.258, -0.078], undefined, 0);
  });

  // Left armrest: Dual-Lever Aerospace Throttle Quadrant (split chrome arms, backlit detent track, friction wheel).
  k.at([-0.37, 0.688, -0.17], [0, 0, 0], () => {
    k.of("dark").box(0.115, 0.045, 0.24, PAINT.graphite, [0, 0.018, 0], undefined, 0.012);
    k.of("chrome").box(0.012, 0.008, 0.2, PAINT.steel, [-0.048, 0.042, 0], undefined, 0.002).box(0.012, 0.008, 0.2, PAINT.steel, [0.048, 0.042, 0], undefined, 0.002);
    // Backlit thrust detent scale ticks.
    k.of("lit", 1.4);
    for (let i = 0; i < 6; i++) k.box(0.016, 0.004, 0.008, i === 5 ? SIGNAL.hostile : i >= 3 ? AMBER : SIGNAL.resource, [0.034, 0.043, 0.075 - i * 0.03], undefined, 0);
    // Twin parallel chrome throttle levers & ergonomic split hand-grips.
    for (const sx of [-0.024, 0.018]) {
      k.of("chrome").rod([sx, 0.028, 0.01], [sx, 0.125, -0.045], 0.009, PAINT.steel, 10);
      k.of("rubber").box(0.042, 0.036, 0.048, PAINT.ink, [sx, 0.132, -0.052], [0.22, 0, 0], 0.012);
    }
    k.of("gloss").box(0.088, 0.016, 0.022, PAINT.ochre, [-0.003, 0.148, -0.056], [0.22, 0, 0], 0.005);
    k.of("brass").cyl(0.02, 0.02, 0.016, PAINT.brass, [-0.062, 0.034, -0.02], [0, 0, Math.PI / 2], 12);
  });

  const wall = c.room.z[0] - c.at.z;
  const half = Math.min((c.room.x[1] - c.room.x[0]) / 2 - 0.05, 1.7);
  const depth = Math.max(0.2, -wall - 0.92);
  // Sculpted dash housing under forward viewport + layered glare shield with chrome rail & backup compass/attitude gauges.
  const shieldW = Math.min(half * 2, 2.24);
  k.of("dark").box(half * 2, 0.5, depth, PAINT.graphite, [0, 0.32, wall + depth / 2], undefined, 0.04);
  k.of("paint").box(half * 2, 0.12, depth + 0.18, PAINT.slate, [0, 0.64, wall + depth / 2 + 0.06], [0.06, 0, 0], 0.03);
  k.of("rubber").box(shieldW, 0.042, 0.34, PAINT.graphite, [0, 0.908, -0.94], [0.1, 0, 0], 0.016);
  k.of("chrome").box(shieldW - 0.04, 0.014, 0.02, PAINT.steel, [0, 0.894, -0.772], [0.1, 0, 0], 0.004);

  // Twin standby attitude / magnetic compass instruments recessed into the upper brow left & right.
  k.both((s) => {
    k.of("dark").cyl(0.042, 0.046, 0.042, PAINT.graphite, [s * 0.42, 0.89, -0.84], [Math.PI / 2 - 0.18, 0, 0], 16);
    k.of("chrome").torus(0.04, 0.006, PAINT.steel, [s * 0.42, 0.886, -0.818], [-0.18, 0, 0], 16, 6);
    k.of("crystal").cyl(0.035, 0.035, 0.006, 0x101c26, [s * 0.42, 0.887, -0.82], [Math.PI / 2 - 0.18, 0, 0], 14);
    k.of("lit", 1.2).box(0.038, 0.004, 0.004, SIGNAL.resource, [s * 0.42, 0.888, -0.816], [-0.18, 0, 0], 0);
  });

  // Master Caution / Warning illuminated annunciator strip under glare shield center brow.
  k.of("dark").box(0.64, 0.04, 0.04, PAINT.ink, [0, 0.87, -0.79], [-0.15, 0, 0], 0.008);
  k.of("chrome").box(0.65, 0.006, 0.042, PAINT.steel, [0, 0.89, -0.792], [-0.15, 0, 0], 0.002);
  k.of("lit", 1.5);
  for (let i = 0; i < 8; i++) {
    const col = i === 0 || i === 7 ? SIGNAL.resource : i === 3 || i === 4 ? SIGNAL.friendly : i === 1 ? SIGNAL.hostile : AMBER;
    k.box(0.04, 0.012, 0.008, col, [-0.245 + i * 0.07, 0.87, -0.769], [-0.15, 0, 0], 0);
  }

  // Sculpted machined MFD housings with chrome frames, perimeter softkeys & rotary knobs.
  mfdBezel(k, 0.54, 0.33, [0, 0.705, -0.787], [-0.42, 0, 0]);
  mfdBezel(k, 0.46, 0.31, [-0.545, 0.705, -0.68], [-0.42, 0.42, 0]);
  mfdBezel(k, 0.46, 0.31, [0.545, 0.705, -0.68], [-0.42, -0.42, 0]);
  k.both((s) => {
    for (let j = 0; j < 3; j++) {
      k.of("chrome").cyl(0.017, 0.02, 0.026, PAINT.steel, [s * (0.86 + j * 0.055), 0.675, -0.62 + j * 0.045], [0.42, 0, 0], 12);
      k.of("brass").cyl(0.01, 0.01, 0.008, PAINT.brass, [s * (0.86 + j * 0.055), 0.688, -0.614 + j * 0.045], [0.42, 0, 0], 10);
    }
  });

  // Live canvas MFDs (interior.ts automatically mounts a reflective lib.mfdGlass cover pane over each screen!).
  c.screen("nav", 0.54, 0.33, [0, 0.705, -0.787], [-0.42, 0, 0]);
  c.screen("flight", 0.46, 0.31, [-0.545, 0.705, -0.68], [-0.42, 0.42, 0]);
  c.screen("systems", 0.46, 0.31, [0.545, 0.705, -0.68], [-0.42, -0.42, 0]);

  // Lower center avionics switch deck: double row of chrome metal toggles, red safety guards & backlit indicators.
  k.of("dark").box(0.68, 0.038, 0.2, PAINT.graphite, [0, 0.502, -0.67], [0.16, 0, 0], 0.012);
  k.of("chrome").box(0.66, 0.008, 0.014, PAINT.steel, [0, 0.524, -0.576], [0.16, 0, 0], 0.002);
  for (let i = 0; i < 11; i++) {
    const sx = -0.275 + i * 0.055;
    k.of("chrome").cyl(0.006, 0.004, 0.036, PAINT.steel, [sx, 0.534, -0.675], [i % 3 === 0 ? 0.52 : -0.48, 0, 0], 8);
    k.of("brass").cyl(0.009, 0.009, 0.01, PAINT.brass, [sx, 0.52, -0.675], [0.16, 0, 0], 8);
    if (i === 0 || i === 5 || i === 10) {
      k.of("gloss").box(0.022, 0.032, 0.044, i === 5 ? SIGNAL.hostile : PAINT.ochre, [sx, 0.534, -0.682], [0.16, 0, 0], 0.004);
    }
    k.of("lit", 1.5).box(0.018, 0.005, 0.012, i % 5 === 0 ? SIGNAL.resource : i === 5 ? SIGNAL.hostile : AMBER, [sx, 0.522, -0.618], [0.16, 0, 0], 0);
  }

  // Overhead cockpit switch & breaker console arch tucked cleanly above the forward windshield header.
  const ohY = c.room.h - 0.15;
  const ohZ = Math.max(wall + 0.14, -0.86);
  const ohW = Math.min(half * 1.45, 1.48);
  k.at([0, ohY, ohZ], [0.58, 0, 0], () => {
    k.of("dark").box(ohW, 0.065, 0.28, PAINT.graphite, [0, 0, 0], undefined, 0.016);
    k.of("chrome").box(ohW - 0.06, 0.01, 0.016, PAINT.steel, [0, -0.032, 0.132], undefined, 0.003);
    for (let i = 0; i < 9; i++) {
      const bx = -ohW * 0.36 + (i / 8) * ohW * 0.72;
      k.of("chrome").cyl(0.005, 0.004, 0.028, PAINT.steel, [bx, -0.042, 0.02], [i % 2 ? 0.35 : -0.35, 0, 0], 6);
      k.of("lit", 1.35).box(0.022, 0.005, 0.014, i % 3 === 0 ? SIGNAL.resource : AMBER, [bx, -0.035, 0.075], undefined, 0);
    }
    k.both((s) => k.of("chrome").rod([s * (ohW * 0.46), -0.035, -0.06], [s * (ohW * 0.46), -0.035, 0.1], 0.011, PAINT.steel, 8));
  });

  // Machined aerospace rudder & toe-brake pedals with grip ribs & chrome pushrods.
  k.both((s) => {
    k.of("chrome").box(0.125, 0.21, 0.022, PAINT.steel, [s * 0.145, 0.135, -0.72], [-0.7, 0, 0], 0.008);
    k.of("rubber").box(0.105, 0.035, 0.012, PAINT.ink, [s * 0.145, 0.17, -0.695], [-0.7, 0, 0], 0.003).box(0.105, 0.035, 0.012, PAINT.ink, [s * 0.145, 0.11, -0.74], [-0.7, 0, 0], 0.003);
    k.of("chrome").rod([s * 0.145, 0.13, -0.74], [s * 0.145, 0.18, -0.94], 0.012, PAINT.steel, 8);
  });
};

export const copilot: FixtureModel = (k, _size, c) => {
  seat(k, true);
  k.of("dark").box(0.76, 0.62, 0.34, PAINT.graphite, [0, 0.36, -0.86], undefined, 0.04);
  mfdBezel(k, 0.52, 0.28, [0, 0.79, -0.73], [-0.4, 0, 0]);
  c.screen("tactical", 0.52, 0.28, [0, 0.79, -0.73], [-0.4, 0, 0]);
};
