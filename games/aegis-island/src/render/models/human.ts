import * as THREE from "three";
import { cloneSkinnedGlb, loadGlb, publicAssetUrl, type MaterialTintMap, type SkinnedInstance } from "@demos/render";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { PAL } from "../palette.ts";
import { heroAssets } from "./heroes.ts";
import type { Rig, Workshop } from "./workshop.ts";

let humanGlbCache: GLTF | null = null;
let humanGlbLoading: Promise<void> | null = null;

/** Preloads the Blender-sculpted rigged resistance humanoid GLB so NPCs & bots use it on Frame 1. */
export function preloadHumanGlb(): Promise<void> {
  if (humanGlbCache) return Promise.resolve();
  humanGlbLoading ??= loadGlb(publicAssetUrl("assets/models/resistance-human.glb"))
    .then((g) => {
      humanGlbCache = g;
    })
    .catch(() => {
      humanGlbLoading = null;
    });
  return humanGlbLoading;
}

const D = PAL.graphite;
const S = 0xd2dae2;
const G = 0x5c6670;
const B = PAL.bone;
const C = 0x262b30;
const DARK = 0x202327;
const BOOT = 0x1a1c1e;

/** What sets one person apart from another. */
export interface Look {
  hood?: boolean;
  pack?: boolean;
  coat?: boolean;
  bare?: number;
  armed?: boolean;
}

function buildCarriedRifle(w: Workshop, accent: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  g.add(
    w.mesh("h-rifle-body", w.gun, (k) =>
      k.box(0.052, 0.1, 0.52, D, [0, 0, 0], undefined, 0.014)
        .box(0.038, 0.048, 0.08, D, [0, 0.106, -0.02], undefined, 0.008)
        .box(0.034, 0.036, 0.092, D, [0, 0.015, -0.58], undefined, 0.006)
        .box(0.042, 0.17, 0.072, G, [0, -0.115, -0.05], [0.2, 0, 0], 0.01),
    ),
    w.mesh("h-rifle-shroud", w.paint, (k) =>
      k.box(0.06, 0.046, 0.31, B, [0, 0.058, -0.07], undefined, 0.01).box(0.05, 0.106, 0.22, G, [0, -0.02, 0.31], undefined, 0.015),
    ),
    w.mesh("h-rifle-steel", w.chrome, (k) =>
      k.cyl(0.0155, 0.0155, 0.39, S, [0, 0.015, -0.42], [Math.PI / 2, 0, 0], 14)
        .box(0.026, 0.014, 0.34, S, [0, 0.084, -0.09], undefined, 0.003),
    ),
    w.mesh("h-rifle-lens", w.holoLens, (k) => k.box(0.032, 0.036, 0.003, 0xffffff, [0, 0.106, -0.02]), false),
    w.mesh("h-rifle-led", accent, (k) => k.box(0.005, 0.008, 0.16, 0xffffff, [0.031, 0.022, -0.12]).box(0.005, 0.008, 0.16, 0xffffff, [-0.031, 0.022, -0.12]), false),
  );
  return g;
}

/**
 * Multi-material articulated humanoid (resistance NPCs, Chaos Bots, remote players):
 * uses the Blender-sculpted 19-bone SkinnedMesh GLB with smooth AnimationMixer crossfades
 * when preloaded, with automatic procedural fallback if offline/unloaded.
 */
export function human(w: Workshop, id: string, suit: number, armor: number, accent: THREE.Material, look: Look = {}): Rig {
  const heroes = heroAssets();
  const npcKey = id.toLowerCase();
  const npcPair: { lod0: GLTF | null; lod1: GLTF | null; isHero: boolean } | null =
    npcKey === "okafor"
      ? { lod0: heroes.npcOkafor ?? heroes.commander, lod1: heroes.npcOkaforLod1, isHero: true }
      : npcKey === "rourke"
        ? { lod0: heroes.npcRourke, lod1: heroes.npcRourkeLod1, isHero: true }
        : npcKey === "moss"
          ? { lod0: heroes.npcMoss, lod1: heroes.npcMossLod1, isHero: true }
          : npcKey === "wick"
            ? { lod0: heroes.npcWick, lod1: heroes.npcWickLod1, isHero: true }
            : npcKey === "sable"
              ? { lod0: heroes.npcSable, lod1: heroes.npcSableLod1, isHero: true }
              : null;

  const isBare = look.bare !== undefined;
  const fallbackGlb = isBare
    ? heroes.commander ?? humanGlbCache
    : heroes.trooper ?? humanGlbCache;
  const activeGlb = npcPair?.lod0 ?? fallbackGlb;
  const activeLod1 = npcPair?.lod1 ?? (activeGlb === heroes.trooper ? heroes.trooperLod1 : null);

  if (activeGlb) {
    const isHero = Boolean(npcPair?.isHero) || activeGlb === heroes.commander;
    const isTrooper = activeGlb === heroes.trooper;
    const root = new THREE.Group();
    w.contactShadow(root, 0.5, 0.46);
    const accentHex = (accent as THREE.MeshBasicMaterial).color?.getHex() ?? PAL.human;
    const tints: MaterialTintMap = isHero
      ? {}
      : {
          suit_cloth: { color: suit },
          armor_plate: { color: armor },
          accent_glow: { color: accentHex, emissive: accentHex, emissiveIntensity: 2.2 },
        };
    if (!isHero) {
      if (isBare && !isTrooper) {
        tints.skin_face = { color: look.bare };
        tints.skin_lips = { color: new THREE.Color(look.bare).multiplyScalar(0.68).getHex() };
        tints.visor_goggles = { color: 0xd49c44, roughness: 0.08, metalness: 0.78 };
      } else {
        // Armored ballistic helmet + reflective gold/amber visor (keep real suit/armor materials intact).
        tints.visor_goggles = { color: 0xdba958, roughness: 0.06, metalness: 0.92 };
      }
    }
    const skinned = w.track(cloneSkinnedGlb(activeGlb, isHero ? undefined : tints));
    const skin: THREE.Mesh[] = [];
    skinned.root.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        o.userData.baseMat = o.material;
        skin.push(o);
      }
    });
    root.add(skinned.root);

    let skinnedLod1: SkinnedInstance | undefined;
    if (activeLod1) {
      skinnedLod1 = w.track(cloneSkinnedGlb(activeLod1, isHero ? undefined : tints));
      skinnedLod1.root.visible = false;
      skinnedLod1.root.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = true;
          o.receiveShadow = true;
          o.userData.baseMat = o.material;
        }
      });
      root.add(skinnedLod1.root);
    }

    const chest = skinned.bones.get("Chest");
    const head = skinned.bones.get("Head") ?? new THREE.Group();
    const hips = skinned.bones.get("Hips") ?? new THREE.Group();
    const torso = chest ?? new THREE.Group();
    const joints: Rig["joints"] = {
      hips,
      torso,
      head,
      armL: skinned.bones.get("UpperArm.L") ?? new THREE.Group(),
      armR: skinned.bones.get("UpperArm.R") ?? new THREE.Group(),
      elbowL: skinned.bones.get("ForeArm.L") ?? new THREE.Group(),
      elbowR: skinned.bones.get("ForeArm.R") ?? new THREE.Group(),
      hipL: skinned.bones.get("Thigh.L") ?? new THREE.Group(),
      hipR: skinned.bones.get("Thigh.R") ?? new THREE.Group(),
      kneeL: skinned.bones.get("Shin.L") ?? new THREE.Group(),
      kneeR: skinned.bones.get("Shin.R") ?? new THREE.Group(),
    };
    if (look.armed) {
      const gun = buildCarriedRifle(w, accent);
      if (isHero) {
        // Slung flat diagonally across her back (barrel strictly in the X-Y plane at z=+0.22, clear of neck/chest).
        gun.position.set(0.04, 1.20, 0.22);
        gun.rotation.order = "ZYX";
        gun.rotation.set(Math.PI / 2, 0, -0.52);
        root.add(gun);
      } else {
        // Low-ready forward tactical carry for helmeted troopers / Chaos Bots.
        gun.position.set(0.14, 1.24, -0.28);
        gun.rotation.set(0.18, 0.22, 0.1);
        root.add(gun);
      }
      joints.gun = gun;
    }
    const initClip = look.armed ? "Aim" : "Idle";
    const phase = Math.random() * 1.5;
    skinned.play(initClip, 0, 1);
    skinned.update(phase);
    const chestBone = skinned.bones.get("Chest");
    if (look.armed && chestBone && joints.gun) chestBone.attach(joints.gun);
    if (skinnedLod1) {
      skinnedLod1.play(initClip, 0, 1);
      skinnedLod1.update(phase);
    }
    return { root, joints, skin, eyes: [], skinned, skinnedLod1 };
  }

  const root = new THREE.Group();
  w.contactShadow(root, 0.48, 0.44);
  const hips = w.joint(root, 0, 0.94, 0);
  const skin: THREE.Mesh[] = [];

  // ---- Pelvis: ballistic cloth trousers + carbon tactical belt/pouches + chrome buckle ----
  const pelvisCloth = w.mesh(`h-pelvis-c-${id}`, w.cloth, (k) => {
    k.box(0.32, 0.21, 0.225, suit, [0, 0, 0], undefined, 0.065)
      .box(0.145, 0.115, 0.075, PAL.olive, [0, 0.04, 0.142], undefined, 0.022);
  });
  const pelvisGear = w.mesh(`h-pelvis-g-${id}`, w.carbon, (k) => {
    k.box(0.365, 0.068, 0.255, C, [0, 0.09, 0], undefined, 0.02)
      .box(0.095, 0.145, 0.095, DARK, [0.195, -0.02, 0.02], undefined, 0.02)
      .box(0.088, 0.135, 0.105, DARK, [-0.195, 0.01, -0.03], undefined, 0.02)
      .box(0.06, 0.09, 0.045, DARK, [0.11, 0.04, -0.14], undefined, 0.012);
  });
  const pelvisHardware = w.mesh(`h-pelvis-m-${id}`, w.chrome, (k) => {
    k.box(0.082, 0.066, 0.042, S, [0, 0.09, -0.128], undefined, 0.008)
      .box(0.04, 0.036, 0.048, D, [0, 0.09, -0.132], undefined, 0.004)
      .torus(0.022, 0.005, S, [-0.15, 0.06, -0.12], [0, 0.4, 0], 12);
  });
  hips.add(pelvisCloth, pelvisGear, pelvisHardware);
  skin.push(pelvisCloth, pelvisGear);

  // ---- Torso: ballistic undersuit + clearcoat ceramic plate carrier + MOLLE gear + hardware ----
  const torso = w.joint(hips, 0, 0.1, 0);
  const chestCloth = w.mesh(`h-chest-c-${id}`, w.cloth, (k) => {
    k.capsule(0.155, 0.21, suit, [0, 0.24, 0.01])
      .box(0.39, 0.35, 0.23, suit, [0, 0.3, 0.01], undefined, 0.09)
      .cyl(0.064, 0.074, 0.11, suit, [0, 0.52, 0], undefined, 16);
    if (look.pack) {
      k.box(0.32, 0.43, 0.19, PAL.olive, [0, 0.32, 0.26], undefined, 0.05)
        .box(0.26, 0.16, 0.075, DARK, [0, 0.24, 0.365], undefined, 0.025)
        .cyl(0.066, 0.066, 0.36, PAL.rust, [0, 0.575, 0.26], [0, 0, Math.PI / 2], 14);
    }
    if (look.coat) {
      k.cyl(0.205, 0.315, 0.66, suit, [0, -0.15, 0.025], undefined, 16)
        .box(0.345, 0.085, 0.265, DARK, [0, 0.48, 0.02], undefined, 0.025);
    }
  });
  const chestArmor = w.mesh(`h-chest-a-${id}`, w.armor, (k) => {
    // Sculpted front/back SAPI ballistic carrier plates, beveled sternum rib, abdominal plate & armored gorget.
    k.box(0.345, 0.31, 0.092, armor, [0, 0.325, -0.122], [-0.06, 0, 0], 0.032)
      .box(0.25, 0.12, 0.04, armor, [0, 0.39, -0.162], [-0.12, 0, 0], 0.014)
      .box(0.285, 0.115, 0.076, armor, [0, 0.13, -0.12], undefined, 0.024)
      .box(0.35, 0.35, 0.086, armor, [0, 0.31, 0.132], undefined, 0.03)
      // Clavicle armor shoulder straps & sculpted gorget collar.
      .box(0.095, 0.045, 0.26, armor, [-0.125, 0.495, 0.0], [0.06, 0, 0.12], 0.015)
      .box(0.095, 0.045, 0.26, armor, [0.125, 0.495, 0.0], [0.06, 0, -0.12], 0.015)
      .torus(0.135, 0.031, armor, [0, 0.488, 0.0], [Math.PI / 2 + 0.12, 0, 0], 18);
  });
  const chestGear = w.mesh(`h-chest-g-${id}`, w.carbon, (k) => {
    // Triple MOLLE mag pouches with retention cords, chest tactical radio & admin pouch.
    for (let i = -1; i <= 1; i++) {
      k.box(0.076, 0.118, 0.056, C, [i * 0.098, 0.2, -0.185], undefined, 0.014)
        .box(0.068, 0.018, 0.062, DARK, [i * 0.098, 0.245, -0.185], undefined, 0.005);
    }
    k.box(0.068, 0.125, 0.048, DARK, [-0.125, 0.365, -0.172], undefined, 0.012)
      .box(0.13, 0.065, 0.034, C, [0.045, 0.355, -0.172], undefined, 0.01);
  });
  const chestMetal = w.mesh(`h-chest-m-${id}`, w.chrome, (k) => {
    k.cyl(0.008, 0.009, 0.21, D, [-0.14, 0.515, -0.165], [0, 0, 0.1], 10)
      .cyl(0.014, 0.014, 0.02, S, [-0.14, 0.43, -0.165], undefined, 10)
      // Chest strap quick-release latches & sternum carabiner.
      .box(0.04, 0.028, 0.022, S, [-0.125, 0.445, -0.145], undefined, 0.004)
      .box(0.04, 0.028, 0.022, S, [0.125, 0.445, -0.145], undefined, 0.004)
      .torus(0.018, 0.004, S, [0.11, 0.34, -0.18], [0, 0, 0], 12);
    if (look.pack) {
      k.cyl(0.01, 0.012, 0.58, S, [0.13, 0.72, 0.26], [0.12, 0, -0.06], 10)
        .cyl(0.038, 0.038, 0.16, S, [-0.18, 0.32, 0.28], undefined, 12);
    }
  });
  torso.add(chestCloth, chestArmor, chestGear, chestMetal);
  skin.push(chestCloth, chestArmor);

  const mark = w.mesh(
    "h-mark",
    accent,
    (k) =>
      k.box(0.11, 0.022, 0.012, 0xffffff, [0.075, 0.425, -0.178])
        .box(0.17, 0.03, 0.012, 0xffffff, [0, 0.43, 0.182])
        .box(0.022, 0.012, 0.012, 0xffffff, [-0.118, 0.405, -0.198]),
    false,
  );
  torso.add(mark);

  // ---- Head: either expressive bare head with reflective tactical goggles OR sculpted armored visor helmet ----
  const head = w.joint(torso, 0, 0.6, -0.01);
  const bare = look.bare;
  if (bare !== undefined) {
    const face = w.mesh(`h-face-${id}`, w.skinMat, (k) => {
      // Anatomically sculpted cranium, tapered jawline, cheekbones, nose bridge/tip, chin, neck base & ears.
      k.ball(0.102, bare, [0, 0.112, 0.004], [0.88, 1.12, 0.98], 22)
        .box(0.076, 0.062, 0.076, bare, [0, 0.032, -0.026], [0.18, 0, 0], 0.03)
        .ball(0.036, bare, [0, 0.004, -0.056], [0.95, 0.72, 0.85], 12)
        .ball(0.04, bare, [0.056, 0.068, -0.052], [0.85, 0.75, 0.78], 12)
        .ball(0.04, bare, [-0.056, 0.068, -0.052], [0.85, 0.75, 0.78], 12)
        // Sculpted nose bridge + tip + subtle lips & brow ridge.
        .box(0.021, 0.044, 0.036, bare, [0, 0.088, -0.098], [-0.14, 0, 0], 0.009)
        .ball(0.014, bare, [0, 0.066, -0.108], [1.1, 0.78, 0.88], 10)
        .box(0.038, 0.011, 0.016, 0x8e564a, [0, 0.036, -0.094], undefined, 0.005)
        .box(0.108, 0.018, 0.034, bare, [0, 0.128, -0.082], undefined, 0.008)
        .cyl(0.049, 0.055, 0.09, bare, [0, -0.018, 0.008], undefined, 16)
        .ball(0.02, bare, [0.091, 0.092, 0.006], [0.45, 1.35, 0.85], 10)
        .ball(0.02, bare, [-0.091, 0.092, 0.006], [0.45, 1.35, 0.85], 10);
    });
    const eyesAndBrows = w.mesh(`h-eyes-${id}`, w.visor, (k) => {
      // Anatomically proportioned recessed eyes (subtle off-white sclera + deep espresso iris) under brow ridge.
      for (const s of [-1, 1]) {
        k.ball(0.0115, 0xc8bfb4, [s * 0.032, 0.098, -0.088], [1.15, 0.62, 0.42], 12)
          .ball(0.0078, 0x1a1512, [s * 0.032, 0.098, -0.092], [0.95, 0.92, 0.4], 10);
      }
    }, false);
    const hairAndScarf = w.mesh(`h-hair-${id}`, w.cloth, (k) => {
      // Sculpted layered hair crown, swept side locks, low tactical bun/tail, contoured brows & shemagh wrap.
      k.ball(0.11, 0x221b17, [0, 0.144, 0.016], [0.96, 0.96, 1.04], 20)
        .box(0.076, 0.036, 0.072, 0x221b17, [-0.056, 0.156, -0.052], [0.22, 0.25, -0.18], 0.018)
        .box(0.072, 0.034, 0.068, 0x221b17, [0.056, 0.154, -0.05], [0.22, -0.25, 0.18], 0.018)
        .ball(0.056, 0x221b17, [0, 0.105, 0.118], [0.9, 1.15, 0.95], 14)
        .box(0.034, 0.007, 0.012, 0x1e1714, [-0.032, 0.112, -0.092], [0, 0.15, 0.08], 0.003)
        .box(0.034, 0.007, 0.012, 0x1e1714, [0.032, 0.112, -0.092], [0, -0.15, -0.08], 0.003)
        .torus(0.094, 0.034, suit, [0, -0.03, 0], [Math.PI / 2, 0, 0], 18);
      if (look.hood) {
        k.torus(0.136, 0.044, suit, [0, 0.106, 0.016], [0.18, 0, 0], 18)
          .ball(0.162, suit, [0, 0.128, 0.052], [0.94, 1.04, 0.9], 18);
      }
    });
    const headset = w.mesh(`h-goggles-f-${id}`, w.carbon, (k) => {
      // Tactical goggles pushed UP onto the forehead so the character's face & eyes remain clearly readable!
      k.box(0.168, 0.038, 0.034, C, [0, 0.168, -0.084], [-0.42, 0, 0], 0.012)
        .torus(0.108, 0.01, DARK, [0, 0.148, 0.005], [Math.PI / 2 - 0.25, 0, 0], 18)
        .box(0.036, 0.062, 0.06, D, [0.098, 0.098, 0.01], undefined, 0.012)
        .box(0.012, 0.01, 0.095, D, [0.078, 0.052, -0.064], [0.18, -0.45, 0], 0.004);
    });
    const goggleLenses = w.mesh(`h-goggles-l-${id}`, w.visor, (k) => {
      // Sleek curved amber tactical goggle lenses resting above the brow.
      k.box(0.062, 0.026, 0.018, 0xd49c44, [-0.04, 0.172, -0.096], [-0.42, 0.12, 0], 0.008)
        .box(0.062, 0.026, 0.018, 0xd49c44, [0.04, 0.172, -0.096], [-0.42, -0.12, 0], 0.008);
    });
    const headsetPip = w.mesh(`h-headset-led-${id}`, accent, (k) => k.ball(0.008, 0xffffff, [0.118, 0.108, -0.01]), false);
    head.add(face, eyesAndBrows, hairAndScarf, headset, goggleLenses, headsetPip);
    skin.push(face, hairAndScarf);
  } else {
    const helmetShell = w.mesh(`h-helm-a-${id}`, w.armor, (k) => {
      // Sculpted ballistic combat helmet with faceted brow ridge, NVG shroud, chin guard & nape shell.
      k.ball(0.138, armor, [0, 0.118, 0.01], [0.95, 1.07, 1.08], 22)
        .box(0.165, 0.046, 0.188, armor, [0, 0.232, -0.01], [0.14, 0, 0], 0.02)
        .box(0.215, 0.082, 0.168, armor, [0, 0.012, -0.056], undefined, 0.028)
        .box(0.14, 0.032, 0.055, armor, [0, 0.195, -0.118], [0.22, 0, 0], 0.01);
    });
    const helmetGear = w.mesh(`h-helm-g-${id}`, w.carbon, (k) => {
      // Dual respirator filter canisters, tactical ARC side rails & Peltor comms ear-cups.
      k.cyl(0.036, 0.038, 0.062, C, [0.062, 0.01, -0.132], [Math.PI / 2, 0.25, 0], 14)
        .cyl(0.036, 0.038, 0.062, C, [-0.062, 0.01, -0.132], [Math.PI / 2, -0.25, 0], 14)
        .box(0.064, 0.098, 0.108, C, [0.132, 0.096, 0.01], undefined, 0.02)
        .box(0.064, 0.098, 0.108, C, [-0.132, 0.096, 0.01], undefined, 0.02)
        .box(0.054, 0.044, 0.032, DARK, [0, 0.205, -0.138], [0.18, 0, 0], 0.008);
    });
    const helmetChrome = w.mesh(`h-helm-m-${id}`, w.chrome, (k) => {
      k.torus(0.036, 0.005, S, [0.065, 0.01, -0.158], [0, 0.25, 0], 14)
        .torus(0.036, 0.005, S, [-0.065, 0.01, -0.158], [0, -0.25, 0], 14)
        .box(0.012, 0.022, 0.125, S, [0.135, 0.152, -0.02], undefined, 0.003)
        .box(0.012, 0.022, 0.125, S, [-0.135, 0.152, -0.02], undefined, 0.003);
    });
    // Panoramic curved metallic-iridescent gold/amber reflective helmet visor!
    const visorMesh = w.mesh("h-visor", w.visor, (k) => k.ball(0.132, 0xdba958, [0, 0.118, -0.04], [0.89, 0.56, 1.02], 24));
    const visorTrim = w.mesh(
      "h-visor-trim",
      accent,
      (k) =>
        k.box(0.148, 0.011, 0.012, 0xffffff, [0, 0.156, -0.134])
          .box(0.018, 0.01, 0.012, 0xffffff, [0.142, 0.112, -0.04])
          .box(0.018, 0.01, 0.012, 0xffffff, [-0.142, 0.112, -0.04]),
      false,
    );
    head.add(helmetShell, helmetGear, helmetChrome, visorMesh, visorTrim);
    if (look.hood) {
      const hoodMesh = w.mesh(`h-hood-${id}`, w.cloth, (k) =>
        k.torus(0.142, 0.048, suit, [0, 0.105, 0.018], [0.18, 0, 0], 18).ball(0.17, suit, [0, 0.128, 0.056], [0.95, 1.05, 0.9], 18),
      );
      head.add(hoodMesh);
      skin.push(hoodMesh);
    }
    skin.push(helmetShell);
  }

  // ---- Articulated Limbs: ballistic fabric sleeves/pants + satin armor pauldrons/greaves + carbon/leather boots & gloves ----
  const joints: Rig["joints"] = { hips, torso, head };
  for (const [n, s] of [["L", -1], ["R", 1]] as const) {
    const sh = w.joint(torso, s * 0.24, 0.44, 0);
    const upperC = w.mesh(`h-arm-c-${id}-${n}`, w.cloth, (k) => k.capsule(0.058, 0.2, suit, [0, -0.13, 0], undefined, 16));
    const upperA = w.mesh(`h-arm-a-${id}-${n}`, w.armor, (k) =>
      k.box(0.15, 0.165, 0.17, armor, [s * 0.012, -0.028, 0], [0, 0, s * -0.12], 0.045)
        .box(0.156, 0.032, 0.155, D, [s * 0.016, -0.095, 0], [0, 0, s * -0.12], 0.01),
    );
    const elbow = w.joint(sh, 0, -0.28, 0);
    const foreC = w.mesh(`h-fore-c-${id}-${n}`, w.cloth, (k) => k.capsule(0.048, 0.18, suit, [0, -0.12, 0], undefined, 14));
    const foreA = w.mesh(`h-fore-a-${id}-${n}`, w.armor, (k) => k.box(0.104, 0.165, 0.114, armor, [0, -0.12, 0], undefined, 0.03));
    const foreG = w.mesh(`h-fore-g-${id}-${n}`, w.leather, (k) =>
      k.box(0.092, 0.082, 0.084, DARK, [0, -0.01, 0.022], undefined, 0.025).ball(0.055, DARK, [0, -0.28, 0], [0.9, 1.2, 1], 14),
    );
    sh.add(upperC, upperA);
    elbow.add(foreC, foreA, foreG);

    const hip = w.joint(hips, s * 0.095, -0.05, 0);
    const thighC = w.mesh(`h-thigh-c-${id}-${n}`, w.cloth, (k) => k.capsule(0.083, 0.28, suit, [0, -0.2, 0], undefined, 16));
    const thighA = w.mesh(`h-thigh-a-${id}-${n}`, w.armor, (k) =>
      k.box(0.138, 0.215, 0.088, armor, [0, -0.16, -0.058], undefined, 0.03)
        .box(0.145, 0.035, 0.175, DARK, [0, -0.16, 0], undefined, 0.012),
    );
    const knee = w.joint(hip, 0, -0.43, 0);
    const shinC = w.mesh(`h-shin-c-${id}-${n}`, w.cloth, (k) => k.capsule(0.06, 0.26, suit, [0, -0.2, 0.01], undefined, 14));
    const shinA = w.mesh(`h-shin-a-${id}-${n}`, w.armor, (k) =>
      k.box(0.118, 0.132, 0.078, armor, [0, -0.02, -0.064], undefined, 0.025)
        .box(0.095, 0.14, 0.05, armor, [0, -0.16, -0.056], undefined, 0.018),
    );
    const boot = w.mesh(`h-boot-${id}-${n}`, w.rubber, (k) =>
      k.box(0.118, 0.18, 0.138, BOOT, [0, -0.33, 0], undefined, 0.03)
        .box(0.124, 0.096, 0.285, BOOT, [0, -0.415, -0.055], undefined, 0.03)
        .box(0.13, 0.034, 0.295, 0x101214, [0, -0.452, -0.055], undefined, 0.01),
    );
    hip.add(thighC, thighA);
    knee.add(shinC, shinA, boot);
    Object.assign(joints, { [`arm${n}`]: sh, [`elbow${n}`]: elbow, [`hip${n}`]: hip, [`knee${n}`]: knee });
    skin.push(upperC, upperA, foreC, foreA, thighC, thighA, shinC, shinA);
  }

  // ---- Multi-material carried pulse rifle with chrome barrel, ceramic shroud & reflective holo optic ----
  if (look.armed) {
    const g = w.joint(torso, 0.1, 0.3, -0.3);
    g.add(
      w.mesh("h-rifle-body", w.gun, (k) =>
        k.box(0.052, 0.1, 0.52, D, [0, 0, 0], undefined, 0.014)
          .box(0.038, 0.048, 0.08, D, [0, 0.106, -0.02], undefined, 0.008)
          .box(0.034, 0.036, 0.092, D, [0, 0.015, -0.58], undefined, 0.006)
          .box(0.042, 0.17, 0.072, G, [0, -0.115, -0.05], [0.2, 0, 0], 0.01),
      ),
      w.mesh("h-rifle-shroud", w.paint, (k) =>
        k.box(0.06, 0.046, 0.31, B, [0, 0.058, -0.07], undefined, 0.01).box(0.05, 0.106, 0.22, G, [0, -0.02, 0.31], undefined, 0.015),
      ),
      w.mesh("h-rifle-steel", w.chrome, (k) =>
        k.cyl(0.0155, 0.0155, 0.39, S, [0, 0.015, -0.42], [Math.PI / 2, 0, 0], 14)
          .box(0.026, 0.014, 0.34, S, [0, 0.084, -0.09], undefined, 0.003),
      ),
      w.mesh("h-rifle-lens", w.holoLens, (k) => k.box(0.032, 0.036, 0.003, 0xffffff, [0, 0.106, -0.02]), false),
      w.mesh("h-rifle-led", accent, (k) => k.box(0.005, 0.008, 0.16, 0xffffff, [0.031, 0.022, -0.12]).box(0.005, 0.008, 0.16, 0xffffff, [-0.031, 0.022, -0.12]), false),
    );
    joints.gun = g;
  }

  return { root, joints, skin, eyes: [] };
}
