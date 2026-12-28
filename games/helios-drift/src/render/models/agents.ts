import * as THREE from "three";
import { PAINT, SIGNAL } from "../../content/palette.ts";
import { Kit } from "../kit.ts";
import type { Library } from "../materials.ts";
import { LIMB, rigPilot, type PilotRig, type SuitTheme } from "./pilot.ts";

export type AgentRole = "marshaller" | "trader" | "engineer" | "evatech";

const THEMES: Readonly<Record<AgentRole, SuitTheme>> = {
  marshaller: { suit: 0x3b444d, trim: PAINT.ochre, accent: PAINT.warn, visor: "dark" },
  trader: { suit: 0x304a54, trim: PAINT.brass, accent: PAINT.bone, visor: "gold" },
  engineer: { suit: 0x5c534a, trim: PAINT.clay, accent: PAINT.steel, visor: "dark" },
  evatech: { suit: PAINT.bone, trim: PAINT.ochre, accent: PAINT.steel, visor: "gold" },
};

interface AgentEntry {
  rig: PilotRig;
  role: AgentRole;
  phase: number;
  baseY: number;
  extras: THREE.BufferGeometry[];
}

export interface StationAgents {
  group: THREE.Group;
  update(t: number): void;
  dispose(): void;
}

/** Illuminated marshalling baton held in a deck guide's hand. */
function wandGeo(): THREE.BufferGeometry {
  const k = new Kit();
  k.of("dark").cyl(0.018, 0.02, 0.14, PAINT.graphite, [0, -0.04, 0], undefined, 12);
  k.of("chrome").torus(0.022, 0.005, PAINT.steel, [0, 0.03, 0], [Math.PI / 2, 0, 0], 12, 6);
  k.of("lit", 5.5).cyl(0.017, 0.02, 0.28, SIGNAL.instrument, [0, 0.18, 0], undefined, 12);
  return k.build();
}

/** Illuminated manifest datapad held by station traders & quartermasters. */
function datapadGeo(): { body: THREE.BufferGeometry; glass: THREE.BufferGeometry } {
  const k = new Kit();
  k.of("dark").box(0.26, 0.024, 0.34, PAINT.slate, [0, 0, -0.1], [0.45, 0, 0], 0.008);
  k.of("metal").box(0.28, 0.012, 0.04, PAINT.steel, [0, -0.06, 0.04], [0.45, 0, 0], 0.004);
  k.of("lit", 2.4)
    .box(0.18, 0.006, 0.024, SIGNAL.instrument, [0, 0.014, -0.16], [0.45, 0, 0], 0)
    .box(0.16, 0.006, 0.014, 0x62dcff, [0, 0.014, -0.11], [0.45, 0, 0], 0)
    .box(0.14, 0.006, 0.014, SIGNAL.friendly, [0, 0.014, -0.07], [0.45, 0, 0], 0);
  const g = new Kit();
  g.of("crystal").box(0.22, 0.008, 0.27, 0x162e40, [0, 0.018, -0.105], [0.45, 0, 0], 0.002);
  return { body: k.build(), glass: g.build() };
}

/** Heavy diagnostic scanner / calibration tool held by deck engineers. */
function scannerToolGeo(): THREE.BufferGeometry {
  const k = new Kit();
  k.of("dark").box(0.08, 0.09, 0.26, PAINT.graphite, [0, 0, -0.1], undefined, 0.015);
  k.of("paint").box(0.086, 0.05, 0.14, PAINT.ochre, [0, 0.03, -0.08], undefined, 0.01);
  k.of("chrome").cyl(0.016, 0.02, 0.16, PAINT.steel, [0, 0.01, -0.26], [Math.PI / 2, 0, 0], 12);
  k.of("brass").torus(0.024, 0.005, PAINT.brass, [0, 0.01, -0.28], undefined, 14, 6);
  k.of("lit", 3.5).cyl(0.012, 0.012, 0.01, 0x58e0ff, [0, 0.01, -0.345], [Math.PI / 2, 0, 0], 10);
  return k.build();
}

/** Deck cargo terminal kiosk, armored cargo pallets and utility tractor parked near station crew. */
function deckProps(lib: Library): { group: THREE.Group; dispose(): void } {
  const solid = new Kit();
  const glass = new Kit();

  // Cargo manifest kiosk & telemetry pedestal on the forward pad apron at [5.2, 0, 118.2].
  solid.at([5.2, 0, 118.2], [0, -0.52, 0], () => {
    solid.of("dark").box(1.3, 0.18, 0.9, PAINT.graphite, [0, 0.09, 0], undefined, 0.04);
    solid.of("paint").box(0.96, 1.35, 0.56, 0x455058, [0, 0.85, 0], undefined, 0.06);
    solid.of("dark").box(0.92, 0.62, 0.12, PAINT.ink, [0, 1.32, 0.28], [-0.28, 0, 0], 0.02);
    solid.of("chrome").box(1.02, 0.06, 0.64, PAINT.steel, [0, 1.56, 0.02], undefined, 0.015);
    solid.of("lit", 2.8)
      .box(0.68, 0.08, 0.01, SIGNAL.instrument, [0, 1.44, 0.31], [-0.28, 0, 0], 0)
      .box(0.56, 0.05, 0.01, 0x5ce0ff, [-0.05, 1.32, 0.34], [-0.28, 0, 0], 0)
      .box(0.42, 0.05, 0.01, SIGNAL.friendly, [-0.1, 1.21, 0.37], [-0.28, 0, 0], 0);
    glass.at([5.2, 0, 118.2], [0, -0.52, 0], () => {
      glass.of("crystal").box(0.84, 0.54, 0.016, 0x183244, [0, 1.32, 0.35], [-0.28, 0, 0], 0.003);
    });
    // Stacked industrial freight crates beside kiosk.
    solid.of("gloss").box(1.15, 0.78, 0.88, PAINT.ochre, [1.35, 0.39, -0.15], [0, 0.18, 0], 0.05);
    solid.of("dark").box(1.18, 0.09, 0.92, PAINT.slate, [1.35, 0.74, -0.15], [0, 0.18, 0], 0.02);
    solid.of("paint").box(0.82, 0.58, 0.72, PAINT.bone, [1.3, 1.07, -0.18], [0, -0.14, 0], 0.04);
    solid.of("brass").cyl(0.22, 0.22, 0.95, PAINT.brass, [-1.15, 0.475, -0.1], undefined, 16);
    solid.of("chrome").torus(0.23, 0.022, PAINT.steel, [-1.15, 0.22, -0.1], [Math.PI / 2, 0, 0], 16, 6);
    solid.of("chrome").torus(0.23, 0.022, PAINT.steel, [-1.15, 0.72, -0.1], [Math.PI / 2, 0, 0], 16, 6);
  });

  // Compact deck utility cargo tug parked beside engineer at [-15.2, 0, 121.2].
  solid.at([-15.2, 0, 121.2], [0, 2.1, 0], () => {
    solid.of("dark").box(1.65, 0.34, 3.1, PAINT.graphite, [0, 0.48, 0], undefined, 0.05);
    solid.of("gloss").box(1.55, 0.68, 1.25, PAINT.ochre, [0, 0.96, -0.82], undefined, 0.08);
    solid.of("dark").box(1.38, 0.44, 0.08, PAINT.ink, [0, 1.06, -1.43], [0.18, 0, 0], 0.02);
    glass.at([-15.2, 0, 121.2], [0, 2.1, 0], () => {
      glass.of("crystal").box(1.36, 0.42, 0.03, 0x122638, [0, 1.06, -1.46], [0.18, 0, 0], 0.006);
    });
    // Cargo flatbed with pressurized cylinders & amber hazard beacon.
    solid.of("paint").box(1.48, 0.56, 1.48, 0x5c666e, [0, 0.92, 0.74], undefined, 0.05);
    solid.of("chrome").cyl(0.24, 0.24, 1.2, PAINT.steel, [0, 1.38, 0.74], [0, 0, Math.PI / 2], 16);
    solid.of("lit", 7).cyl(0.08, 0.09, 0.14, SIGNAL.instrument, [0, 1.38, -0.85], undefined, 12);
    solid.both((s) => {
      for (const z of [-1.0, 0.95]) {
        solid.of("rubber").cyl(0.32, 0.32, 0.26, PAINT.ink, [s * 0.88, 0.32, z], [0, 0, Math.PI / 2], 18);
        solid.of("chrome").cyl(0.16, 0.16, 0.28, PAINT.steel, [s * 0.88, 0.32, z], [0, 0, Math.PI / 2], 12);
      }
      solid.of("lit", 9).cyl(0.07, 0.07, 0.02, 0xfff0d2, [s * 0.52, 0.76, -1.46], [Math.PI / 2, 0, 0], 10);
    });
  });

  const gSolid = solid.build();
  const gGlass = glass.build();
  const group = new THREE.Group();
  const mSolid = new THREE.Mesh(gSolid, lib.prop);
  mSolid.castShadow = mSolid.receiveShadow = true;
  const mGlass = new THREE.Mesh(gGlass, lib.canopy);
  group.add(mSolid, mGlass);
  return {
    group,
    dispose() {
      gSolid.dispose();
      gGlass.dispose();
    },
  };
}

/** Populates a station landing pad (or orbital dock clamp) with animated crew, marshallers, traders & deck gear. */
export function buildStationAgents(surface: boolean, lib: Library): StationAgents {
  const group = new THREE.Group();
  const entries: AgentEntry[] = [];
  const disposables: { dispose(): void }[] = [];

  const spawn = (role: AgentRole, pos: [number, number, number], yaw: number, phase: number) => {
    const rig = rigPilot(lib, THEMES[role]);
    rig.group.position.set(...pos);
    rig.group.rotation.y = yaw;
    const extras: THREE.BufferGeometry[] = [];
    if (role === "marshaller") {
      const wg = wandGeo();
      extras.push(wg);
      for (const sock of [rig.handL, rig.handR]) {
        const w = new THREE.Mesh(wg, lib.prop);
        w.position.set(0, -0.02, -0.02);
        w.rotation.x = -Math.PI / 2.2;
        sock.add(w);
      }
    } else if (role === "trader") {
      const dp = datapadGeo();
      extras.push(dp.body, dp.glass);
      const padMesh = new THREE.Mesh(dp.body, lib.prop);
      const glMesh = new THREE.Mesh(dp.glass, lib.mfdGlass);
      padMesh.position.set(0.06, 0.02, -0.09);
      glMesh.position.copy(padMesh.position);
      rig.handL.add(padMesh, glMesh);
    } else if (role === "engineer" || role === "evatech") {
      const sg = scannerToolGeo();
      extras.push(sg);
      const toolMesh = new THREE.Mesh(sg, lib.prop);
      toolMesh.position.set(0, 0, -0.03);
      rig.handR.add(toolMesh);
    }
    group.add(rig.group);
    entries.push({ rig, role, phase, baseY: pos[1], extras });
  };

  if (surface) {
    // Pad deck is at y = 0, centered on [0, 0, 130], radius 26.4m. Place crew cleanly around the apron perimeter.
    spawn("marshaller", [8.4, 0, 142.8], 0.56, 0.2);
    spawn("trader", [3.6, 0, 119.4], -2.65, 1.7);
    spawn("engineer", [-13.4, 0, 122.4], -2.25, 3.1);
    spawn("marshaller", [9.2, 0, 124.2], 2.25, 4.4);
    const props = deckProps(lib);
    group.add(props.group);
    disposables.push(props);
  } else {
    // Orbital docking arm clamp technicians floating in EVA near z = 180.
    spawn("evatech", [-10.8, -3.6, 179.5], -1.25, 0.5);
    spawn("evatech", [10.8, -3.2, 181.5], 1.35, 2.8);
  }

  let prevT = -1;
  return {
    group,
    update(t: number) {
      const dt = prevT < 0 ? 0.016 : Math.min(0.1, Math.max(0, t - prevT));
      prevT = t;
      for (const e of entries) {
        const { rig, role, phase, baseY } = e;
        const p = t + phase;
        if (rig.skinned) {
          const clip = role === "evatech" ? "Float" : "Work";
          rig.skinned.play(clip, 0.25, role === "marshaller" ? 1.15 : 0.92);
          rig.skinned.update(dt);
          const headBone = rig.skinned.bones.get("Head");
          const armL = rig.skinned.bones.get("UpperArm.L");
          const armR = rig.skinned.bones.get("UpperArm.R");
          if (role === "marshaller") {
            const wave = Math.sin(p * 3.1);
            if (armL) { armL.rotation.x -= 1.35 + wave * 0.42; armL.rotation.z -= 0.45 + wave * 0.2; }
            if (armR) { armR.rotation.x -= 1.35 + wave * 0.42; armR.rotation.z += 0.45 + wave * 0.2; }
            if (headBone) headBone.rotation.y += Math.sin(p * 0.9) * 0.18;
          } else if (role === "trader") {
            if (headBone) { headBone.rotation.x += 0.12 * Math.sin(p * 0.85); headBone.rotation.y += Math.sin(p * 0.65) * 0.24; }
          } else if (role === "engineer") {
            if (armR) armR.rotation.x -= 0.45 + Math.sin(p * 1.6) * 0.15;
            if (headBone) headBone.rotation.y += Math.sin(p * 0.9) * 0.22;
          } else {
            rig.group.position.y = baseY + Math.sin(p * 0.85) * 0.35;
            if (headBone) headBone.rotation.y += Math.sin(p * 0.75) * 0.22;
          }
          continue;
        }
        if (role === "marshaller") {
          // Crisp rhythmic aircraft-carrier marshalling wave with both glowing wands.
          const wave = Math.sin(p * 3.1);
          rig.hips.position.y = LIMB.thigh + LIMB.shin - 0.03;
          rig.torso.rotation.set(-0.04, Math.sin(p * 0.8) * 0.12, 0);
          rig.head.rotation.set(0.08 + Math.sin(p * 1.4) * 0.05, Math.sin(p * 0.9) * 0.18, 0);
          rig.arms[0]!.shoulder.rotation.set(1.85 + wave * 0.48, 0, -0.58 - wave * 0.22);
          rig.arms[0]!.elbow.rotation.x = 0.55 + wave * 0.35;
          rig.arms[1]!.shoulder.rotation.set(1.85 + wave * 0.48, 0, 0.58 + wave * 0.22);
          rig.arms[1]!.elbow.rotation.x = 0.55 + wave * 0.35;
          rig.legs[0]!.hip.rotation.set(0.05, 0, -0.1);
          rig.legs[1]!.hip.rotation.set(-0.05, 0, 0.1);
          rig.legs[0]!.knee.rotation.x = -0.1;
          rig.legs[1]!.knee.rotation.x = -0.1;
        } else if (role === "trader") {
          // Studying holographic cargo manifest tablet & glancing up at ships.
          rig.hips.position.y = LIMB.thigh + LIMB.shin - 0.02;
          rig.torso.rotation.set(-0.05, Math.sin(p * 0.55) * 0.16, 0);
          rig.head.rotation.set(-0.18 + Math.sin(p * 0.85) * 0.18, Math.sin(p * 0.65) * 0.28, 0);
          rig.arms[0]!.shoulder.rotation.set(0.68, 0.28, -0.15);
          rig.arms[0]!.elbow.rotation.x = 1.05;
          rig.arms[1]!.shoulder.rotation.set(0.52 + Math.sin(p * 1.9) * 0.08, -0.35, 0.18);
          rig.arms[1]!.elbow.rotation.x = 1.12 + Math.cos(p * 2.2) * 0.12;
          rig.legs[0]!.hip.rotation.set(0.04, 0, -0.06);
          rig.legs[1]!.hip.rotation.set(-0.04, 0, 0.06);
        } else if (role === "engineer") {
          // Scanning deck cargo/tug equipment with diagnostic tool.
          rig.hips.position.y = LIMB.thigh + LIMB.shin - 0.04;
          rig.torso.rotation.set(-0.12, Math.sin(p * 0.7) * 0.22, 0);
          rig.head.rotation.set(-0.08, Math.sin(p * 0.9) * 0.24, 0);
          rig.arms[0]!.shoulder.rotation.set(0.28, 0, -0.2);
          rig.arms[0]!.elbow.rotation.x = 0.52;
          rig.arms[1]!.shoulder.rotation.set(0.95 + Math.sin(p * 1.6) * 0.16, Math.sin(p * 1.1) * 0.22, 0.16);
          rig.arms[1]!.elbow.rotation.x = 0.62;
          rig.legs[0]!.hip.rotation.set(0.08, 0, -0.08);
          rig.legs[1]!.hip.rotation.set(-0.08, 0, 0.08);
          rig.legs[0]!.knee.rotation.x = -0.14;
          rig.legs[1]!.knee.rotation.x = -0.14;
        } else {
          // Zero-G orbital EVA drift beside dock clamps.
          rig.group.position.y = baseY + Math.sin(p * 0.85) * 0.35;
          rig.torso.rotation.set(-0.16 + Math.sin(p * 0.6) * 0.08, Math.sin(p * 0.5) * 0.18, Math.cos(p * 0.45) * 0.08);
          rig.head.rotation.set(0.05, Math.sin(p * 0.75) * 0.25, 0);
          rig.arms[0]!.shoulder.rotation.set(0.55 + Math.sin(p * 1.1) * 0.15, 0, -0.35);
          rig.arms[0]!.elbow.rotation.x = 0.65;
          rig.arms[1]!.shoulder.rotation.set(0.85 + Math.cos(p * 1.3) * 0.14, 0, 0.28);
          rig.arms[1]!.elbow.rotation.x = 0.58;
          rig.legs[0]!.hip.rotation.set(0.32 + Math.sin(p * 0.9) * 0.14, 0, -0.1);
          rig.legs[1]!.hip.rotation.set(0.45 + Math.cos(p * 0.85) * 0.14, 0, 0.1);
          rig.legs[0]!.knee.rotation.x = -0.68;
          rig.legs[1]!.knee.rotation.x = -0.76;
        }
      }
    },
    dispose() {
      for (const e of entries) {
        e.rig.dispose();
        for (const g of e.extras) g.dispose();
      }
      for (const d of disposables) d.dispose();
    },
  };
}
