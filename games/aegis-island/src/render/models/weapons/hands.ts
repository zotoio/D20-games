import * as THREE from "three";
import type { Workshop } from "../workshop.ts";

const gloveDark = 0x1b1e21;
const leatherPalm = 0x22201e;
const carbonCol = 0x2e3439;
const sleeveCol = 0x454d43;
const cuffCol = 0x3b4438;
const armorCol = 0x3c5252;
const buckleCol = 0xc6cfd6;

function buildHandGroup(w: Workshop, side: 1 | -1): THREE.Group {
  const tag = side < 0 ? "l" : "r";
  const g = new THREE.Group();

  // Ballistic Cordura sleeve & wrist fabric.
  g.add(
    w.mesh(
      `glove-${tag}-fabric`,
      w.cloth,
      (k) => {
        k.cyl(0.039, 0.036, 0.058, cuffCol, [side * 0.012, -0.022, 0.072], [Math.PI / 2 - 0.45, side * 0.2, 0], 18)
          .cyl(0.039, 0.058, 0.32, sleeveCol, [side * 0.052, -0.098, 0.238], [Math.PI / 2 - 0.45, 0, side * 0.24], 18)
          // Folded cuff collar seams & bicep crease rings.
          .torus(0.04, 0.0045, 0x313830, [side * 0.024, -0.042, 0.118], [0.45, 0, 0], 16)
          .torus(0.046, 0.004, 0x373e35, [side * 0.044, -0.078, 0.195], [0.45, 0, 0], 16);
      },
      false,
    ),
  );

  // Pebbled tactical leather palm, thumb & articulated fingers.
  g.add(
    w.mesh(
      `glove-${tag}-leather`,
      w.leather,
      (k) => {
        k.box(0.064, 0.036, 0.092, gloveDark, [0, 0, 0], undefined, 0.015)
          .box(0.056, 0.014, 0.072, leatherPalm, [0, 0.016, -0.004], undefined, 0.008);
        for (let i = 0; i < 4; i++) {
          const z = -0.034 + i * 0.022;
          k.capsule(0.0094, 0.024, gloveDark, [side * -0.031, 0.018, z], [0, 0, side * 0.46])
            .capsule(0.0082, 0.018, leatherPalm, [side * -0.04, 0.034, z], [0, 0, side * 0.92]);
        }
        k.capsule(0.011, 0.024, gloveDark, [side * 0.032, 0.014, -0.018], [0.62, 0, side * -0.28])
          .capsule(0.0092, 0.018, leatherPalm, [side * 0.038, 0.03, -0.034], [0.85, 0, side * -0.5]);
      },
      false,
    ),
  );

  // Molded 2x2 twill carbon-fiber knuckle shell & phalangeal guards.
  g.add(
    w.mesh(
      `glove-${tag}-carbon`,
      w.carbon,
      (k) => {
        k.box(0.066, 0.013, 0.036, carbonCol, [0, -0.016, -0.016], undefined, 0.006);
        for (let i = 0; i < 4; i++) {
          const z = -0.034 + i * 0.022;
          k.box(0.015, 0.013, 0.017, carbonCol, [side * -0.022, -0.013, z], undefined, 0.005)
            .box(0.012, 0.01, 0.014, carbonCol, [side * -0.033, 0.008, z], undefined, 0.004);
        }
        k.box(0.046, 0.009, 0.056, carbonCol, [side * 0.036, -0.031, 0.165], [-0.45, side * 0.24, 0], 0.003);
      },
      false,
    ),
  );

  // Satin-anodized forearm tactical bracer plate & gauntlet strap.
  g.add(
    w.mesh(
      `glove-${tag}-armor`,
      w.armor,
      (k) => {
        k.box(0.066, 0.032, 0.138, armorCol, [side * 0.04, -0.048, 0.19], [-0.45, side * 0.24, 0], 0.01)
          .torus(0.039, 0.005, armorCol, [side * 0.01, -0.016, 0.058], [0.45, 0, 0], 18);
      },
      false,
    ),
  );

  // Brushed chrome wrist strap latch, D-rings & bracer hex screws.
  g.add(
    w.mesh(
      `glove-${tag}-chrome`,
      w.chrome,
      (k) => {
        k.box(0.016, 0.008, 0.014, buckleCol, [side * -0.006, -0.004, 0.054], [0.45, 0, 0], 0.002)
          .cyl(0.003, 0.003, 0.006, buckleCol, [side * 0.014, -0.034, 0.14], [0, 0, Math.PI / 2], 8)
          .cyl(0.003, 0.003, 0.006, buckleCol, [side * 0.054, -0.056, 0.23], [0, 0, Math.PI / 2], 8);
      },
      false,
    ),
  );

  // Subtle wrist tactical telemetry status bar on left bracer.
  if (side < 0) {
    g.add(
      w.mesh(
        "glove-l-led",
        w.glow.human,
        (k) => k.box(0.022, 0.003, 0.006, 0xffffff, [side * 0.026, -0.022, 0.135], [-0.45, side * 0.24, 0]),
        false,
      ),
    );
  }
  return g;
}

/** The supporting hand. It rides on its own joint for reloads. */
export const leftHand = (w: Workshop): THREE.Group => buildHandGroup(w, -1);

/** The hand on the grip, finger along the trigger. */
export const rightHand = (w: Workshop): THREE.Group => {
  const g = new THREE.Group();
  g.add(
    w.mesh(
      "glove-r-fabric",
      w.cloth,
      (k) => {
        k.cyl(0.036, 0.038, 0.056, cuffCol, [0.034, -0.03, 0.066], [Math.PI / 2 - 0.35, 0, 0], 18)
          .cyl(0.039, 0.06, 0.32, sleeveCol, [0.07, -0.09, 0.238], [Math.PI / 2 - 0.4, 0, 0.22], 18)
          .torus(0.038, 0.0045, 0x313830, [0.044, -0.048, 0.115], [0.35, 0, 0], 16);
      },
      false,
    ),
  );
  g.add(
    w.mesh(
      "glove-r-leather",
      w.leather,
      (k) => {
        for (let i = 0; i < 4; i++) {
          k.capsule(0.0096, 0.043, gloveDark, [-0.006, 0.034 - i * 0.021, -0.03], [0, 0, Math.PI / 2]);
        }
        k.box(0.035, 0.088, 0.054, gloveDark, [0.026, 0.0, 0.012], undefined, 0.014)
          .capsule(0.011, 0.034, leatherPalm, [-0.024, 0.045, 0.0], [1.2, 0, 0.2]);
      },
      false,
    ),
  );
  g.add(
    w.mesh(
      "glove-r-carbon",
      w.carbon,
      (k) => {
        for (let i = 0; i < 4; i++) {
          k.box(0.013, 0.015, 0.017, carbonCol, [0.02, 0.034 - i * 0.021, -0.016], undefined, 0.004);
        }
      },
      false,
    ),
  );
  g.add(
    w.mesh(
      "glove-r-armor",
      w.armor,
      (k) => {
        k.torus(0.037, 0.005, armorCol, [0.032, -0.022, 0.052], [0.35, 0, 0], 18)
          .box(0.064, 0.03, 0.128, armorCol, [0.06, -0.05, 0.2], [-0.4, 0.22, 0], 0.01);
      },
      false,
    ),
  );
  g.add(
    w.mesh(
      "glove-r-chrome",
      w.chrome,
      (k) => k.box(0.015, 0.008, 0.013, buckleCol, [0.02, -0.01, 0.048], [0.35, 0, 0], 0.002),
      false,
    ),
  );
  return g;
};
