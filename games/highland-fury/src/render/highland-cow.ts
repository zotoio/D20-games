import * as THREE from "three";
import { coatGradeOf, type CowDef, type HornStyle } from "../content/cows.ts";
import { PALETTE } from "../content/palette.ts";
import { MUTATIONS, type MutationKind } from "../content/weird.ts";
import { terrainHeight } from "../world/terrain.ts";
import {
  type DioramaGlbInstance,
  instantiateDioramaGlb,
  type LoadedGlbAsset,
} from "./optional-assets.ts";
import {
  quantizeAngle,
  quantizePhase,
  quantizeStopMotion,
  stepDampedSpring,
  STOP_MOTION,
} from "./stop-motion.ts";
import {
  createContactAoTexture,
  createHornBumpTexture,
  createHornNormalTexture,
  createTagTexture,
  createWoolBumpTexture,
  createWoolNormalTexture,
  createWoolTexture,
} from "./textures.ts";

export interface FringeLock {
  readonly mesh: THREE.Mesh;
  /** -1 = left side, 0 = center, +1 = right side */
  readonly side: number;
  readonly baseRotX: number;
  readonly baseRotY: number;
  readonly baseRotZ: number;
  readonly baseX: number;
  readonly baseY: number;
  readonly phase: number;
}

export interface HighlandCowRig {
  readonly root: THREE.Group;
  readonly scaleGroup: THREE.Group;
  readonly contactShadow: THREE.Mesh;
  readonly woolMat: THREE.MeshPhysicalMaterial;
  readonly fringeMat: THREE.MeshPhysicalMaterial;
  readonly bodyGroup: THREE.Group;
  readonly headGroup: THREE.Group;
  readonly legs: readonly THREE.Group[];
  readonly leftEar: THREE.Group;
  readonly rightEar: THREE.Group;
  readonly tailGroup: THREE.Group;
  readonly fringeLocks: readonly FringeLock[];
  readonly woolSkirts: readonly THREE.Mesh[];
  readonly snortPuffs: readonly THREE.Mesh[];
  readonly barGroup: THREE.Group;
  readonly hungerFill: THREE.Mesh;
  readonly hungerMat: THREE.MeshBasicMaterial;
  readonly groomFill: THREE.Mesh;
  readonly groomMat: THREE.MeshBasicMaterial;
  readonly chaseBadge: THREE.Mesh;
  readonly tagSprite: THREE.Sprite;
  readonly tagMat: THREE.SpriteMaterial;
  /** Visual weird lineage mutation ornament groups (mounted on `scaleGroup` so they shine on procedural AND GLB cows!). */
  readonly staticGroup: THREE.Group;
  readonly staticSparks: readonly THREE.Mesh[];
  readonly kelpGroup: THREE.Group;
  readonly kelpMistRing: THREE.Mesh;
  readonly braidGroup: THREE.Group;
  readonly braidBells: readonly THREE.Mesh[];
  readonly cloudGroup: THREE.Group;
  readonly cloudPuffs: readonly THREE.Mesh[];
  readonly mooRing: THREE.Mesh;
  readonly mooRingMat: THREE.MeshBasicMaterial;
  readonly sheenHex: number;
  readonly glbCoatTint: readonly [number, number, number];
  readonly glbProportion: readonly [number, number, number];
  readonly puppetPhaseOffset: number;
  glbPivot: THREE.Group | null;
  glbInstance: DioramaGlbInstance | null;
  fringeSpringPos: number;
  fringeSpringVel: number;
  fringeBrushImpulse: number;
  lastGroomed: number;
  lastX: number;
  lastZ: number;
  lastElapsed: number;
  lastTagKey: string;
}

export interface CowRenderState {
  readonly displayName?: string;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly hunger: number;
  readonly groomed: number;
  readonly friendliness: number;
  readonly fairValue: number;
  readonly state: "graze" | "chasing" | "escort" | "departed" | "lost";
  readonly snortTimer: number;
  readonly happyTimer: number;
  readonly headTilt: number;
  readonly bobPhase: number;
  readonly mutations?: readonly MutationKind[];
  readonly staticChargeTimer?: number;
  readonly mooChorusTimer?: number;
  readonly hoverY?: number;
}

/** Builds a curved natural banded ivory-to-charcoal Highland horn TubeGeometry (`org1.jpg`). */
function createCurvedHornGeometry(
  side: -1 | 1,
  style: HornStyle,
  span: number,
  owned: { dispose(): void }[],
): THREE.BufferGeometry {
  const s = side;
  let pts: THREE.Vector3[];
  if (style === "calfBuds") {
    pts = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(s * 0.14 * span, 0.06 * span, 0.05 * span),
      new THREE.Vector3(s * 0.24 * span, 0.19 * span, 0.09 * span),
    ];
  } else if (style === "wideSwept") {
    pts = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(s * 0.24 * span, -0.02 * span, 0.04 * span),
      new THREE.Vector3(s * 0.47 * span, 0.12 * span, 0.14 * span),
      new THREE.Vector3(s * 0.58 * span, 0.36 * span, 0.12 * span),
    ];
  } else {
    // highLyre
    pts = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(s * 0.22 * span, 0.02 * span, 0.06 * span),
      new THREE.Vector3(s * 0.43 * span, 0.2 * span, 0.12 * span),
      new THREE.Vector3(s * 0.49 * span, 0.45 * span, 0.07 * span),
    ];
  }

  const curve = new THREE.CatmullRomCurve3(pts);
  const segs = 16;
  const radial = 8;
  const baseR = style === "calfBuds" ? 0.054 : 0.066;
  const geo = new THREE.TubeGeometry(curve, segs, baseR, radial, false);

  // Taper radius smoothly & add weathered horn growth-band shading from warm ivory base to charcoal tip!
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const ivory = new THREE.Color(PALETTE.hornBaseHex);
  const bandWarm = new THREE.Color(0xb6a382);
  const tip = new THREE.Color(PALETTE.hornTipHex);
  const col = new THREE.Color();

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const center = curve.getPointAt(t);
    const ringRipple = 1 + Math.sin(t * Math.PI * 10) * 0.035 * (1 - t);
    const radiusScale = Math.max(0.15, (1 - t * 0.85) * ringRipple);
    const tipBlend = t < 0.58 ? 0 : (t - 0.58) / 0.42;
    const ringShade = 0.5 + 0.5 * Math.sin(t * Math.PI * 11);
    col.copy(ivory).lerp(bandWarm, ringShade * 0.28 * (1 - tipBlend)).lerp(tip, tipBlend * tipBlend);

    for (let j = 0; j <= radial; j++) {
      const idx = i * (radial + 1) + j;
      if (idx >= pos.count) continue;
      const vx = pos.getX(idx) - center.x;
      const vy = pos.getY(idx) - center.y;
      const vz = pos.getZ(idx) - center.z;
      pos.setXYZ(idx, center.x + vx * radiusScale, center.y + vy * radiusScale, center.z + vz * radiusScale);
      colors[idx * 3] = col.r;
      colors[idx * 3 + 1] = col.g;
      colors[idx * 3 + 2] = col.b;
    }
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  owned.push(geo);
  return geo;
}

/** Builds a softly curved, organically tapered shaggy wool-felt fringe lock (replaces straight cones). */
function createCurvedWoolLockGeometry(length: number, owned: { dispose(): void }[]): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, length * 0.5, 0),
    new THREE.Vector3(0, length * 0.14, 0.032),
    new THREE.Vector3(0, -length * 0.24, 0.048),
    new THREE.Vector3(0, -length * 0.52, 0.022),
  ]);
  const segs = 10;
  const radial = 8;
  const geo = new THREE.TubeGeometry(curve, segs, 0.052, radial, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const center = curve.getPointAt(t);
    // Plump root, gentle shaggy swell, fine wispy needle-felted tip
    const radiusScale = Math.max(0.12, Math.sin(t * Math.PI * 0.82 + 0.35) * (1 - t * 0.62));
    for (let j = 0; j <= radial; j++) {
      const idx = i * (radial + 1) + j;
      if (idx >= pos.count) continue;
      const vx = pos.getX(idx) - center.x;
      const vy = pos.getY(idx) - center.y;
      const vz = pos.getZ(idx) - center.z;
      pos.setXYZ(idx, center.x + vx * radiusScale, center.y + vy * radiusScale, center.z + vz * radiusScale);
    }
  }
  geo.computeVertexNormals();
  owned.push(geo);
  return geo;
}

/** Builds a softly curved, organically tapered sea-kelp frond for the Kelp-Crowned Mystic mutation. */
function createCurvedKelpFrondGeometry(length: number, owned: { dispose(): void }[]): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.025, length * 0.36, 0.02),
    new THREE.Vector3(-0.02, length * 0.72, 0.035),
    new THREE.Vector3(0.015, length, 0.01),
  ]);
  const segs = 9;
  const radial = 7;
  const geo = new THREE.TubeGeometry(curve, segs, 0.036, radial, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const center = curve.getPointAt(t);
    const radiusScale = Math.max(0.14, Math.sin(t * Math.PI * 0.85 + 0.25) * (1 - t * 0.65));
    for (let j = 0; j <= radial; j++) {
      const idx = i * (radial + 1) + j;
      if (idx >= pos.count) continue;
      const vx = pos.getX(idx) - center.x;
      const vy = pos.getY(idx) - center.y;
      const vz = pos.getZ(idx) - center.z;
      // Slightly flatten front-to-back like a real ribbon of coastal sea-kelp
      pos.setXYZ(idx, center.x + vx * radiusScale * 1.25, center.y + vy * radiusScale, center.z + vz * radiusScale * 0.55);
    }
  }
  geo.computeVertexNormals();
  owned.push(geo);
  return geo;
}

/**
 * Builds an articulated, needle-felted stop-motion Highland Cow rig matching Andrew's approved `org1.jpg` aesthetic:
 * - `MeshPhysicalMaterial` needle-felted wool sheen + tangent-space wool micro-fiber normal map (`roughness: 0.96`, `sheen: 0.94`)
 * - Chunky woolly barrel body with layered shaggy fleece clumps & hanging wool locks
 * - Natural banded weathered curved horns with keratin normal ridges (ivory -> charcoal tips)
 * - Velvety pink-tan matte sculpted snout with glossy damp nostrils & lower lip
 * - Glossy wet clearcoat eyes with chestnut iris ring & crisp catchlights peeking under a 13-lock curved brushable fringe
 * - Soft radial ground Ambient Occlusion contact shadow & dark cloven hooves
 */
export function buildHighlandCowRig(
  def: CowDef,
  seed: number,
  owned: { dispose(): void }[],
): HighlandCowRig {
  const keep = <T extends { dispose(): void }>(x: T): T => {
    owned.push(x);
    return x;
  };

  const woolTex = keep(createWoolTexture(def.coatHex, def.woolAccentHex, seed));
  const bumpTex = keep(createWoolBumpTexture(seed + 91));
  const woolNormalTex = keep(createWoolNormalTexture(seed + 131, 2));
  const accentTex = keep(createWoolTexture(def.woolAccentHex, def.coatHex, seed + 17));
  const hornBumpTex = keep(createHornBumpTexture(seed + 43));
  const hornNormalTex = keep(createHornNormalTexture(seed + 47));
  const aoTex = keep(createContactAoTexture());

  // Warm ginger / honey / cream needle-felted wool sheen colour
  const sheenColor = new THREE.Color(def.woolAccentHex).lerp(new THREE.Color(0xffe2b4), 0.48);
  const sheenHex = sheenColor.getHex();

  // Tactile photorealistic needle-felted wool `MeshPhysicalMaterial` (normal-mapped micro-fuzz + velvety sheen!)
  const woolMat = keep(
    new THREE.MeshPhysicalMaterial({
      map: woolTex,
      normalMap: woolNormalTex,
      normalScale: new THREE.Vector2(0.88, 0.88),
      bumpMap: bumpTex,
      bumpScale: 0.045,
      roughness: 0.96,
      metalness: 0.0,
      sheen: 0.94,
      sheenRoughness: 0.78,
      sheenColor,
    }),
  );
  const fringeMat = keep(
    new THREE.MeshPhysicalMaterial({
      map: accentTex,
      normalMap: woolNormalTex,
      normalScale: new THREE.Vector2(0.92, 0.92),
      bumpMap: bumpTex,
      bumpScale: 0.05,
      roughness: 0.95,
      metalness: 0.0,
      sheen: 0.96,
      sheenRoughness: 0.76,
      sheenColor: sheenColor.clone().lerp(new THREE.Color(0xfff4da), 0.28),
    }),
  );

  // Velvety pink-tan matte sculpted snout (`org1.jpg` panel 1!) with subtle damp nose leather sheen
  const muzzleMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: 0xe2b3a0,
      normalMap: woolNormalTex,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughness: 0.88,
      metalness: 0.0,
      sheen: 0.48,
      sheenRoughness: 0.88,
      sheenColor: new THREE.Color(0xf8dfd3),
    }),
  );
  const nostrilMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: 0x2c1a14,
      roughness: 0.36,
      metalness: 0,
      clearcoat: 0.48,
      clearcoatRoughness: 0.22,
    }),
  );

  // GLOSSY wet expressive catchlight eyes ONLY on the cow's eyes (`roughness: 0.05`, `clearcoat: 1.0`)!
  const eyeWhiteMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: 0xfbf9f3,
      roughness: 0.06,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
    }),
  );
  const irisMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: 0x5c341a,
      roughness: 0.05,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
    }),
  );
  const pupilMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: 0x09090b,
      roughness: 0.04,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.015,
    }),
  );
  const catchlightMat = keep(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const lidRimMat = keep(new THREE.MeshStandardMaterial({ color: 0x351c11, roughness: 0.94, metalness: 0 }));

  const hornMat = keep(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      normalMap: hornNormalTex,
      normalScale: new THREE.Vector2(0.75, 0.75),
      bumpMap: hornBumpTex,
      bumpScale: 0.018,
      roughness: 0.72,
      metalness: 0.03,
    }),
  );
  const hoofMat = keep(
    new THREE.MeshStandardMaterial({
      color: PALETTE.hoofHex,
      bumpMap: hornBumpTex,
      bumpScale: 0.015,
      roughness: 0.82,
      metalness: 0.06,
    }),
  );
  const puffMat = keep(
    new THREE.MeshStandardMaterial({ color: 0xf0eadc, roughness: 0.96, metalness: 0, transparent: true, opacity: 0.78 }),
  );

  const root = new THREE.Group();
  const shadowGeo = keep(new THREE.PlaneGeometry(1.95 * def.scale, 2.55 * def.scale));
  const shadowMat = keep(
    new THREE.MeshBasicMaterial({
      map: aoTex,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    }),
  );
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.rotation.x = -Math.PI * 0.5;
  contactShadow.position.y = 0.032;
  root.add(contactShadow);

  const scaleGroup = new THREE.Group();
  scaleGroup.scale.setScalar(def.scale);
  root.add(scaleGroup);

  const bodyGroup = new THREE.Group();
  bodyGroup.position.set(0, 0.84, 0);
  scaleGroup.add(bodyGroup);

  // Chunky needle-felted barrel torso (cohesive dense fleece silhouette matching `org1.jpg`)
  const torsoGeo = keep(new THREE.SphereGeometry(0.58, 18, 14));
  const torso = new THREE.Mesh(torsoGeo, woolMat);
  torso.scale.set(0.98, 0.95, 1.42);
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyGroup.add(torso);

  // Layered needle-felted woolly fleece pillows across shoulders, mane, chest ruff, belly, and rump
  const tuftGeo = keep(new THREE.SphereGeometry(0.32, 12, 10));
  const tuftPositions: readonly [number, number, number, number, number, number][] = [
    [0, 0.26, 0.34, 1.35, 0.88, 1.15], // high woolly shoulder hump
    [0, 0.22, -0.22, 1.3, 0.85, 1.24], // shaggy spine fleece
    [0, -0.1, 0.56, 1.22, 1.02, 0.9], // chunky chest wool ruff
    [0, 0.06, -0.62, 1.2, 0.96, 0.88], // fluffy rump
    [-0.31, 0.05, 0.14, 0.98, 0.96, 1.36],
    [0.31, 0.05, 0.14, 0.98, 0.96, 1.36],
    [0, -0.24, 0.06, 1.15, 0.72, 1.32], // woolly underbelly
  ];
  for (const [x, y, z, sx, sy, sz] of tuftPositions) {
    const t = new THREE.Mesh(tuftGeo, woolMat);
    t.position.set(x, y, z);
    t.scale.set(sx, sy, sz);
    t.castShadow = true;
    t.receiveShadow = true;
    bodyGroup.add(t);
  }

  // Plush hanging curly wool flank tufts tucked flush along both sides (`org1.jpg` panel 3 shaggy felt!)
  const skirtGeo = keep(new THREE.CapsuleGeometry(0.14, 0.24, 6, 10));
  const woolSkirts: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    for (const [zOff, yOff, scale] of [
      [-0.44, -0.17, 0.92],
      [-0.21, -0.2, 1.05],
      [0.04, -0.21, 1.12],
      [0.29, -0.19, 1.04],
      [0.48, -0.16, 0.9],
    ] as const) {
      const skirt = new THREE.Mesh(skirtGeo, Math.abs(zOff) < 0.25 ? fringeMat : woolMat);
      skirt.position.set(side * 0.43, yOff, zOff);
      skirt.scale.set(0.76 * scale, 0.95 * scale, 1.18 * scale);
      skirt.rotation.z = side * 0.1;
      skirt.castShadow = true;
      skirt.receiveShadow = true;
      bodyGroup.add(skirt);
      woolSkirts.push(skirt);
    }
  }

  // 4 stubby woolly legs + dark sculpted CLOVEN hooves (2 distinct toes per leg — `org1.jpg`!)
  const legUpperGeo = keep(new THREE.CylinderGeometry(0.155, 0.13, 0.56, 9));
  const fetlockGeo = keep(new THREE.SphereGeometry(0.14, 8, 7));
  const clovenToeGeo = keep(new THREE.CylinderGeometry(0.056, 0.068, 0.16, 7));
  const legs: THREE.Group[] = [];
  const legCoords: readonly [number, number][] = [
    [-0.3, 0.46],
    [0.3, 0.46],
    [-0.3, -0.46],
    [0.3, -0.46],
  ];
  for (const [lx, lz] of legCoords) {
    const legPivot = new THREE.Group();
    legPivot.position.set(lx, 0.58, lz);
    const shin = new THREE.Mesh(legUpperGeo, woolMat);
    shin.position.y = -0.23;
    shin.castShadow = true;
    const fetlock = new THREE.Mesh(fetlockGeo, fringeMat);
    fetlock.position.set(0, -0.4, 0);
    fetlock.scale.set(1.08, 0.72, 1.12);
    // Cloven hoof: left & right toe halves with visible central cleft
    const leftToe = new THREE.Mesh(clovenToeGeo, hoofMat);
    leftToe.position.set(-0.055, -0.5, 0.025);
    leftToe.scale.set(0.95, 1.0, 1.25);
    leftToe.castShadow = true;
    const rightToe = new THREE.Mesh(clovenToeGeo, hoofMat);
    rightToe.position.set(0.055, -0.5, 0.025);
    rightToe.scale.set(0.95, 1.0, 1.25);
    rightToe.castShadow = true;
    legPivot.add(shin, fetlock, leftToe, rightToe);
    scaleGroup.add(legPivot);
    legs.push(legPivot);
  }

  // Fluffy tufted tail with shaggy broom tip (`org1.jpg` panel 3)
  const tailGroup = new THREE.Group();
  tailGroup.position.set(0, 0.14, -0.82);
  const tailStemGeo = keep(new THREE.CylinderGeometry(0.045, 0.058, 0.44, 7));
  const tailStem = new THREE.Mesh(tailStemGeo, woolMat);
  tailStem.position.set(0, -0.18, -0.09);
  tailStem.rotation.x = 0.44;
  tailStem.castShadow = true;
  const tailTipGeo = keep(new THREE.ConeGeometry(0.115, 0.28, 7));
  tailTipGeo.rotateX(Math.PI);
  const tailTip = new THREE.Mesh(tailTipGeo, fringeMat);
  tailTip.position.set(0, -0.42, -0.18);
  tailTip.castShadow = true;
  tailGroup.add(tailStem, tailTip);
  bodyGroup.add(tailGroup);

  // Expressive oversized stop-motion Highland head!
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.25, 0.82);
  bodyGroup.add(headGroup);

  const craniumGeo = keep(new THREE.SphereGeometry(0.37, 16, 12));
  const cranium = new THREE.Mesh(craniumGeo, woolMat);
  cranium.scale.set(1.04, 0.98, 1.08);
  cranium.castShadow = true;
  cranium.receiveShadow = true;
  headGroup.add(cranium);

  // Fluffy wool cheeks
  const cheekGeo = keep(new THREE.SphereGeometry(0.19, 10, 8));
  for (const side of [-1, 1]) {
    const cheek = new THREE.Mesh(cheekGeo, woolMat);
    cheek.position.set(side * 0.27, -0.09, 0.09);
    cheek.castShadow = true;
    headGroup.add(cheek);
  }

  // Sculpted velvety pink-tan felt muzzle + lower chin lip + recessed nostrils (`org1.jpg` panel 1!)
  const muzzleGeo = keep(new THREE.SphereGeometry(0.245, 16, 12));
  const muzzle = new THREE.Mesh(muzzleGeo, muzzleMat);
  muzzle.position.set(0, -0.135, 0.345);
  muzzle.scale.set(1.12, 0.78, 0.74);
  muzzle.castShadow = true;
  muzzle.receiveShadow = true;
  headGroup.add(muzzle);

  const chinGeo = keep(new THREE.SphereGeometry(0.15, 10, 8));
  const chin = new THREE.Mesh(chinGeo, muzzleMat);
  chin.position.set(0, -0.245, 0.315);
  chin.scale.set(1.18, 0.56, 0.86);
  headGroup.add(chin);

  const mouthCrease = new THREE.Mesh(keep(new THREE.BoxGeometry(0.22, 0.018, 0.04)), nostrilMat);
  mouthCrease.position.set(0, -0.215, 0.485);
  headGroup.add(mouthCrease);

  const nostrilGeo = keep(new THREE.SphereGeometry(0.038, 8, 7));
  for (const side of [-1, 1]) {
    const nos = new THREE.Mesh(nostrilGeo, nostrilMat);
    nos.position.set(side * 0.098, -0.105, 0.5);
    nos.scale.set(1.22, 0.72, 0.65);
    nos.rotation.z = side * 0.28;
    headGroup.add(nos);
  }

  // Wide GLOSSY wet expressive eyes with warm chestnut iris ring, deep black pupil & crisp dual catchlights!
  const eyeGeo = keep(new THREE.SphereGeometry(0.092, 16, 12));
  const lidGeo = keep(new THREE.TorusGeometry(0.092, 0.013, 6, 16));
  const irisGeo = keep(new THREE.SphereGeometry(0.06, 14, 10));
  const pupilGeo = keep(new THREE.SphereGeometry(0.044, 12, 10));
  const glintGeo = keep(new THREE.SphereGeometry(0.017, 7, 7));
  const subGlintGeo = keep(new THREE.SphereGeometry(0.0085, 6, 6));
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeWhiteMat);
    eye.position.set(side * 0.168, 0.058, 0.312);
    const lid = new THREE.Mesh(lidGeo, lidRimMat);
    lid.position.set(side * 0.168, 0.06, 0.316);
    lid.rotation.y = side * 0.25;
    const iris = new THREE.Mesh(irisGeo, irisMat);
    iris.position.set(side * 0.172, 0.054, 0.366);
    const pupil = new THREE.Mesh(pupilGeo, pupilMat);
    pupil.position.set(side * 0.174, 0.052, 0.388);
    const glint = new THREE.Mesh(glintGeo, catchlightMat);
    glint.position.set(side * 0.156, 0.08, 0.424);
    const subGlint = new THREE.Mesh(subGlintGeo, catchlightMat);
    subGlint.position.set(side * 0.19, 0.036, 0.422);
    headGroup.add(eye, lid, iris, pupil, glint, subGlint);
  }

  // Curved natural banded Highland horns (ivory -> charcoal tips)
  const leftHornGeo = createCurvedHornGeometry(-1, def.hornStyle, def.hornSpan, owned);
  const rightHornGeo = createCurvedHornGeometry(1, def.hornStyle, def.hornSpan, owned);
  const leftHorn = new THREE.Mesh(leftHornGeo, hornMat);
  leftHorn.position.set(-0.24, 0.24, 0.02);
  leftHorn.castShadow = true;
  const rightHorn = new THREE.Mesh(rightHornGeo, hornMat);
  rightHorn.position.set(0.24, 0.24, 0.02);
  rightHorn.castShadow = true;
  headGroup.add(leftHorn, rightHorn);

  // Floppy furry Highland ears with shaggy ear-tip fringes (`org1.jpg` panel 1!)
  const earGeo = keep(new THREE.SphereGeometry(0.145, 10, 8));
  const earFringeGeo = keep(new THREE.ConeGeometry(0.05, 0.16, 6));
  earFringeGeo.rotateX(Math.PI);
  const makeEar = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.34, 0.1, -0.02);
    const ear = new THREE.Mesh(earGeo, woolMat);
    ear.position.set(side * 0.09, -0.02, 0);
    ear.scale.set(1.28, 0.65, 0.72);
    ear.castShadow = true;
    const earTuft = new THREE.Mesh(earFringeGeo, fringeMat);
    earTuft.position.set(side * 0.15, -0.09, 0.04);
    earTuft.rotation.z = side * 0.38;
    pivot.add(ear, earTuft);
    headGroup.add(pivot);
    return pivot;
  };
  const leftEar = makeEar(-1);
  const rightEar = makeEar(1);

  // Crown mop + 13 wispy tapered shaggy eye-fringe locks cascading naturally over the brow & eyes (`org1.jpg`!)
  const crownGeo = keep(new THREE.SphereGeometry(0.29, 14, 10));
  const crown = new THREE.Mesh(crownGeo, fringeMat);
  crown.position.set(0, 0.265, 0.1);
  crown.scale.set(1.26, 0.74, 1.1);
  crown.castShadow = true;
  headGroup.add(crown);

  const lockGeo = createCurvedWoolLockGeometry(0.38 * def.fringeLength, owned);
  const fringeLocks: FringeLock[] = [];
  const lockSpecs: readonly [number, number, number, number, number][] = [
    [-0.27, 0.21, -1, 0.1, 0.2],
    [-0.22, 0.24, -1, 0.6, 0.26],
    [-0.17, 0.265, -1, 1.1, 0.31],
    [-0.125, 0.28, -0.9, 1.6, 0.34],
    [-0.08, 0.29, -0.6, 2.1, 0.36],
    [-0.04, 0.295, -0.3, 2.6, 0.375],
    [0.0, 0.3, 0, 3.1, 0.385],
    [0.04, 0.295, 0.3, 3.6, 0.375],
    [0.08, 0.29, 0.6, 4.1, 0.36],
    [0.125, 0.28, 0.9, 4.6, 0.34],
    [0.17, 0.265, 1, 5.1, 0.31],
    [0.22, 0.24, 1, 5.6, 0.26],
    [0.27, 0.21, 1, 6.0, 0.2],
  ];
  for (let i = 0; i < lockSpecs.length; i++) {
    const [bx, by, side, phase, bz] = lockSpecs[i]!;
    const mesh = new THREE.Mesh(lockGeo, i % 2 === 0 ? fringeMat : woolMat);
    const baseRotX = -0.2 - (i % 3) * 0.06;
    const baseRotZ = side * 0.15;
    const baseRotY = side * 0.12;
    mesh.position.set(bx, by - 0.12, bz);
    mesh.rotation.set(baseRotX, baseRotY, baseRotZ);
    mesh.castShadow = true;
    headGroup.add(mesh);
    fringeLocks.push({ mesh, side, baseRotX, baseRotY, baseRotZ, baseX: bx, baseY: by - 0.12, phase });
  }

  // Snort steam/wool puffs (visible when brushed!)
  const puffGeo = keep(new THREE.SphereGeometry(0.085, 8, 7));
  const snortPuffs: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const puff = new THREE.Mesh(puffGeo, puffMat);
    puff.position.set(side * 0.14, -0.1, 0.56);
    puff.visible = false;
    headGroup.add(puff);
    snortPuffs.push(puff);
  }

  // Clean world-space overhead tag + hunger/grooming bars
  const barGroup = new THREE.Group();
  barGroup.position.set(0, 1.72 * def.scale + 0.26, 0);
  root.add(barGroup);

  const barBgGeo = keep(new THREE.PlaneGeometry(1.18, 0.12));
  const barBgMat = keep(new THREE.MeshBasicMaterial({ color: 0x1b201e, side: THREE.DoubleSide }));
  const hungerBg = new THREE.Mesh(barBgGeo, barBgMat);
  hungerBg.position.set(0, 0.08, 0);
  const groomBg = new THREE.Mesh(barBgGeo, barBgMat);
  groomBg.position.set(0, -0.07, 0);
  barGroup.add(hungerBg, groomBg);

  const fillGeo = keep(new THREE.PlaneGeometry(1.12, 0.08));
  const hungerMat = keep(new THREE.MeshBasicMaterial({ color: 0x7ab85a, side: THREE.DoubleSide }));
  const hungerFill = new THREE.Mesh(fillGeo, hungerMat);
  hungerFill.position.set(0, 0.08, 0.005);

  const groomMat = keep(new THREE.MeshBasicMaterial({ color: 0xe2b651, side: THREE.DoubleSide }));
  const groomFill = new THREE.Mesh(fillGeo, groomMat);
  groomFill.position.set(0, -0.07, 0.005);
  barGroup.add(hungerFill, groomFill);

  const badgeGeo = keep(new THREE.OctahedronGeometry(0.14, 0));
  const badgeMat = keep(new THREE.MeshBasicMaterial({ color: PALETTE.telegraphRedHex }));
  const chaseBadge = new THREE.Mesh(badgeGeo, badgeMat);
  chaseBadge.position.set(0, 0.68, 0);
  chaseBadge.visible = false;
  barGroup.add(chaseBadge);

  const initialTagKey = `${def.name}|G${def.generation}|£${def.baseValue}`;
  const tagTex = keep(
    createTagTexture(`${def.name} · Gen ${def.generation}`, `£${def.baseValue}`, "rgba(32,26,22,0.88)", "#c9a66b"),
  );
  const tagMat = keep(new THREE.SpriteMaterial({ map: tagTex, transparent: true }));
  const tagSprite = new THREE.Sprite(tagMat);
  tagSprite.position.set(0, 0.36, 0);
  tagSprite.scale.set(1.55, 0.46, 1);
  barGroup.add(tagSprite);

  // --- FOUR HERITABLE WEIRD LINEAGE MUTATION VISUAL ORNAMENTS (tactile wool-felt / matte organic PBR on scaleGroup!) ---
  // 1. Static Puffball Coat: felted storm-blue wool static collar + 6 tactile wool-felt & amber static puffs
  const staticGroup = new THREE.Group();
  staticGroup.visible = false;
  const staticWoolMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: 0x8ab8d6,
      normalMap: woolNormalTex,
      normalScale: new THREE.Vector2(0.85, 0.85),
      bumpMap: bumpTex,
      bumpScale: 0.04,
      emissive: 0x3b78a8,
      emissiveIntensity: 0.3,
      roughness: 0.9,
      metalness: 0.0,
      sheen: 0.92,
      sheenRoughness: 0.8,
      sheenColor: new THREE.Color(0xcce8ff),
      transparent: true,
      opacity: 0.86,
    }),
  );
  const staticHalo = new THREE.Mesh(keep(new THREE.TorusGeometry(0.58, 0.03, 8, 28)), staticWoolMat);
  staticHalo.rotation.x = Math.PI * 0.5 + 0.16;
  staticHalo.position.set(0, 0.72, -0.04);
  staticGroup.add(staticHalo);
  const staticSparkGeo = keep(new THREE.DodecahedronGeometry(0.056, 0));
  const staticSparkMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: 0xe8c776,
      normalMap: woolNormalTex,
      normalScale: new THREE.Vector2(0.7, 0.7),
      emissive: 0xb88628,
      emissiveIntensity: 0.42,
      roughness: 0.78,
      metalness: 0.06,
      sheen: 0.86,
      sheenColor: new THREE.Color(0xfff1c4),
    }),
  );
  const staticSparks: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) {
    const sp = new THREE.Mesh(staticSparkGeo, i % 2 === 0 ? staticWoolMat : staticSparkMat);
    sp.castShadow = false;
    staticGroup.add(sp);
    staticSparks.push(sp);
  }
  scaleGroup.add(staticGroup);

  // 2. Kelp-Crowned Mystic: woven Hebridean sea-wrack kelp tiara tucked between horns + sea-glass pearl + soft mist wreath
  const kelpGroup = new THREE.Group();
  kelpGroup.visible = false;
  const kelpMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: 0x3b6e4c,
      normalMap: woolNormalTex,
      normalScale: new THREE.Vector2(0.82, 0.82),
      bumpMap: bumpTex,
      bumpScale: 0.038,
      emissive: 0x163824,
      emissiveIntensity: 0.2,
      roughness: 0.86,
      metalness: 0.0,
      sheen: 0.58,
      sheenRoughness: 0.84,
      sheenColor: new THREE.Color(0x88bc96),
    }),
  );
  const kelpPearlMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: 0xd6ebe0,
      emissive: 0x2f8a68,
      emissiveIntensity: 0.24,
      roughness: 0.36,
      metalness: 0.05,
      clearcoat: 0.48,
      clearcoatRoughness: 0.28,
      sheen: 0.45,
      sheenColor: new THREE.Color(0xeaf8f2),
    }),
  );
  const kelpCrownBand = new THREE.Mesh(keep(new THREE.TorusGeometry(0.22, 0.038, 8, 20)), kelpMat);
  kelpCrownBand.rotation.x = Math.PI * 0.5;
  kelpCrownBand.position.set(0, 1.22, 0.42);
  kelpCrownBand.castShadow = true;
  kelpGroup.add(kelpCrownBand);
  const kelpFrondGeo = createCurvedKelpFrondGeometry(0.28, owned);
  for (let i = 0; i < 5; i++) {
    const a = -0.85 + i * 0.425;
    const frond = new THREE.Mesh(kelpFrondGeo, kelpMat);
    frond.position.set(Math.sin(a) * 0.2, 1.21, 0.42 + Math.cos(a) * 0.14);
    frond.rotation.set(0.22, a * 0.4, -a * 0.58);
    frond.castShadow = true;
    kelpGroup.add(frond);
  }
  const pearl = new THREE.Mesh(keep(new THREE.SphereGeometry(0.054, 12, 10)), kelpPearlMat);
  pearl.position.set(0, 1.29, 0.59);
  kelpGroup.add(pearl);
  const kelpMistRing = new THREE.Mesh(
    keep(new THREE.TorusGeometry(0.92, 0.068, 8, 28)),
    keep(
      new THREE.MeshPhysicalMaterial({
        color: 0x84b59c,
        normalMap: woolNormalTex,
        normalScale: new THREE.Vector2(0.55, 0.55),
        emissive: 0x26543e,
        emissiveIntensity: 0.18,
        roughness: 0.94,
        metalness: 0.0,
        sheen: 0.72,
        sheenColor: new THREE.Color(0xc4e2d2),
        transparent: true,
        opacity: 0.26,
        depthWrite: false,
      }),
    ),
  );
  kelpMistRing.rotation.x = Math.PI * 0.5;
  kelpMistRing.position.set(0, 0.11, 0.02);
  kelpGroup.add(kelpMistRing);
  scaleGroup.add(kelpGroup);

  // 3. Braided Show-Bangs: hand-woven golden wool-felt plait headband + 3 aged brushed-brass show bells across the brow!
  const braidGroup = new THREE.Group();
  braidGroup.visible = false;
  const braidMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: 0xd8b266,
      map: accentTex,
      normalMap: woolNormalTex,
      normalScale: new THREE.Vector2(0.95, 0.95),
      bumpMap: bumpTex,
      bumpScale: 0.042,
      roughness: 0.92,
      metalness: 0.0,
      sheen: 0.92,
      sheenRoughness: 0.8,
      sheenColor: new THREE.Color(0xffe8b4),
    }),
  );
  const bellMat = keep(
    new THREE.MeshStandardMaterial({
      color: 0xd6af54,
      normalMap: hornNormalTex,
      normalScale: new THREE.Vector2(0.65, 0.65),
      emissive: 0x453008,
      emissiveIntensity: 0.16,
      roughness: 0.42,
      metalness: 0.78,
    }),
  );
  const braidArch = new THREE.Mesh(keep(new THREE.TorusGeometry(0.26, 0.034, 8, 20, Math.PI)), braidMat);
  braidArch.position.set(0, 1.09, 0.52);
  braidArch.castShadow = true;
  braidGroup.add(braidArch);
  const plaitBeadGeo = keep(new THREE.SphereGeometry(0.042, 8, 7));
  for (let i = 0; i < 5; i++) {
    const t = (i + 0.5) / 5;
    const ang = t * Math.PI;
    const bead = new THREE.Mesh(plaitBeadGeo, braidMat);
    bead.position.set(Math.cos(ang) * 0.26, 1.09 + Math.sin(ang) * 0.26, 0.53);
    bead.scale.set(1.18, 0.88, 0.95);
    braidGroup.add(bead);
  }
  const bellGeo = keep(new THREE.ConeGeometry(0.044, 0.085, 10));
  const clapperGeo = keep(new THREE.SphereGeometry(0.018, 7, 6));
  const braidBells: THREE.Mesh[] = [];
  for (const bx of [-0.18, 0, 0.18]) {
    const b = new THREE.Mesh(bellGeo, bellMat);
    b.position.set(bx, 1.03 - Math.abs(bx) * 0.12, 0.6);
    b.castShadow = true;
    const clapper = new THREE.Mesh(clapperGeo, bellMat);
    clapper.position.set(0, -0.045, 0);
    b.add(clapper);
    braidGroup.add(b);
    braidBells.push(b);
  }
  scaleGroup.add(braidGroup);

  // 4. Cloud-Fluff Levitator: 5 multi-lobe hand-carded unbleached Scottish wool-felt clouds beneath the hooves!
  const cloudGroup = new THREE.Group();
  cloudGroup.visible = false;
  const cloudMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: 0xf0e7d8,
      normalMap: woolNormalTex,
      normalScale: new THREE.Vector2(0.88, 0.88),
      bumpMap: bumpTex,
      bumpScale: 0.05,
      roughness: 0.96,
      metalness: 0.0,
      sheen: 0.96,
      sheenRoughness: 0.84,
      sheenColor: new THREE.Color(0xfff8ec),
      transparent: true,
      opacity: 0.94,
    }),
  );
  const cloudPuffGeo = keep(new THREE.SphereGeometry(0.21, 12, 10));
  const cloudLobeGeo = keep(new THREE.SphereGeometry(0.145, 10, 8));
  const cloudPuffs: THREE.Mesh[] = [];
  const cloudCoords: readonly [number, number, number][] = [
    [-0.29, -0.05, 0.28],
    [0.29, -0.05, 0.28],
    [-0.28, -0.06, -0.32],
    [0.28, -0.06, -0.32],
    [0.0, -0.08, -0.02],
  ];
  for (let i = 0; i < cloudCoords.length; i++) {
    const [cx, cy, cz] = cloudCoords[i]!;
    const cp = new THREE.Mesh(cloudPuffGeo, cloudMat);
    cp.position.set(cx, cy, cz);
    cp.scale.set(1.22, 0.58, 1.22);
    cp.receiveShadow = true;
    const lobeA = new THREE.Mesh(cloudLobeGeo, cloudMat);
    lobeA.position.set(0.11 * (i % 2 === 0 ? 1 : -1), 0.03, 0.08);
    lobeA.scale.set(1.1, 0.72, 1.05);
    const lobeB = new THREE.Mesh(cloudLobeGeo, cloudMat);
    lobeB.position.set(-0.1 * (i % 2 === 0 ? 1 : -1), 0.02, -0.08);
    lobeB.scale.set(0.95, 0.68, 1.12);
    cp.add(lobeA, lobeB);
    cloudGroup.add(cp);
    cloudPuffs.push(cp);
  }
  scaleGroup.add(cloudGroup);

  // Golden harmonic sound ring shown above the horns during Synchronized Herd Moo Shockwave!
  const mooRingMat = keep(
    new THREE.MeshBasicMaterial({ color: 0xf4cf6c, transparent: true, opacity: 0, depthWrite: false }),
  );
  const mooRing = new THREE.Mesh(keep(new THREE.TorusGeometry(0.52, 0.04, 8, 24)), mooRingMat);
  mooRing.rotation.x = Math.PI * 0.5;
  mooRing.position.set(0, 1.56, 0.44);
  mooRing.visible = false;
  scaleGroup.add(mooRing);

  return {
    root,
    scaleGroup,
    contactShadow,
    woolMat,
    fringeMat,
    bodyGroup,
    headGroup,
    legs,
    leftEar,
    rightEar,
    tailGroup,
    fringeLocks,
    woolSkirts,
    snortPuffs,
    barGroup,
    hungerFill,
    hungerMat,
    groomFill,
    groomMat,
    chaseBadge,
    tagSprite,
    tagMat,
    staticGroup,
    staticSparks,
    kelpGroup,
    kelpMistRing,
    braidGroup,
    braidBells,
    cloudGroup,
    cloudPuffs,
    mooRing,
    mooRingMat,
    sheenHex,
    glbCoatTint: def.glbCoatTint,
    glbProportion: def.glbProportion,
    puppetPhaseOffset: ((seed * 17) % 100) * 0.0041,
    glbPivot: null,
    glbInstance: null,
    fringeSpringPos: 0.08,
    fringeSpringVel: 0,
    fringeBrushImpulse: 0,
    lastGroomed: 0.08,
    lastX: def.farmHomeX,
    lastZ: def.farmHomeZ,
    lastElapsed: 0,
    lastTagKey: initialTagKey,
  };
}

/**
 * Attaches the photorealistic TRELLIS.2 wool-felt `highland-cow.glb` inside the cow's articulated container
 * using `SkeletonUtils.clone` with per-instance material cloning, natural Highland coat tinting,
 * forward `+Z` alignment, subtle proportion differences, and `Cow_Fringe_Brushable` binding.
 */
export function attachOptionalCowGlb(
  rig: HighlandCowRig,
  asset: LoadedGlbAsset,
  owned: { dispose(): void }[],
): void {
  if (rig.glbInstance) {
    rig.glbInstance.dispose();
    if (rig.glbPivot) rig.scaleGroup.remove(rig.glbPivot);
    rig.glbPivot = null;
    rig.glbInstance = null;
  }
  rig.bodyGroup.visible = false;
  for (const leg of rig.legs) leg.visible = false;
  const instance = instantiateDioramaGlb(asset, "highlandCow", owned, {
    sheenHex: rig.sheenHex,
    coatTintRgb: rig.glbCoatTint,
    cloneMaterials: true,
  });
  instance.root.name = "optional-hero-cow-glb";
  // `highland-cow.glb` faces local -X; rotating +PI/2 around Y aligns its snout and horns cleanly along +Z forward.
  instance.root.rotation.y = Math.PI * 0.5;
  const pivot = new THREE.Group();
  pivot.name = "optional-hero-cow-pivot";
  pivot.scale.set(rig.glbProportion[0], rig.glbProportion[1], rig.glbProportion[2]);
  pivot.add(instance.root);
  rig.scaleGroup.add(pivot);
  rig.glbPivot = pivot;
  rig.glbInstance = instance;
}

/**
 * Animates the needle-felted Highland cow rig using the hybrid signature cadence:
 * - Stepped ~12 Hz stop-motion puppet poses for trot bounce, legs, head tilts, ears, tail & GLB mixer
 * - Locked silky 60 fps spring-damped wool-fringe parting (`Cow_Fringe_Brushable` + 13 locks)
 *   with bristle impulse ripples & sunlit warm wool sheen glint!
 */
export function updateHighlandCowRig(
  rig: HighlandCowRig,
  def: CowDef,
  state: CowRenderState,
  cameraPos: THREE.Vector3,
  elapsed: number,
  owned: { dispose(): void }[],
  reducedMotion = false,
  renderTime = elapsed,
): void {
  const visible = state.state !== "lost" && state.state !== "departed";
  rig.root.visible = visible;
  if (!visible) return;

  const dt = Math.max(0, Math.min(0.1, renderTime - rig.lastElapsed));
  const movedDist = Math.hypot(state.x - rig.lastX, state.z - rig.lastZ);
  rig.lastX = state.x;
  rig.lastZ = state.z;
  rig.lastElapsed = renderTime;

  // Detect fresh brush contact to trigger a 60 fps micro-bristle parting ripple & warm golden wool sheen glint
  if (state.groomed > rig.lastGroomed + 0.01) {
    rig.fringeBrushImpulse = 1.0;
    rig.fringeSpringVel += 2.6;
  }
  rig.lastGroomed = state.groomed;

  // Step silky 60 fps spring-damped wool fringe parting (even when body is quantized at 12 Hz!)
  if (dt > 0) {
    const spring = stepDampedSpring(rig.fringeSpringPos, rig.fringeSpringVel, state.groomed, 88, 12.5, dt);
    rig.fringeSpringPos = Math.max(0, Math.min(1.18, spring.pos));
    rig.fringeSpringVel = spring.vel;
    rig.fringeBrushImpulse = Math.max(0, rig.fringeBrushImpulse - dt * 2.4);
  } else {
    // Immediate snap when QA frames a static snapshot with dt = 0
    rig.fringeSpringPos = state.groomed;
  }

  // Subtle sunlit warm sheen boost on the fringe & wool coat when freshly brushed
  const glintBoost = rig.fringeBrushImpulse * 0.14;
  rig.fringeMat.sheen = Math.min(1.0, 0.88 + glintBoost);
  rig.woolMat.sheen = Math.min(1.0, 0.85 + glintBoost * 0.65);

  // --- STEPPED STOP-MOTION PUPPET CADENCE (~12 Hz on twos, per-cow phase offset!) ---
  const motionScale = reducedMotion ? 0.35 : 1.0;
  const puppetT = quantizeStopMotion(elapsed, STOP_MOTION.cowHz, rig.puppetPhaseOffset);
  const steppedBob = quantizePhase(state.bobPhase, 2.6, rig.puppetPhaseOffset);
  const steppedYaw = quantizeAngle(state.yaw, 0.08);
  const steppedSnort = quantizeStopMotion(state.snortTimer, STOP_MOTION.cowHz, 0);

  // Determine active heritable weird lineage mutations strictly from table fields (never literal IDs!)
  const mutations = state.mutations ?? [];
  let hasStatic = false;
  let hasKelp = false;
  let hasBraid = false;
  let hasCloud = false;
  for (const m of mutations) {
    const mDef = MUTATIONS[m];
    if (mDef.zapRadius > 0) hasStatic = true;
    if (mDef.magnetRadius > 0) hasKelp = true;
    if (mDef.fairMultiplier >= 1.45) hasBraid = true;
    if (mDef.hoverHeight > 0 || mDef.groundHazardImmune) hasCloud = true;
  }

  // Ground cleanly onto the sculpted miniature coastal terrain heightfield (`terrainHeight`)!
  const groundY = terrainHeight(state.x, state.z);
  const stepBounce = Math.abs(Math.sin(steppedBob)) * 0.062 * motionScale;
  const happyHop = state.happyTimer > 0 ? Math.abs(Math.sin(puppetT * 11)) * 0.095 * motionScale : 0;
  const cloudFloat = (state.hoverY ?? 0) + (hasCloud ? Math.sin(renderTime * 3.2 + state.x) * 0.075 * motionScale : 0);
  const liftY = stepBounce + happyHop + cloudFloat;
  rig.root.position.set(state.x, groundY + liftY, state.z);
  rig.root.rotation.y = steppedYaw;
  rig.contactShadow.position.y = Math.max(0.025, 0.035 - liftY);
  const shadowShrink = Math.max(0.52, 1 - liftY * 0.42);
  rig.contactShadow.scale.set(shadowShrink, shadowShrink, 1);

  // Skyward horn-tilt during Synchronized Herd Moo Shockwave (visible on BOTH GLB and procedural cows!)
  const mooTimer = state.mooChorusTimer ?? 0;
  const steppedMoo = quantizeStopMotion(mooTimer, STOP_MOTION.cowHz, 0);
  rig.scaleGroup.rotation.x = steppedMoo > 0 ? -0.22 * Math.min(1, steppedMoo * 1.4) : 0;

  if (mooTimer > 0) {
    const t = Math.min(1, (1.15 - mooTimer) / 1.15);
    rig.mooRing.visible = true;
    rig.mooRing.position.y = 1.65 + t * 0.65;
    rig.mooRing.scale.setScalar(0.85 + t * 1.85);
    rig.mooRingMat.opacity = Math.max(0, (1 - t) * 0.82);
  } else {
    rig.mooRing.visible = false;
  }

  // Animate the 4 heritable weird visual mutations smoothly at 60 fps!
  rig.staticGroup.visible = hasStatic;
  if (hasStatic) {
    const zapFlare = (state.staticChargeTimer ?? 0) > 0 ? 1.32 : 1.0;
    rig.staticGroup.rotation.y = renderTime * 2.1 * zapFlare;
    for (let i = 0; i < rig.staticSparks.length; i++) {
      const sp = rig.staticSparks[i]!;
      const ang = renderTime * (3.8 * zapFlare) + i * ((Math.PI * 2) / rig.staticSparks.length);
      const rad = 0.56 + Math.sin(renderTime * 8 + i * 2) * 0.06;
      sp.position.set(Math.cos(ang) * rad, 0.74 + Math.sin(ang * 2.3) * 0.14, -0.04 + Math.sin(ang) * rad);
      sp.rotation.set(renderTime * 4 + i, renderTime * 3.2, 0);
      sp.scale.setScalar(zapFlare * (0.82 + Math.sin(renderTime * 12 + i) * 0.22));
    }
  }

  rig.kelpGroup.visible = hasKelp;
  if (hasKelp) {
    rig.kelpMistRing.rotation.z = renderTime * 0.9;
    const pulse = 0.97 + Math.sin(renderTime * 2.4 + state.z) * 0.06;
    rig.kelpMistRing.scale.setScalar(pulse);
  }

  rig.braidGroup.visible = hasBraid;
  if (hasBraid) {
    for (let i = 0; i < rig.braidBells.length; i++) {
      const bell = rig.braidBells[i]!;
      bell.rotation.z = Math.sin(renderTime * 4.4 + i * 1.3 + state.x) * 0.22 * motionScale;
    }
  }

  rig.cloudGroup.visible = hasCloud;
  if (hasCloud) {
    for (let i = 0; i < rig.cloudPuffs.length; i++) {
      const cp = rig.cloudPuffs[i]!;
      cp.position.y = -0.055 + Math.sin(renderTime * 3.6 + i * 1.4) * 0.036 * motionScale;
      const puffS = 1 + Math.cos(renderTime * 2.7 + i) * 0.07;
      cp.scale.set(1.22 * puffS, 0.58 * puffS, 1.22 * puffS);
    }
  }

  const part = rig.fringeSpringPos;
  const bristleRipple = rig.fringeBrushImpulse * Math.sin(renderTime * 26 + state.x) * 0.11 * motionScale;

  // Drive incoming rigged TRELLIS.2 + Blender 5.2.1 GLB animations (stepped at 12 Hz) + 60 fps `Cow_Fringe_Brushable`!
  if (rig.glbInstance) {
    const clip =
      state.snortTimer > 0.05
        ? "brush"
        : state.state === "chasing"
          ? "charge"
          : movedDist > 0.008
            ? "walk"
            : "idle";
    rig.glbInstance.playClip(clip, clip === "charge" ? 1.35 : 1.0);
    rig.glbInstance.updateStepped(dt, STOP_MOTION.cowHz);

    if (rig.glbPivot) {
      // Tactile 12 Hz stop-motion puppet sway, grazing nod, and charge lean for the photorealistic wool-felt GLB
      const trotRoll = Math.sin(steppedBob) * 0.052 * motionScale;
      const snortTilt = steppedSnort > 0 ? -Math.sin((steppedSnort / 0.85) * Math.PI) * 0.11 : 0;
      const chasePitch = state.state === "chasing" ? 0.14 : 0;
      const idleBreath = Math.sin(puppetT * 1.6 + state.x) * 0.018 * motionScale;
      rig.glbPivot.rotation.set(chasePitch + snortTilt + idleBreath, 0, trotRoll + quantizeAngle(state.headTilt * 0.35, 0.03));
    }

    if (rig.glbInstance.fringeNode) {
      // Silky 60 fps spring-damped parting + coastal sea-breeze micro-flutter on `Cow_Fringe_Brushable`
      const breeze = Math.sin(renderTime * 2.8 + state.x) * (0.065 - Math.min(1, part) * 0.025) * motionScale;
      rig.glbInstance.fringeNode.rotation.set(
        rig.glbInstance.fringeBaseRot.x - part * 0.68 - rig.fringeBrushImpulse * 0.14,
        rig.glbInstance.fringeBaseRot.y + bristleRipple * 0.4,
        rig.glbInstance.fringeBaseRot.z + breeze + bristleRipple,
      );
      rig.glbInstance.fringeNode.position.set(
        rig.glbInstance.fringeBasePos.x,
        rig.glbInstance.fringeBasePos.y + part * 0.085 + rig.fringeBrushImpulse * 0.025,
        rig.glbInstance.fringeBasePos.z - part * 0.05,
      );
    }
  } else {
    // 12 Hz Stepped Stop-Motion procedural puppet body/leg/head/ear/tail poses
    const stride = Math.sin(steppedBob) * 0.44 * motionScale;
    rig.legs[0]!.rotation.x = stride;
    rig.legs[1]!.rotation.x = -stride;
    rig.legs[2]!.rotation.x = -stride;
    rig.legs[3]!.rotation.x = stride;

    const snortPitch = steppedSnort > 0 ? -Math.sin((steppedSnort / 0.85) * Math.PI) * 0.34 : 0;
    const mooLift = steppedMoo > 0 ? -0.55 * Math.min(1, steppedMoo * 1.4) : 0;
    const chaseLower = state.state === "chasing" ? 0.28 : 0;
    rig.headGroup.rotation.x = snortPitch + mooLift + chaseLower + Math.sin(puppetT * 1.45 + state.x) * 0.04 * motionScale;
    rig.headGroup.rotation.z = quantizeAngle(state.headTilt, 0.05);

    const earPerk = steppedSnort > 0 ? 0.24 : 0;
    rig.leftEar.rotation.z = -0.18 + earPerk + Math.sin(puppetT * 3.1 + state.z) * 0.09 * motionScale;
    rig.rightEar.rotation.z = 0.18 - earPerk - Math.sin(puppetT * 2.7 + state.x) * 0.09 * motionScale;
    const tailSpeed = 2.6 + (state.friendliness / 100) * 5.2;
    rig.tailGroup.rotation.z = Math.sin(puppetT * tailSpeed) * (0.2 + (state.friendliness / 100) * 0.28) * motionScale;

    // HYPER-CLOSE 60 FPS WOOL-FRINGE PARTING: silky spring-damped separation + continuous breeze micro-flutter!
    for (const lock of rig.fringeLocks) {
      const breeze = Math.sin(renderTime * 3.0 + lock.phase) * (0.095 - Math.min(1, part) * 0.032) * motionScale;
      const microFlutter = Math.cos(renderTime * 6.4 + lock.phase * 1.7) * 0.022 * motionScale;
      const sideDir = lock.side === 0 ? (lock.phase > 3.0 ? 0.58 : -0.58) : lock.side;
      const brushSpread = rig.fringeBrushImpulse * 0.055 * sideDir;
      lock.mesh.position.x = lock.baseX + sideDir * part * 0.17 + brushSpread;
      lock.mesh.position.y = lock.baseY + part * 0.098 + rig.fringeBrushImpulse * 0.028;
      lock.mesh.rotation.z = lock.baseRotZ + sideDir * part * 0.86 + breeze + microFlutter + bristleRipple * sideDir;
      lock.mesh.rotation.x = lock.baseRotX + part * 0.34 + rig.fringeBrushImpulse * 0.14;
    }

    // Flank wool skirts sway on the 12 Hz puppet beat
    for (let i = 0; i < rig.woolSkirts.length; i++) {
      const s = rig.woolSkirts[i]!;
      const side = i < 5 ? -1 : 1;
      s.rotation.z = side * (0.16 - Math.min(1, part) * 0.06) + Math.sin(steppedBob + i * 0.8) * 0.06 * motionScale;
    }

    // Snort steam puffs drift smoothly at 60 fps!
    for (let i = 0; i < rig.snortPuffs.length; i++) {
      const puff = rig.snortPuffs[i]!;
      if (state.snortTimer > 0.05) {
        const t = 1 - state.snortTimer / 0.85;
        const side = i === 0 ? -1 : 1;
        puff.visible = true;
        puff.position.set(side * (0.14 + t * 0.26), -0.1 + t * 0.18, 0.56 + t * 0.42);
        puff.scale.setScalar(0.6 + Math.sin(t * Math.PI) * 0.9);
      } else {
        puff.visible = false;
      }
    }
  }

  // Update overhead billboard bars & live Fair Value tag
  rig.barGroup.lookAt(cameraPos);
  const hFrac = Math.max(0.02, state.hunger / 100);
  rig.hungerFill.scale.x = hFrac;
  rig.hungerFill.position.x = -0.56 * (1 - hFrac);
  rig.hungerMat.color.setHex(state.hunger < 32 ? PALETTE.telegraphRedHex : state.hunger < 58 ? 0xd9a745 : 0x76b85a);

  const gFrac = Math.max(0.04, state.groomed);
  rig.groomFill.scale.x = gFrac;
  rig.groomFill.position.x = -0.56 * (1 - gFrac);
  rig.groomMat.color.setHex(state.groomed >= 0.75 ? PALETTE.goldenBellHex : 0xc68a46);

  rig.chaseBadge.visible = state.state === "chasing";
  if (rig.chaseBadge.visible) rig.chaseBadge.rotation.y = elapsed * 5;

  const pct = Math.round(state.groomed * 100);
  const grade = coatGradeOf(state.groomed);
  const mutStr =
    mutations.length === 0
      ? ""
      : mutations.length === 1
        ? MUTATIONS[mutations[0]!].shortTag
        : `${MUTATIONS[mutations[0]!].shortTag}+${mutations.length - 1}`;
  const displayName = state.displayName ?? def.name;
  const tagKey = `${displayName}|G${def.generation}|£${state.fairValue}|${pct}|${grade}|${mutStr}`;
  if (tagKey !== rig.lastTagKey) {
    rig.lastTagKey = tagKey;
    const oldMap = rig.tagMat.map;
    const topLine = mutStr ? `${displayName} [${mutStr}]` : `${displayName} · Gen ${def.generation}`;
    const nextMap = createTagTexture(
      topLine,
      `£${state.fairValue} · ${grade} (${pct}%)`,
      "rgba(32,26,22,0.88)",
      mutStr ? "#7ce8c3" : state.groomed >= 0.7 ? "#e2be58" : "#b89566",
    );
    owned.push(nextMap);
    rig.tagMat.map = nextMap;
    rig.tagMat.needsUpdate = true;
    oldMap?.dispose();
  }
}
