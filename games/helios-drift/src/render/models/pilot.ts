import { cloneSkinnedGlb, createContactShadowMaterial, createContactShadowMesh, type MaterialTintMap, type SkinnedInstance } from "@demos/render";
import * as THREE from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { PAINT, SIGNAL } from "../../content/palette.ts";
import { Kit, octagon } from "../kit.ts";
import type { Library } from "../materials.ts";
import { getPilotGlb, loadPilotGlb } from "./glb.ts";

let pilotShadowGeo: THREE.PlaneGeometry | null = null;
let pilotShadowMat: THREE.ShaderMaterial | null = null;
function getPilotShadow(): { geo: THREE.PlaneGeometry; mat: THREE.ShaderMaterial } {
  if (!pilotShadowGeo) {
    pilotShadowGeo = new THREE.PlaneGeometry(1, 1);
    pilotShadowGeo.rotateX(-Math.PI / 2);
  }
  if (!pilotShadowMat) pilotShadowMat = createContactShadowMaterial(0.42);
  return { geo: pilotShadowGeo, mat: pilotShadowMat };
}

/** Lengths between joints, in metres. A leg reaches from the hip to the sole. */
export const LIMB = { thigh: 0.44, shin: 0.48, upper: 0.29, fore: 0.27, shoulder: 0.45, neck: 0.55 } as const;

type Part = "hips" | "torso" | "pack" | "head" | "thigh" | "shin" | "upper" | "fore";

export interface SuitTheme {
  suit: number;
  trim: number;
  accent: number;
  visor: "gold" | "dark";
}

export const PILOT_THEME: SuitTheme = {
  suit: PAINT.bone,
  trim: PAINT.clay,
  accent: PAINT.ash,
  visor: "gold",
};

/** Each part hangs from the joint it turns about, facing -z. */
function makeParts(theme: SuitTheme): Readonly<Record<Part, (k: Kit) => void>> {
  const { suit, trim, accent } = theme;
  return {
    hips: (k) => {
      // Multi-layer thermal cloth pelvis brief + articulated titanium waist bearing & utility belt.
      k.of("cloth").loft(
        [
          { z: -0.135, pts: octagon(-0.155, 0.155, -0.1, 0.105, 0.05) },
          { z: 0, pts: octagon(-0.195, 0.195, -0.13, 0.125, 0.055) },
          { z: 0.135, pts: octagon(-0.155, 0.155, -0.1, 0.105, 0.05) },
        ],
        suit,
      );
      k.of("dark").box(0.41, 0.068, 0.30, PAINT.slate, [0, 0.105, 0], undefined, 0.022);
      k.of("chrome").box(0.095, 0.072, 0.036, PAINT.steel, [0, 0.105, -0.152], undefined, 0.012);
      k.of("brass").cyl(0.014, 0.014, 0.024, PAINT.brass, [-0.075, 0.105, -0.152], [Math.PI / 2, 0, 0], 12);
      k.both((s) => {
        // Side EVA tether D-rings & armored hip cargo pouches.
        k.of("paint").box(0.092, 0.135, 0.135, trim, [s * 0.205, 0.045, 0.02], undefined, 0.022);
        k.of("dark").box(0.098, 0.032, 0.142, PAINT.graphite, [s * 0.205, 0.095, 0.02], undefined, 0.008);
        k.of("chrome").torus(0.024, 0.005, PAINT.steel, [s * 0.18, 0.095, -0.11], [0, s * 0.5, 0], 14, 6);
      });
    },
    torso: (k) => {
      // Corrugated pressurized rubber/fabric waist bellows with 4 stacked accordion rings.
      k.of("cloth").cyl(0.168, 0.164, 0.22, suit, [0, 0.14, 0], undefined, 20);
      for (const y of [0.075, 0.125, 0.175, 0.225]) {
        k.of("rubber").torus(0.172, 0.014, PAINT.slate, [0, y, 0], [Math.PI / 2, 0, 0], 24, 8);
      }
      // Sculpted ceramic Hard Upper Torso (HUT) carapace with gloss clearcoat + dark ballistic under-vest.
      k.of("gloss").loft(
        [
          { z: -0.178, pts: octagon(-0.155, 0.155, 0.22, 0.45, 0.055) },
          { z: -0.1, pts: octagon(-0.22, 0.22, 0.195, 0.515, 0.075) },
          { z: 0.125, pts: octagon(-0.22, 0.22, 0.195, 0.525, 0.075) },
          { z: 0.18, pts: octagon(-0.17, 0.17, 0.24, 0.47, 0.06) },
        ],
        suit,
      );
      // Detailed Display & Control Module (DCM) chest telemetry unit with recessed OLED, gauges, toggles & rotary valves.
      k.of("dark").box(0.22, 0.155, 0.072, PAINT.graphite, [0, 0.325, -0.182], [0.08, 0, 0], 0.02);
      k.of("metal").box(0.20, 0.095, 0.012, PAINT.slate, [0, 0.348, -0.214], [0.08, 0, 0], 0.004);
      // Glowing multi-bar telemetry readout behind glass screen cover.
      k.of("lit", 2.8)
        .box(0.062, 0.018, 0.008, SIGNAL.instrument, [-0.048, 0.366, -0.219], [0.08, 0, 0], 0)
        .box(0.052, 0.016, 0.008, SIGNAL.resource, [0.036, 0.366, -0.219], [0.08, 0, 0], 0)
        .box(0.11, 0.009, 0.008, 0x62d8ff, [-0.015, 0.336, -0.217], [0.08, 0, 0], 0)
        .box(0.022, 0.012, 0.008, SIGNAL.friendly, [0.066, 0.336, -0.217], [0.08, 0, 0], 0);
      // Machined oxygen valve dial, brass pressure regulator & switch guards below screen.
      k.of("chrome")
        .cyl(0.02, 0.02, 0.026, PAINT.steel, [0.068, 0.282, -0.215], [Math.PI / 2 + 0.08, 0, 0], 14)
        .cyl(0.014, 0.014, 0.024, PAINT.steel, [-0.072, 0.282, -0.215], [Math.PI / 2 + 0.08, 0, 0], 12);
      k.of("brass").cyl(0.016, 0.016, 0.022, PAINT.brass, [-0.005, 0.282, -0.215], [Math.PI / 2 + 0.08, 0, 0], 14);
      k.both((s) => {
        // Corrugated twin umbilical oxygen/cooling hoses sweeping smoothly to PLSS backpack.
        k.of("rubber").pipe(
          [
            [s * 0.085, 0.275, -0.205],
            [s * 0.215, 0.22, -0.155],
            [s * 0.24, 0.26, 0.04],
            [s * 0.165, 0.305, 0.205],
          ],
          0.019,
          PAINT.slate,
          10,
        );
        // Sculpted shoulder harness straps + heavy brushed-titanium shoulder scye bearing rings!
        k.of("paint").box(0.056, 0.335, 0.285, trim, [s * 0.152, 0.365, -0.025], undefined, 0.02);
        k.of("chrome").torus(0.092, 0.013, PAINT.steel, [s * 0.22, 0.445, 0], [0, Math.PI / 2, 0], 20, 8);
      });
      // Precision multi-ring titanium neck disconnect collar.
      k.of("dark").torus(0.145, 0.025, PAINT.slate, [0, 0.515, 0], [Math.PI / 2, 0, 0], 28, 10);
      k.of("chrome").torus(0.148, 0.011, PAINT.steel, [0, 0.535, 0], [Math.PI / 2, 0, 0], 28, 8);
    },
    // Portable Life Support System (PLSS) backpack with twin O2 cylinders, radiator grille & EVA thruster quads.
    pack: (k) => {
      k.of("gloss")
        .box(0.37, 0.52, 0.21, accent, [0, 0.31, 0.235], undefined, 0.05)
        .box(0.31, 0.17, 0.055, suit, [0, 0.43, 0.345], undefined, 0.022);
      // Recessed rear thermal radiator fin bank.
      k.of("dark").box(0.24, 0.17, 0.032, PAINT.graphite, [0, 0.21, 0.338], undefined, 0.008);
      for (let i = 0; i < 6; i++) {
        k.of("metal").box(0.21, 0.012, 0.018, PAINT.steel, [0, 0.145 + i * 0.026, 0.352], undefined, 0.002);
      }
      k.both((s) => {
        // High-pressure brushed-steel & chrome O2/N2 side tanks with brass regulator necks.
        k.of("metal").cyl(0.058, 0.058, 0.42, PAINT.steel, [s * 0.218, 0.31, 0.25], undefined, 18);
        k.of("chrome")
          .ball(0.058, PAINT.steel, [s * 0.218, 0.52, 0.25], [1, 0.65, 1], 16)
          .torus(0.06, 0.008, PAINT.steel, [s * 0.218, 0.2, 0.25], [Math.PI / 2, 0, 0], 18, 6)
          .torus(0.06, 0.008, PAINT.steel, [s * 0.218, 0.42, 0.25], [Math.PI / 2, 0, 0], 18, 6);
        k.of("brass").cyl(0.02, 0.026, 0.045, PAINT.brass, [s * 0.218, 0.56, 0.25], undefined, 12);
        // Bottom EVA maneuvering thruster bell nozzles.
        k.of("dark").cyl(0.032, 0.058, 0.095, PAINT.graphite, [s * 0.125, 0.015, 0.255], undefined, 16);
        k.of("brass").torus(0.056, 0.008, PAINT.brass, [s * 0.125, -0.028, 0.255], [Math.PI / 2, 0, 0], 16, 6);
        k.of("lit", 5).box(0.032, 0.05, 0.014, SIGNAL.hostile, [s * 0.135, 0.53, 0.34], undefined, 0);
      });
      k.of("lit", 3.6).box(0.21, 0.018, 0.012, SIGNAL.instrument, [0, 0.335, 0.344], undefined, 0);
      // Whip telemetry antenna + folding transponder fin.
      k.of("chrome").rod([-0.135, 0.52, 0.3], [-0.14, 0.90, 0.33], 0.0065, PAINT.steel, 8);
      k.of("lit", 4).ball(0.012, SIGNAL.friendly, [-0.14, 0.91, 0.33], undefined, 8);
    },
    head: (k) => {
      // Sculpted ceramic EVA outer pressure helmet dome (visor rendered separately with physical gold/dark reflective glass!).
      k.of("gloss").ball(0.175, suit, [0, 0.132, 0.018], [1, 1.06, 1.06], 32);
      // Deep dark machined visor bezel surround & chin guard ridge framing the curved reflective visor.
      k.of("dark").ball(0.163, PAINT.graphite, [0, 0.126, -0.022], [0.99, 0.89, 1.0], 30);
      k.of("chrome").torus(0.148, 0.011, PAINT.steel, [0, 0.128, -0.072], [0.06, 0, 0], 32, 8);
      // Sculpted dorsal camera/crest fairing + brow sun-shield lip.
      k.of("paint").box(0.058, 0.034, 0.255, trim, [0, 0.312, 0.025], undefined, 0.014);
      k.of("dark").box(0.19, 0.024, 0.065, PAINT.slate, [0, 0.268, -0.092], [0.22, 0, 0], 0.008);
      k.both((s) => {
        // Articulated side visor-hinge ear pods with chrome pivot rings.
        k.of("dark").cyl(0.054, 0.054, 0.055, PAINT.slate, [s * 0.172, 0.132, 0.02], [0, 0, Math.PI / 2], 18);
        k.of("chrome").torus(0.044, 0.007, PAINT.steel, [s * 0.198, 0.132, 0.02], [0, Math.PI / 2, 0], 18, 6);
        // Sculpted dual helmet floodlight housings with metallic bezels.
        k.of("paint").box(0.052, 0.052, 0.11, accent, [s * 0.164, 0.232, -0.048], undefined, 0.016);
        k.of("chrome").torus(0.021, 0.0045, PAINT.steel, [s * 0.164, 0.232, -0.102], undefined, 16, 6);
        k.of("lit", 11).cyl(0.017, 0.017, 0.01, 0xfff2d8, [s * 0.164, 0.232, -0.103], [Math.PI / 2, 0, 0], 14);
      });
    },
    thigh: (k) => {
      k.of("cloth").ball(0.102, suit, [0, 0, 0], [1, 1, 1.1], 18).cyl(0.102, 0.078, LIMB.thigh - 0.04, suit, [0, -LIMB.thigh / 2, 0], undefined, 16);
      // Corrugated hip-flex bellows & retention straps.
      for (const y of [-0.09, -0.135]) k.of("rubber").torus(0.094, 0.011, PAINT.slate, [0, y, 0], [Math.PI / 2, 0, 0], 20, 6);
      k.of("gloss").box(0.04, 0.19, 0.13, trim, [0.094, -0.24, 0], [0, 0, 0.06], 0.014);
      k.of("dark").box(0.095, 0.026, 0.17, PAINT.graphite, [0, -0.24, 0], undefined, 0.006);
    },
    shin: (k) => {
      // Articulated multi-ring corrugated knee joint + armored ceramic kneecap.
      k.of("rubber").ball(0.08, PAINT.slate, [0, 0, 0], undefined, 16);
      for (const y of [-0.03, 0.03]) k.of("rubber").torus(0.082, 0.01, PAINT.graphite, [0, y, 0], [Math.PI / 2, 0, 0], 18, 6);
      k.of("gloss").box(0.125, 0.14, 0.056, accent, [0, 0, -0.074], undefined, 0.024);
      k.of("chrome").box(0.07, 0.022, 0.016, PAINT.steel, [0, 0.042, -0.1], undefined, 0.004);
      k.of("cloth").cyl(0.076, 0.072, 0.27, suit, [0, -0.17, 0], undefined, 16);
      // Reinforced pressurized EVA boot with ankle bearing ring, ceramic gaiter, chrome toe cap & lugged tread sole.
      k.of("chrome").torus(0.082, 0.009, PAINT.steel, [0, -0.285, 0], [Math.PI / 2, 0, 0], 18, 6);
      k.of("gloss")
        .cyl(0.084, 0.09, 0.135, accent, [0, -0.34, 0], undefined, 16)
        .box(0.136, 0.094, 0.30, accent, [0, -0.415, -0.055], undefined, 0.032);
      k.of("metal").box(0.124, 0.055, 0.075, PAINT.steel, [0, -0.43, -0.185], [0.22, 0, 0], 0.018);
      k.of("rubber").box(0.15, 0.046, 0.33, PAINT.ink, [0, -LIMB.shin + 0.023, -0.055], undefined, 0.012);
    },
    upper: (k) => {
      // Sculpted ceramic shoulder pauldron + dark joint seal + corrugated bicep cuff + telemetry patch.
      k.of("gloss").ball(0.098, trim, [0, 0.008, 0], [1.05, 0.96, 1.12], 18);
      k.of("dark").torus(0.08, 0.012, PAINT.slate, [0, -0.055, 0], [Math.PI / 2, 0, 0], 18, 6);
      k.of("cloth").cyl(0.072, 0.06, LIMB.upper - 0.03, suit, [0, -LIMB.upper / 2, 0], undefined, 16);
      k.of("rubber").torus(0.066, 0.009, PAINT.slate, [0, -0.18, 0], [Math.PI / 2, 0, 0], 16, 6);
      k.of("lit", 2.0).box(0.008, 0.032, 0.054, SIGNAL.instrument, [0.068, -0.13, 0], undefined, 0);
    },
    fore: (k) => {
      // Articulated corrugated elbow joint, forearm armor plate, chrome wrist disconnect ring & articulated glove.
      k.of("rubber").ball(0.064, PAINT.slate, [0, 0, 0], undefined, 14);
      for (const y of [-0.025, 0.022]) k.of("rubber").torus(0.065, 0.008, PAINT.graphite, [0, y, 0], [Math.PI / 2, 0, 0], 16, 6);
      k.of("cloth").cyl(0.062, 0.052, 0.20, suit, [0, -0.12, 0], undefined, 16);
      k.of("dark").box(0.065, 0.095, 0.036, PAINT.graphite, [0, -0.12, -0.048], undefined, 0.01);
      k.of("lit", 1.8).box(0.04, 0.05, 0.008, 0x62d8ff, [0, -0.12, -0.066], undefined, 0);
      k.of("chrome").torus(0.056, 0.013, PAINT.steel, [0, -0.215, 0], [Math.PI / 2, 0, 0], 20, 8);
      k.of("rubber")
        .box(0.076, 0.098, 0.088, PAINT.slate, [0, -LIMB.fore, -0.005], undefined, 0.026)
        .box(0.026, 0.06, 0.03, PAINT.slate, [0, -LIMB.fore + 0.015, -0.055], [0.5, 0, 0], 0.01);
    },
  };
}

/** Smooth curved polycarbonate visor dome fitted inside the helmet face-seal bezel. */
function buildVisorGeometry(): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(0.158, 36, 26);
  g.scale(0.95, 0.83, 1.02);
  g.translate(0, 0.126, -0.044);
  return g;
}

/** Protective optical glass overlays for chest telemetry screen and twin helmet floodlights. */
function buildSuitGlassGeometry(part: "torso" | "head"): THREE.BufferGeometry {
  const k = new Kit();
  if (part === "torso") {
    k.of("crystal").box(0.185, 0.082, 0.008, 0x162834, [0, 0.348, -0.224], [0.08, 0, 0], 0.002);
  } else {
    k.both((s) => k.of("crystal").ball(0.018, 0x1a3040, [s * 0.164, 0.232, -0.106], [1, 1, 0.38], 14));
  }
  return k.build();
}

export interface PilotRig {
  group: THREE.Group;
  hips: THREE.Object3D;
  torso: THREE.Object3D;
  head: THREE.Object3D;
  /** Comes off to sit down. */
  pack: THREE.Object3D;
  /** Left, then right. */
  legs: { hip: THREE.Object3D; knee: THREE.Object3D }[];
  arms: { shoulder: THREE.Object3D; elbow: THREE.Object3D }[];
  /** Attachment sockets for held tools/wands/datapads (tracks Hand.L / Hand.R bones when GLB is active). */
  handL: THREE.Object3D;
  handR: THREE.Object3D;
  /** Ground ambient occlusion shadow disc, hidden while floating or seated. */
  shadow: THREE.Mesh;
  /** Blender SkinnedMesh + AnimationMixer instance once `eva-pilot.glb` is mounted. */
  skinned: SkinnedInstance | null;
  /** Changes with the light the pilot stands in. */
  setMaterial(m: THREE.Material): void;
  dispose(): void;
}

function pilotTints(theme: SuitTheme): MaterialTintMap {
  return {
    suit_cloth: { color: theme.suit },
    suit_armor: { color: theme.suit },
    trim_clay: { color: theme.trim },
    accent_pack: { color: theme.accent },
    visor_gold:
      theme.visor === "gold"
        ? { color: 0xe6a832, metalness: 0.96, roughness: 0.05 }
        : { color: 0x16283c, metalness: 0.92, roughness: 0.07 },
  };
}

/** An articulated EVA suit (player or station NPC), feet at the origin, ready to pose. */
export function rigPilot(lib: Library, theme: SuitTheme = PILOT_THEME): PilotRig {
  const group = new THREE.Group();
  const psh = getPilotShadow();
  const shadow = createContactShadowMesh(psh.geo, psh.mat, 0.48, 0.48, 0.024);
  group.add(shadow);

  const handL = new THREE.Group();
  const handR = new THREE.Group();
  let disposed = false;
  let skinned: SkinnedInstance | null = null;
  let fallbackGroup: THREE.Group | null = null;
  let lastEnv: THREE.Texture | null = null;
  const bodyMeshes: THREE.Mesh[] = [];
  const geos: THREE.BufferGeometry[] = [];

  const mountSkinned = (gltf: GLTF): SkinnedInstance => {
    const inst = cloneSkinnedGlb(gltf, pilotTints(theme));
    inst.root.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    group.add(inst.root);
    const bL = inst.bones.get("Hand.L");
    const bR = inst.bones.get("Hand.R");
    if (bL) {
      handL.position.set(0, 0.04, 0.03);
      handL.rotation.set(Math.PI * 0.5, 0, 0);
      bL.add(handL);
    }
    if (bR) {
      handR.position.set(0, 0.04, 0.03);
      handR.rotation.set(Math.PI * 0.5, 0, 0);
      bR.add(handR);
    }
    inst.play("Idle", 0, 1);
    inst.update(0.01);
    if (lastEnv) {
      inst.root.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          for (const mat of [o.material].flat()) {
            if ("envMap" in mat) (mat as THREE.MeshStandardMaterial).envMap = lastEnv;
          }
        }
      });
    }
    return inst;
  };

  // Fast path: Blender EVA Pilot GLB already preloaded!
  const cached = getPilotGlb();
  if (cached) {
    skinned = mountSkinned(cached);
    const dummy = () => new THREE.Object3D();
    const rig: PilotRig = {
      group,
      hips: skinned.bones.get("Hips") ?? dummy(),
      torso: skinned.bones.get("Chest") ?? dummy(),
      head: skinned.bones.get("Head") ?? dummy(),
      pack: dummy(),
      legs: [
        { hip: skinned.bones.get("Thigh.L") ?? dummy(), knee: skinned.bones.get("Shin.L") ?? dummy() },
        { hip: skinned.bones.get("Thigh.R") ?? dummy(), knee: skinned.bones.get("Shin.R") ?? dummy() },
      ],
      arms: [
        { shoulder: skinned.bones.get("UpperArm.L") ?? dummy(), elbow: skinned.bones.get("ForeArm.L") ?? dummy() },
        { shoulder: skinned.bones.get("UpperArm.R") ?? dummy(), elbow: skinned.bones.get("ForeArm.R") ?? dummy() },
      ],
      handL,
      handR,
      shadow,
      skinned,
      setMaterial(m) {
        const env = (m as THREE.MeshStandardMaterial).envMap ?? null;
        if (env === lastEnv || !skinned) return;
        lastEnv = env;
        skinned.root.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            for (const mat of [o.material].flat()) {
              if ("envMap" in mat) {
                (mat as THREE.MeshStandardMaterial).envMap = env;
                (mat as THREE.MeshStandardMaterial).needsUpdate = true;
              }
            }
          }
        });
      },
      dispose() {
        disposed = true;
        skinned?.dispose();
      },
    };
    return rig;
  }

  // Fallback path while GLB is still loading on initial page boot (hot-swaps cleanly once ready).
  fallbackGroup = new THREE.Group();
  group.add(fallbackGroup);
  const parts = makeParts(theme);
  const shapes = new Map<Part, THREE.BufferGeometry>();
  const material = lib.prop;

  const joint = (to: THREE.Object3D, x: number, y: number, part: Part) => {
    let g = shapes.get(part);
    if (!g) {
      const k = new Kit();
      parts[part](k);
      g = k.build();
      shapes.set(part, g);
      geos.push(g);
    }
    const o = new THREE.Object3D();
    o.position.set(x, y, 0);
    o.rotation.order = "YXZ";
    const mesh = new THREE.Mesh(g, material);
    mesh.castShadow = mesh.receiveShadow = true;
    bodyMeshes.push(mesh);
    o.add(mesh);
    to.add(o);
    return o;
  };

  const hips = joint(fallbackGroup, 0, LIMB.thigh + LIMB.shin, "hips");
  const torso = joint(hips, 0, 0.06, "torso");
  const pack = joint(torso, 0, 0, "pack");
  const head = joint(torso, 0, LIMB.neck, "head");

  const visorGeo = buildVisorGeometry();
  geos.push(visorGeo);
  const visorMesh = new THREE.Mesh(visorGeo, theme.visor === "gold" ? lib.visor : lib.visorDark);
  visorMesh.castShadow = visorMesh.receiveShadow = true;
  head.add(visorMesh);

  const chestGlass = buildSuitGlassGeometry("torso");
  const headGlass = buildSuitGlassGeometry("head");
  geos.push(chestGlass, headGlass);
  const chestGlassMesh = new THREE.Mesh(chestGlass, lib.mfdGlass);
  const headGlassMesh = new THREE.Mesh(headGlass, lib.lens);
  torso.add(chestGlassMesh);
  head.add(headGlassMesh);

  const legs = [-1, 1].map((s) => {
    const hip = joint(hips, s * 0.105, 0, "thigh");
    return { hip, knee: joint(hip, 0, -LIMB.thigh, "shin") };
  });
  const arms = [-1, 1].map((s) => {
    const shoulder = joint(torso, s * 0.265, LIMB.shoulder, "upper");
    return { shoulder, elbow: joint(shoulder, 0, -LIMB.upper, "fore") };
  });
  handL.position.set(0, -LIMB.fore, -0.05);
  handR.position.set(0, -LIMB.fore, -0.05);
  arms[0]!.elbow.add(handL);
  arms[1]!.elbow.add(handR);

  const rig: PilotRig = {
    group,
    hips,
    torso,
    head,
    pack,
    legs,
    arms,
    handL,
    handR,
    shadow,
    skinned: null,
    setMaterial(m) {
      const env = (m as THREE.MeshStandardMaterial).envMap ?? null;
      lastEnv = env;
      if (rig.skinned) {
        rig.skinned.root.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            for (const mat of [o.material].flat()) {
              if ("envMap" in mat) (mat as THREE.MeshStandardMaterial).envMap = env;
            }
          }
        });
      } else if (bodyMeshes[0] && bodyMeshes[0].material !== m) {
        for (const mesh of bodyMeshes) mesh.material = m;
      }
    },
    dispose() {
      disposed = true;
      rig.skinned?.dispose();
      for (const g of geos) g.dispose();
    },
  };

  void loadPilotGlb().then((gltf) => {
    if (disposed || !gltf) return;
    const inst = mountSkinned(gltf);
    rig.skinned = inst;
    skinned = inst;
    if (fallbackGroup) {
      fallbackGroup.removeFromParent();
      fallbackGroup = null;
    }
    for (const g of geos) g.dispose();
    geos.length = 0;
  });

  return rig;
}
