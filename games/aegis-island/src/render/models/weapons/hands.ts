import * as THREE from "three";
import type { Kit } from "../../kit.ts";
import type { Workshop } from "../workshop.ts";

const gloveDark = 0x1b1e21;
const leatherPalm = 0x2a2622;
const carbonCol = 0x2e3439;
const sleeveCol = 0x454d43;
const cuffCol = 0x3b4438;
const armorCol = 0x3c5252;
const buckleCol = 0xc6cfd6;

type V3 = readonly [number, number, number];

const UP = new THREE.Vector3(0, 1, 0);

/** Places a capsule between two points. Kit capsules stand on +Y. */
function bone(k: Kit, r: number, a: V3, b: V3, color: number): void {
  const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const span = dir.length();
  const mid: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  const quat = new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize());
  const eul = new THREE.Euler().setFromQuaternion(quat);
  k.capsule(r, Math.max(0.006, span - r * 0.35), color, mid, [eul.x, eul.y, eul.z], 12);
}

/** A finger modelled as one curve, so the wrap reads as a curl instead of a straight rod. */
function curl(k: Kit, r: number, points: readonly V3[], color: number): void {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  k.add(new THREE.TubeGeometry(curve, 18, r, 8, false), color);
}

function marker(parent: THREE.Object3D, name: string, pos: V3): void {
  const tip = new THREE.Object3D();
  tip.name = name;
  tip.position.set(pos[0], pos[1], pos[2]);
  parent.add(tip);
}

function gloveMats(w: Workshop) {
  const leather = w.track(w.leather.clone());
  const carbon = w.track(w.carbon.clone());
  const cloth = w.track(w.cloth.clone());
  leather.name = "GloveLeather";
  carbon.name = "GloveCarbon";
  cloth.name = "GloveFabric";
  return { leather, carbon, cloth };
}

/**
 * Static right-hand firing grip, authored in grip-socket space.
 * On the rifle the pistol grip spans about x -0.003..0.043 and z -0.075..0.018.
 * The palm sits on the right face, the fingers wrap the front and stop on the
 * far side, the index lies along the frame, and the thumb folds over the top.
 */
export const rightHand = (w: Workshop): THREE.Group => {
  const g = new THREE.Group();
  g.name = "Hand_R";
  const mats = gloveMats(w);

  const fingers: { name: string; y: number; r: number }[] = [
    { name: "Middle", y: 0.022, r: 0.0068 },
    { name: "Ring", y: 0.004, r: 0.0064 },
    { name: "Little", y: -0.014, r: 0.0056 },
  ];
  const tips: Record<string, V3> = {
    Index: [0.01, 0.062, -0.05],
    Middle: [0.002, 0.018, -0.034],
    Ring: [0.002, 0.0, -0.032],
    Little: [0.004, -0.016, -0.028],
    Thumb: [0.006, 0.066, -0.03],
  };

  g.add(
    w.mesh(
      "grip-r-leather-v24",
      mats.leather,
      (k) => {
        // Palm stays on the right face. The right face projects near the screen edge,
        // so the wrap has to read across the front of the grip.
        k.box(0.028, 0.082, 0.064, gloveDark, [0.04, 0.006, -0.014], [0.02, 0.02, 0.04], 0.01)
          .box(0.014, 0.062, 0.048, leatherPalm, [0.028, 0.004, -0.016], undefined, 0.005)
          .ball(0.016, gloveDark, [0.036, 0.032, -0.002], [1.2, 0.82, 1], 12);
        // Index stays nearly straight and lies along the frame above the trigger guard.
        curl(k, 0.0056, [[0.034, 0.05, -0.002], [0.024, 0.058, -0.02], [0.016, 0.062, -0.036], tips.Index], gloveDark);
        k.ball(0.0054, leatherPalm, tips.Index, undefined, 10);
        for (const finger of fingers) {
          const y = finger.y;
          k.ball(finger.r * 1.15, gloveDark, [0.038, y + 0.002, -0.002], undefined, 10);
          curl(
            k,
            finger.r,
            [
              [0.038, y, -0.004],
              [0.026, y - 0.001, -0.05],
              [0.012, y - 0.002, -0.072],
              [0.004, y - 0.003, -0.052],
              tips[finger.name],
            ],
            gloveDark,
          );
          k.ball(finger.r * 0.84, leatherPalm, tips[finger.name], undefined, 10);
        }
        // Thumb folds over the top of the grip and stops on the far side.
        curl(k, 0.0072, [[0.034, 0.034, 0.002], [0.022, 0.058, -0.008], [0.012, 0.066, -0.02], tips.Thumb], gloveDark);
        k.ball(0.0066, leatherPalm, tips.Thumb, undefined, 10);
      },
      false,
    ),
  );
  g.add(
    w.mesh(
      "grip-r-carbon-v8",
      mats.carbon,
      (k) => {
        k.box(0.012, 0.008, 0.022, carbonCol, [0.05, 0.04, -0.012], [0.04, 0.02, 0], 0.003);
        for (const finger of fingers) {
          k.box(0.009, 0.005, 0.01, carbonCol, [0.028, finger.y + 0.005, -0.07], undefined, 0.002);
        }
      },
      false,
    ),
  );
  g.add(
    w.mesh(
      "grip-r-fabric-v3",
      mats.cloth,
      (k) => {
        k.cyl(0.026, 0.028, 0.04, cuffCol, [0.044, -0.016, 0.03], [Math.PI / 2 - 0.28, 0.1, 0], 16)
          .cyl(0.028, 0.04, 0.15, sleeveCol, [0.05, -0.046, 0.112], [Math.PI / 2 - 0.34, 0.08, 0.12], 16)
          .torus(0.027, 0.0032, 0x313830, [0.046, -0.026, 0.06], [0.32, 0, 0], 14);
      },
      false,
    ),
  );
  g.add(
    w.mesh(
      "grip-r-armor-v3",
      w.armor,
      (k) => {
        k.torus(0.026, 0.0036, armorCol, [0.05, -0.006, 0.03], [0.3, 0, 0], 16)
          .box(0.036, 0.018, 0.07, armorCol, [0.056, -0.024, 0.1], [-0.32, 0.16, 0], 0.008);
      },
      false,
    ),
  );
  g.add(
    w.mesh(
      "grip-r-chrome-v3",
      w.chrome,
      (k) => k.box(0.012, 0.006, 0.011, buckleCol, [0.05, -0.004, 0.03], [0.3, 0, 0], 0.002),
      false,
    ),
  );

  marker(g, "Palm_R", [0.028, 0.008, -0.016]);
  marker(g, "Index_Tip_R", tips.Index);
  marker(g, "Middle_Tip_R", tips.Middle);
  marker(g, "Ring_Tip_R", tips.Ring);
  marker(g, "Little_Tip_R", tips.Little);
  marker(g, "Thumb_Tip_R", tips.Thumb);
  return g;
};

/**
 * Static left-hand support wrap, authored in weapon space.
 * Palm faces +X into the handguard and the fingers curl over the top.
 */
export const leftHand = (w: Workshop): THREE.Group => {
  const g = new THREE.Group();
  g.name = "Hand_L";
  const mats = gloveMats(w);
  const fingers: { name: string; z: number; r: number }[] = [
    { name: "Index", z: -0.028, r: 0.0086 },
    { name: "Middle", z: -0.008, r: 0.009 },
    { name: "Ring", z: 0.012, r: 0.0086 },
    { name: "Little", z: 0.03, r: 0.0076 },
  ];
  const tips: Record<string, V3> = {
    Index: [0.03, 0.028, -0.028],
    Middle: [0.032, 0.03, -0.008],
    Ring: [0.03, 0.028, 0.012],
    Little: [0.026, 0.024, 0.03],
    Thumb: [0.006, 0.01, -0.046],
  };

  g.add(
    w.mesh(
      "grip-l-leather-v2",
      mats.leather,
      (k) => {
        k.box(0.038, 0.07, 0.078, gloveDark, [-0.024, -0.01, 0.002], [0.04, -0.1, -0.06], 0.012)
          .box(0.016, 0.054, 0.06, leatherPalm, [-0.006, -0.006, 0.0], undefined, 0.008);
        for (const finger of fingers) {
          bone(k, finger.r, [-0.016, 0.012, finger.z], [0.004, 0.034, finger.z], gloveDark);
          bone(k, finger.r * 0.9, [0.004, 0.034, finger.z], tips[finger.name], leatherPalm);
        }
        bone(k, 0.0105, [-0.012, 0.0, -0.03], [-0.002, 0.008, -0.046], gloveDark);
        bone(k, 0.009, [-0.002, 0.008, -0.046], tips.Thumb, leatherPalm);
      },
      false,
    ),
  );
  g.add(
    w.mesh(
      "grip-l-carbon-v2",
      mats.carbon,
      (k) => {
        k.box(0.026, 0.012, 0.05, carbonCol, [-0.03, 0.022, 0.0], [0, 0, -0.2], 0.004);
      },
      false,
    ),
  );
  g.add(
    w.mesh(
      "grip-l-fabric-v2",
      mats.cloth,
      (k) => {
        k.cyl(0.034, 0.036, 0.05, cuffCol, [-0.03, -0.03, 0.07], [Math.PI / 2 - 0.3, -0.12, 0], 16)
          .cyl(0.036, 0.052, 0.22, sleeveCol, [-0.05, -0.074, 0.19], [Math.PI / 2 - 0.36, -0.1, -0.12], 16)
          .torus(0.035, 0.004, 0x313830, [-0.036, -0.044, 0.11], [0.34, 0, 0], 14);
      },
      false,
    ),
  );
  g.add(
    w.mesh(
      "grip-l-armor-v2",
      w.armor,
      (k) => {
        k.torus(0.034, 0.0045, armorCol, [-0.03, -0.022, 0.054], [0.32, 0, 0], 16)
          .box(0.052, 0.026, 0.1, armorCol, [-0.048, -0.05, 0.155], [-0.34, -0.16, 0], 0.008);
      },
      false,
    ),
  );
  g.add(
    w.mesh(
      "grip-l-chrome-v2",
      w.chrome,
      (k) => k.box(0.014, 0.007, 0.012, buckleCol, [-0.02, -0.012, 0.048], [0.3, 0, 0], 0.002),
      false,
    ),
  );
  g.add(
    w.mesh(
      "grip-l-led-v2",
      w.glow.human,
      (k) => k.box(0.02, 0.003, 0.006, 0xffffff, [-0.03, -0.024, 0.12], [-0.34, -0.1, 0]),
      false,
    ),
  );

  marker(g, "Palm_L", [-0.018, -0.008, 0.0]);
  marker(g, "Index_Tip_L", tips.Index);
  marker(g, "Middle_Tip_L", tips.Middle);
  marker(g, "Ring_Tip_L", tips.Ring);
  marker(g, "Little_Tip_L", tips.Little);
  marker(g, "Thumb_Tip_L", tips.Thumb);
  return g;
};
