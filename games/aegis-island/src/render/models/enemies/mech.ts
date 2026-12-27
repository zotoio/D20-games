import * as THREE from "three";
import { PAL } from "../../palette.ts";
import type { Rig, Workshop } from "../workshop.ts";

const D = PAL.graphite;
const S = 0xd6dfe6;
const G = 0x525c65;
const B = PAL.bone;
const A = PAL.aegisDeep;
const C = 0x262b30;
const HAZ = 0xe0a422;

/**
 * AEGIS Heavy War-Mech: multi-material industrial war-machine with clearcoat ceramic-alloy armor
 * plates & hazard markings, dark carbon servo housings, gleaming brushed-chrome hydraulic pistons,
 * exposed actuator joints, curved reflective glass optic domes over glowing cores, spinning 4-barrel
 * rotary cannon (`barrel`), articulated hydraulic siege claw (`foreL`), and reverse-jointed legs.
 */
export function mech(w: Workshop): Rig {
  const root = new THREE.Group();
  w.contactShadow(root, 1.45, 1.35, 0.04);
  const hips = w.joint(root, 0, 1.75, 0);
  const skin: THREE.Mesh[] = [];

  // ---- Pelvis ----
  const pelvisFrame = w.mesh("mech-pelvis-f", w.hard, (k) => {
    k.box(0.98, 0.38, 0.64, D, [0, 0, 0], undefined, 0.06)
      .box(0.46, 0.54, 0.56, G, [0, -0.08, -0.08], undefined, 0.05);
  });
  const pelvisArmor = w.mesh("mech-pelvis-a", w.paint, (k) => {
    k.box(0.34, 0.38, 0.15, B, [0, -0.12, -0.35], [0.12, 0, 0], 0.04)
      .box(0.35, 0.065, 0.16, HAZ, [0, -0.26, -0.37], [0.12, 0, 0], 0.015);
  });
  const pelvisChrome = w.mesh("mech-pelvis-c", w.chrome, (k) => {
    k.cyl(0.28, 0.32, 0.34, S, [0, 0.28, 0], undefined, 20)
      .torus(0.3, 0.025, S, [0, 0.16, 0], [Math.PI / 2, 0, 0], 20);
    for (const s of [-1, 1]) {
      k.cyl(0.215, 0.215, 0.28, S, [s * 0.58, -0.05, 0], [0, 0, Math.PI / 2], 18)
        .cyl(0.052, 0.052, 0.48, S, [s * 0.34, 0.24, 0.24], [0.18, 0, s * -0.2], 12)
        .cyl(0.045, 0.045, 0.44, S, [s * 0.32, 0.22, -0.22], [-0.15, 0, s * -0.16], 12);
    }
  });
  hips.add(pelvisFrame, pelvisArmor, pelvisChrome);
  skin.push(pelvisFrame, pelvisArmor);

  // ---- Torso ----
  const torso = w.joint(hips, 0, 0.42, 0);
  const chestArmor = w.mesh("mech-chest-a", w.paint, (k) => {
    // Sculpted ceramic-white glacis hull & heavy layered shoulder pauldrons with crimson & hazard markings.
    k.profile(
      [
        [-0.75, 0.14], [-0.65, 0.75], [-0.22, 1.05], [0.52, 1.03],
        [0.72, 0.72], [0.64, 0.1], [0.22, -0.06], [-0.42, -0.02],
      ],
      1.34,
      B,
      [0, 0, 0],
      [0, Math.PI / 2, 0],
      0.07,
    );
    for (const s of [-1, 1]) {
      k.box(0.48, 0.68, 0.94, B, [s * 0.9, 0.78, 0], [0, 0, s * 0.14], 0.08)
        .box(0.5, 0.13, 0.96, A, [s * 0.92, 0.99, 0], [0, 0, s * 0.14], 0.025)
        .box(0.49, 0.055, 0.22, HAZ, [s * 0.91, 0.56, -0.34], [0, 0, s * 0.14], 0.015)
        .box(0.16, 0.36, 0.12, A, [s * 0.58, 0.56, -0.66], [0.16, 0, 0], 0.02);
    }
    // Missile pod crimson nose caps.
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 2; c++) {
        k.cyl(0.056, 0.056, 0.13, A, [-0.64 + c * 0.16, 1.18 + r * 0.13, -0.05], [Math.PI / 2, 0, 0], 12);
      }
    }
  });
  const chestFrame = w.mesh("mech-chest-f", w.hard, (k) => {
    k.box(1.06, 0.38, 0.54, D, [0, 0.42, -0.52], [0.18, 0, 0], 0.05)
      .box(0.68, 0.56, 0.54, G, [0, 0.56, 0.74], undefined, 0.05)
      .box(0.86, 0.12, 0.28, G, [0, 1.02, -0.44], [0.25, 0, 0], 0.03)
      .box(0.38, 0.34, 0.48, G, [-0.56, 1.24, 0.18], [-0.1, 0, 0], 0.04);
    for (const s of [-1, 1]) {
      k.cyl(0.118, 0.138, 0.68, D, [s * 0.26, 1.04, 0.64], [-0.32, 0, 0], 16)
        .box(0.18, 0.06, 0.44, D, [s * 0.38, 0.16, -0.68], [0.3, 0, 0]);
    }
  });
  const chestCarbon = w.mesh("mech-chest-k", w.carbon, (k) => {
    k.box(0.62, 0.44, 0.08, C, [0, 0.52, -0.74], undefined, 0.02);
    for (let i = 0; i < 4; i++) {
      k.box(0.54, 0.035, 0.08, C, [0, 0.36 + i * 0.11, 1.02], undefined, 0.01);
    }
  });
  const chestChrome = w.mesh("mech-chest-c", w.chrome, (k) => {
    for (let i = 0; i < 4; i++) {
      k.box(0.66, 0.038, 0.085, S, [0, 0.26 + i * 0.11, -0.77], undefined, 0.01);
    }
    for (const s of [-1, 1]) {
      k.torus(0.122, 0.026, S, [s * 0.26, 1.34, 0.53], [Math.PI / 2 - 0.32, 0, 0], 18)
        // Exposed shoulder hydraulic struts & roll-cage grab handles.
        .cyl(0.038, 0.038, 0.54, S, [s * 0.72, 0.48, -0.46], [0.28, 0, s * -0.25], 12)
        .torus(0.08, 0.016, S, [s * 0.42, 0.96, -0.52], [0.4, 0, 0], 14);
    }
  });
  const chestLens = w.mesh("mech-chest-lens", w.sensorLens, (k) => k.box(0.54, 0.2, 0.055, 0xffffff, [0, 0.44, -0.79], undefined, 0.02), false);
  torso.add(chestArmor, chestFrame, chestCarbon, chestChrome, chestLens);
  skin.push(chestArmor, chestFrame);

  // ---- Armored Sensor Skull with curved glass optic visor ----
  const head = w.joint(torso, 0, 1.08, -0.24);
  const skullFrame = w.mesh("mech-head-f", w.hard, (k) =>
    k.box(0.48, 0.32, 0.54, G, [0, 0.12, 0], undefined, 0.06)
      .box(0.14, 0.16, 0.28, D, [0.28, 0.14, -0.04], undefined, 0.025),
  );
  const skullArmor = w.mesh("mech-head-a", w.paint, (k) =>
    k.box(0.56, 0.095, 0.62, B, [0, 0.295, 0.02], [0.06, 0, 0], 0.03)
      .box(0.18, 0.038, 0.5, A, [0, 0.345, 0.04], [0.06, 0, 0], 0.012),
  );
  const skullChrome = w.mesh("mech-head-c", w.chrome, (k) =>
    k.cyl(0.048, 0.048, 0.09, S, [0.28, 0.14, -0.2], [Math.PI / 2, 0, 0], 14)
      .cyl(0.014, 0.018, 0.72, S, [0.22, 0.58, 0.22], [0.1, 0, 0], 10)
      .cyl(0.01, 0.013, 0.48, S, [-0.2, 0.46, 0.2], [0.08, 0, -0.08], 10),
  );
  const headLens = w.mesh(
    "mech-head-lens",
    w.sensorLens,
    (k) => k.box(0.4, 0.115, 0.065, 0xffffff, [0, 0.13, -0.285], undefined, 0.025).ball(0.042, 0xffffff, [0.28, 0.14, -0.245], [1, 1, 0.5], 14),
    false,
  );
  const eye = w.mesh(
    "mech-eye",
    w.glow.calm,
    (k) =>
      k.box(0.35, 0.065, 0.04, 0xffffff, [0, 0.13, -0.268])
        .box(0.052, 0.31, 0.032, 0xffffff, [0.44, -0.64, -0.49])
        .box(0.052, 0.31, 0.032, 0xffffff, [-0.44, -0.64, -0.49])
        .box(0.46, 0.125, 0.028, 0xffffff, [0, -0.64, -0.545]),
    false,
  );
  head.add(skullFrame, skullArmor, skullChrome, headLens, eye);
  skin.push(skullFrame, skullArmor);

  // ---- Right Arm: heavy rotary plasma cannon housing + spinning gleaming chrome 4-barrel cluster ----
  const armR = w.joint(torso, 1.14, 0.6, 0);
  const cannonFrame = w.mesh("mech-cannon-f", w.hard, (k) => {
    k.box(0.34, 0.38, 1.06, G, [0.08, -0.26, -0.32], undefined, 0.05);
  });
  const cannonArmor = w.mesh("mech-cannon-a", w.paint, (k) => {
    k.box(0.41, 0.21, 0.76, B, [0.08, -0.07, -0.34], undefined, 0.045)
      .box(0.13, 0.23, 0.38, A, [0.285, -0.26, -0.26], undefined, 0.03)
      .box(0.14, 0.05, 0.34, HAZ, [0.29, -0.37, -0.26], undefined, 0.01);
  });
  const cannonChrome = w.mesh("mech-cannon-c", w.chrome, (k) => {
    k.cyl(0.185, 0.185, 0.36, S, [0, 0, 0], [0, 0, Math.PI / 2], 18)
      .cyl(0.035, 0.035, 0.52, S, [0.24, -0.1, -0.34], [Math.PI / 2, 0, 0], 10);
  });
  armR.add(cannonFrame, cannonArmor, cannonChrome);
  skin.push(cannonFrame, cannonArmor);

  const barrel = w.joint(armR, 0.08, -0.26, -0.85);
  const barrelMesh = w.mesh("mech-barrel-f", w.gun, (k) => {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      k.cyl(0.048, 0.052, 1.04, D, [Math.cos(a) * 0.1, Math.sin(a) * 0.1, -0.35], [Math.PI / 2, 0, 0], 14);
    }
  });
  const barrelChrome = w.mesh("mech-barrel-c", w.chrome, (k) => {
    k.torus(0.148, 0.035, S, [0, 0, -0.66], undefined, 20)
      .torus(0.148, 0.028, S, [0, 0, -0.22], undefined, 20)
      .cyl(0.042, 0.042, 0.92, S, [0, 0, -0.33], [Math.PI / 2, 0, 0], 14);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      k.torus(0.051, 0.01, S, [Math.cos(a) * 0.1, Math.sin(a) * 0.1, -0.85], undefined, 14);
    }
  });
  barrel.add(barrelMesh, barrelChrome);
  skin.push(barrelMesh);

  // ---- Left Arm: carbon servo housing + chrome hydraulic pistons + 3-finger siege claw ----
  const armL = w.joint(torso, -1.14, 0.6, 0);
  const upperL = w.mesh("mech-upper-l-k", w.carbon, (k) => k.box(0.28, 0.72, 0.32, C, [-0.06, -0.38, 0], undefined, 0.05));
  const upperLChrome = w.mesh("mech-upper-l-c", w.chrome, (k) =>
    k.cyl(0.185, 0.185, 0.36, S, [0, 0, 0], [0, 0, Math.PI / 2], 18)
      .cyl(0.145, 0.145, 0.32, S, [-0.06, -0.74, 0], [0, 0, Math.PI / 2], 16)
      .cyl(0.036, 0.036, 0.56, S, [-0.21, -0.38, 0.1], [0.1, 0, 0], 10),
  );
  armL.add(upperL, upperLChrome);
  skin.push(upperL);

  const foreL = w.joint(armL, -0.06, -0.74, 0);
  const clawArmor = w.mesh("mech-claw-a", w.paint, (k) =>
    k.box(0.37, 0.68, 0.45, B, [0, -0.24, -0.14], [0.35, 0, 0], 0.06)
      .box(0.39, 0.1, 0.47, A, [0, -0.06, -0.1], [0.35, 0, 0], 0.025)
      .box(0.38, 0.05, 0.46, HAZ, [0, -0.46, -0.22], [0.35, 0, 0], 0.015),
  );
  const clawFingers = w.mesh("mech-claw-f", w.hard, (k) => {
    for (let i = -1; i <= 1; i++) {
      k.box(0.088, 0.48, 0.115, D, [i * 0.125, -0.7, -0.34], [0.52, 0, i * 0.14], 0.022);
    }
  });
  const clawChrome = w.mesh("mech-claw-c", w.chrome, (k) => {
    for (let i = -1; i <= 1; i++) {
      k.box(0.052, 0.18, 0.064, S, [i * 0.15, -0.92, -0.44], [0.85, 0, i * 0.16], 0.012)
        .cyl(0.032, 0.032, 0.12, S, [i * 0.11, -0.56, -0.26], [0, 0, Math.PI / 2], 10);
    }
  });
  foreL.add(clawArmor, clawFingers, clawChrome);
  skin.push(clawArmor, clawFingers);

  // ---- Reverse-jointed heavy legs with clearcoat armor, dark steel skeleton & gleaming hydraulic shock shafts ----
  const joints: Rig["joints"] = { hips, torso, head, armR, barrel, armL, foreL };
  for (const [name, s] of [["L", -1], ["R", 1]] as const) {
    const hip = w.joint(hips, s * 0.62, -0.05, 0);
    const thighArmor = w.mesh("mech-thigh-a", w.paint, (k) =>
      k.box(0.35, 0.86, 0.44, B, [0, -0.42, 0], undefined, 0.07)
        .box(0.39, 0.14, 0.25, A, [0, -0.16, -0.16], undefined, 0.03)
        .box(0.37, 0.055, 0.24, HAZ, [0, -0.68, -0.15], undefined, 0.015),
    );
    const thighFrame = w.mesh("mech-thigh-f", w.carbon, (k) => k.box(0.22, 0.72, 0.53, C, [0, -0.42, 0.04], undefined, 0.04));
    const thighChrome = w.mesh("mech-thigh-c", w.chrome, (k) =>
      k.cyl(0.195, 0.195, 0.42, S, [0, -0.86, 0], [0, 0, Math.PI / 2], 18)
        .cyl(0.044, 0.044, 0.66, S, [0, -0.42, 0.3], [0.06, 0, 0], 12),
    );
    hip.add(thighArmor, thighFrame, thighChrome);

    const knee = w.joint(hip, 0, -0.86, 0);
    const shinArmor = w.mesh("mech-shin-a", w.paint, (k) =>
      k.box(0.39, 0.74, 0.22, B, [0, -0.36, -0.17], [-0.08, 0, 0], 0.06)
        .box(0.34, 0.23, 0.15, A, [0, -0.04, -0.23], [-0.2, 0, 0], 0.04),
    );
    const shinFrame = w.mesh("mech-shin-f", w.hard, (k) =>
      k.box(0.28, 0.82, 0.32, G, [0, -0.42, 0.02], undefined, 0.05)
        .box(0.45, 0.15, 0.82, D, [0, -0.86, -0.08], undefined, 0.04),
    );
    const shinChrome = w.mesh("mech-shin-c", w.chrome, (k) =>
      k.cyl(0.048, 0.048, 0.66, S, [0, -0.4, 0.24], [0.1, 0, 0], 14)
        .cyl(0.072, 0.072, 0.26, G, [0, -0.58, 0.22], [0.1, 0, 0], 14)
        .box(0.14, 0.1, 0.31, S, [-0.17, -0.88, -0.45], [0, 0.12, 0], 0.03)
        .box(0.14, 0.1, 0.33, S, [0, -0.88, -0.48], undefined, 0.03)
        .box(0.14, 0.1, 0.31, S, [0.17, -0.88, -0.45], [0, -0.12, 0], 0.03),
    );
    knee.add(shinArmor, shinFrame, shinChrome);
    joints[`hip${name}`] = hip;
    joints[`knee${name}`] = knee;
    skin.push(thighArmor, thighFrame, shinArmor, shinFrame);
  }
  return { root, joints, skin, eyes: [eye] };
}
