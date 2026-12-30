import * as THREE from "three";
import { coatGradeOf, type CowDef, type HornStyle } from "../content/cows.ts";
import { glamourTierOf, type GlamourTier } from "../content/glamour.ts";
import { PALETTE } from "../content/palette.ts";
import { MUTATIONS, type MutationKind } from "../content/weird.ts";
import { terrainHeight } from "../world/terrain.ts";
import { buildHighlandHairCoat, type HighlandHairCoatHandle } from "./hair-coat.ts";
import {
  applyWoolFresnelRim,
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
  createTartanFabricTexture,
  createTeacupPatternTexture,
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
  /** Lifelike layered shaggy Highland hair-card coat with GPU wind sway & parting eye-bangs! */
  readonly hairCoat: HighlandHairCoatHandle;
  /** Visual weird lineage mutation ornament groups (mounted on `scaleGroup` so they shine on procedural AND GLB cows!). */
  readonly staticGroup: THREE.Group;
  readonly staticSparks: readonly THREE.Mesh[];
  readonly staticBolts: readonly THREE.Mesh[];
  readonly staticCloud: THREE.Group;
  readonly kelpGroup: THREE.Group;
  readonly kelpFronds: readonly THREE.Mesh[];
  readonly kelpMistRing: THREE.Mesh;
  readonly braidGroup: THREE.Group;
  readonly braidTiara: THREE.Group;
  readonly tartanHalo: THREE.Mesh;
  readonly braidBells: readonly THREE.Mesh[];
  readonly cloudGroup: THREE.Group;
  readonly cloudPuffs: readonly THREE.Mesh[];
  readonly peakFluffOrbitGroup: THREE.Group;
  readonly peakOrbitItems: readonly THREE.Group[];
  readonly shadesGroup: THREE.Group;
  readonly crownGroup: THREE.Group;
  readonly runwayRing: THREE.Mesh;
  readonly runwayRingMat: THREE.MeshBasicMaterial;
  readonly bandana: THREE.Mesh;
  crownBaseY: number;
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
  fluffBouncePos: number;
  fluffBounceVel: number;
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
  readonly puffScale?: number;
  readonly glamourTier?: GlamourTier;
  readonly generation?: 1 | 2 | 3;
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
    const ringRipple = 1 + Math.sin(t * Math.PI * 8) * 0.025 * (1 - t);
    // Blunt friendly rounded plush horn taper (never sharp spiky tips!)
    const radiusScale = Math.max(0.42, (1 - t * 0.48) * Math.sqrt(Math.max(0.08, 1 - t * t * 0.55)) * ringRipple);
    const tipBlend = t < 0.42 ? 0 : (t - 0.42) / 0.58;
    const ringShade = 0.5 + 0.5 * Math.sin(t * Math.PI * 9);
    col.copy(ivory).lerp(bandWarm, ringShade * 0.22 * (1 - tipBlend)).lerp(tip, tipBlend * 0.55);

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

  // Tactile photorealistic needle-felted wool `MeshPhysicalMaterial` (normal-mapped micro-fuzz + velvety sheen + backlit Fresnel rim!)
  const woolMat = keep(
    new THREE.MeshPhysicalMaterial({
      map: woolTex,
      normalMap: woolNormalTex,
      normalScale: new THREE.Vector2(0.95, 0.95),
      bumpMap: bumpTex,
      bumpScale: 0.055,
      roughness: 0.96,
      metalness: 0.0,
      sheen: 1.0,
      sheenRoughness: 0.72,
      sheenColor,
    }),
  );
  applyWoolFresnelRim(woolMat, sheenHex, 0.58, 2.15);
  const fringeMat = keep(
    new THREE.MeshPhysicalMaterial({
      map: accentTex,
      normalMap: woolNormalTex,
      normalScale: new THREE.Vector2(0.96, 0.96),
      bumpMap: bumpTex,
      bumpScale: 0.058,
      roughness: 0.95,
      metalness: 0.0,
      sheen: 1.0,
      sheenRoughness: 0.7,
      sheenColor: sheenColor.clone().lerp(new THREE.Color(0xfff4da), 0.32),
    }),
  );
  applyWoolFresnelRim(fringeMat, sheenHex, 0.64, 2.05);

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

  // Cute plush glossy button eyes (NO staring white googly ring!): deep warm espresso base + chestnut iris + dual catchlights!
  const eyeBaseMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: 0x1a0d08,
      roughness: 0.04,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
    }),
  );
  const irisMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: 0x62371d,
      roughness: 0.05,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
    }),
  );
  const pupilMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: 0x0b0604,
      roughness: 0.04,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.015,
    }),
  );
  const catchlightMat = keep(new THREE.MeshBasicMaterial({ color: 0xfffcf5 }));
  const lidRimMat = keep(new THREE.MeshStandardMaterial({ color: 0x4b2a19, roughness: 0.92, metalness: 0 }));
  const blushMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: 0xe58a8a,
      roughness: 0.92,
      metalness: 0.0,
      sheen: 0.5,
      transparent: true,
      opacity: 0.58,
    }),
  );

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

  // Soft rounded smiling button crease on muzzle
  const smileCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.075, -0.185, 0.475),
    new THREE.Vector3(0, -0.215, 0.495),
    new THREE.Vector3(0.075, -0.185, 0.475),
  ]);
  const mouthCrease = new THREE.Mesh(keep(new THREE.TubeGeometry(smileCurve, 10, 0.012, 6, false)), nostrilMat);
  headGroup.add(mouthCrease);

  const nostrilGeo = keep(new THREE.SphereGeometry(0.032, 8, 7));
  for (const side of [-1, 1]) {
    const nos = new THREE.Mesh(nostrilGeo, nostrilMat);
    nos.position.set(side * 0.088, -0.115, 0.495);
    nos.scale.set(1.18, 0.72, 0.65);
    nos.rotation.z = side * 0.24;
    headGroup.add(nos);
  }

  // Friendly plush button eyes (NO white googly ring!) + rosy cheek blush ovals!
  const eyeGeo = keep(new THREE.SphereGeometry(0.082, 16, 12));
  const lidGeo = keep(new THREE.TorusGeometry(0.084, 0.011, 6, 16, Math.PI));
  const irisGeo = keep(new THREE.SphereGeometry(0.068, 14, 10));
  const pupilGeo = keep(new THREE.SphereGeometry(0.052, 12, 10));
  const glintGeo = keep(new THREE.SphereGeometry(0.022, 7, 7));
  const subGlintGeo = keep(new THREE.SphereGeometry(0.011, 6, 6));
  const blushGeo = keep(new THREE.SphereGeometry(0.065, 10, 8));
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeBaseMat);
    eye.position.set(side * 0.168, 0.052, 0.312);
    const lid = new THREE.Mesh(lidGeo, lidRimMat);
    lid.position.set(side * 0.168, 0.06, 0.318);
    lid.rotation.y = side * 0.22;
    const iris = new THREE.Mesh(irisGeo, irisMat);
    iris.position.set(side * 0.168, 0.04, 0.342);
    const pupil = new THREE.Mesh(pupilGeo, pupilMat);
    pupil.position.set(side * 0.168, 0.048, 0.362);
    const glint = new THREE.Mesh(glintGeo, catchlightMat);
    glint.position.set(side * 0.15, 0.078, 0.398);
    const subGlint = new THREE.Mesh(subGlintGeo, catchlightMat);
    subGlint.position.set(side * 0.188, 0.028, 0.394);
    const blush = new THREE.Mesh(blushGeo, blushMat);
    blush.position.set(side * 0.245, -0.055, 0.275);
    blush.scale.set(1.25, 0.65, 0.45);
    headGroup.add(eye, lid, iris, pupil, glint, subGlint, blush);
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

  // Clean, compact world-space overhead tag (clears crowns & mutation halos without clipping chapter banner!)
  const barGroup = new THREE.Group();
  barGroup.position.set(0, 1.66 * def.scale + 0.22, 0);
  root.add(barGroup);

  const barBgGeo = keep(new THREE.PlaneGeometry(0.92, 0.085));
  const barBgMat = keep(new THREE.MeshBasicMaterial({ color: 0x1b201e, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }));
  const hungerBg = new THREE.Mesh(barBgGeo, barBgMat);
  hungerBg.position.set(0, 0.055, 0);
  const groomBg = new THREE.Mesh(barBgGeo, barBgMat);
  groomBg.position.set(0, -0.045, 0);
  barGroup.add(hungerBg, groomBg);

  const fillGeo = keep(new THREE.PlaneGeometry(0.86, 0.055));
  const hungerMat = keep(new THREE.MeshBasicMaterial({ color: 0x7ab85a, side: THREE.DoubleSide, transparent: true }));
  const hungerFill = new THREE.Mesh(fillGeo, hungerMat);
  hungerFill.position.set(0, 0.055, 0.005);

  const groomMat = keep(new THREE.MeshBasicMaterial({ color: 0xe2b651, side: THREE.DoubleSide, transparent: true }));
  const groomFill = new THREE.Mesh(fillGeo, groomMat);
  groomFill.position.set(0, -0.045, 0.005);
  barGroup.add(hungerFill, groomFill);

  const badgeGeo = keep(new THREE.OctahedronGeometry(0.11, 0));
  const badgeMat = keep(new THREE.MeshBasicMaterial({ color: PALETTE.telegraphRedHex }));
  const chaseBadge = new THREE.Mesh(badgeGeo, badgeMat);
  chaseBadge.position.set(0, 0.54, 0);
  chaseBadge.visible = false;
  barGroup.add(chaseBadge);

  const initialTagKey = `${def.name}|G${def.generation}|£${def.baseValue}`;
  const tagTex = keep(
    createTagTexture(`${def.name} · Gen ${def.generation}`, `£${def.baseValue}`, "rgba(32,26,22,0.88)", "#c9a66b"),
  );
  const tagMat = keep(new THREE.SpriteMaterial({ map: tagTex, transparent: true }));
  const tagSprite = new THREE.Sprite(tagMat);
  tagSprite.position.set(0, 0.28, 0);
  tagSprite.scale.set(1.2, 0.31, 1);
  barGroup.add(tagSprite);

  // --- LIFELIKE LAYERED SHAGGY HIGHLAND HAIR COAT (outer plush wool shell + GPU wind sway & parting eye-bangs!) ---
  const hairCoat = buildHighlandHairCoat(def.coatHex, def.woolAccentHex, seed, owned, 1.0);
  scaleGroup.add(hairCoat.group);

  // --- FOUR HERITABLE WEIRD LINEAGE MUTATION VISUAL ORNAMENTS (tactile wool-felt / matte organic PBR on scaleGroup!) ---
  // 1. Static Puffball Coat: LEVITATING MULTI-LOBE WOOL-THUNDERCLOUD + crackling zigzag felt-lightning arcs!
  const staticGroup = new THREE.Group();
  staticGroup.visible = false;
  const thunderCloudMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: 0x5c7188,
      normalMap: woolNormalTex,
      normalScale: new THREE.Vector2(0.95, 0.95),
      bumpMap: bumpTex,
      bumpScale: 0.06,
      emissive: 0x1d2d42,
      emissiveIntensity: 0.25,
      roughness: 0.96,
      metalness: 0.0,
      sheen: 0.95,
      sheenRoughness: 0.78,
      sheenColor: new THREE.Color(0xc2dfff),
    }),
  );
  applyWoolFresnelRim(thunderCloudMat, 0x9bd2ff, 0.72, 2.0);
  const staticCloud = new THREE.Group();
  staticCloud.position.set(0, 1.84, 0.04);
  staticCloud.scale.setScalar(0.76);
  const tcPuffGeo = keep(new THREE.IcosahedronGeometry(0.24, 1));
  const tcCoords: readonly [number, number, number, number, number, number][] = [
    [0, 0.06, 0, 1.45, 0.92, 1.15],
    [-0.28, -0.02, 0.04, 1.05, 0.78, 0.95],
    [0.28, -0.01, -0.02, 1.08, 0.82, 0.92],
    [-0.14, 0.14, -0.1, 0.95, 0.82, 0.88],
    [0.16, 0.12, 0.1, 0.92, 0.78, 0.9],
  ];
  for (const [cx, cy, cz, sx, sy, sz] of tcCoords) {
    const lobe = new THREE.Mesh(tcPuffGeo, thunderCloudMat);
    lobe.position.set(cx, cy, cz);
    lobe.scale.set(sx, sy, sz);
    lobe.castShadow = true;
    staticCloud.add(lobe);
  }
  staticGroup.add(staticCloud);

  // Crackling zigzag felt-lightning arcs hanging from the thundercloud!
  const boltMat = keep(
    new THREE.MeshBasicMaterial({
      color: 0xffe46b,
    }),
  );
  const staticBolts: THREE.Mesh[] = [];
  for (let b = 0; b < 3; b++) {
    const bx = (b - 1) * 0.22;
    const boltCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(bx, 1.84, 0.08),
      new THREE.Vector3(bx + 0.08, 1.66, 0.12),
      new THREE.Vector3(bx - 0.06, 1.5, 0.05),
      new THREE.Vector3(bx + 0.04, 1.32, 0.08),
    ]);
    const boltGeo = keep(new THREE.TubeGeometry(boltCurve, 6, 0.022, 5, false));
    const bolt = new THREE.Mesh(boltGeo, boltMat);
    staticGroup.add(bolt);
    staticBolts.push(bolt);
  }
  const staticSparkGeo = keep(new THREE.IcosahedronGeometry(0.055, 0));
  const staticSparkMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: 0xfff0a0,
      emissive: 0xdba028,
      emissiveIntensity: 0.55,
      roughness: 0.8,
      metalness: 0.0,
      sheen: 0.9,
      sheenColor: new THREE.Color(0xffffff),
    }),
  );
  const staticSparks: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) {
    const sp = new THREE.Mesh(staticSparkGeo, staticSparkMat);
    staticGroup.add(sp);
    staticSparks.push(sp);
  }
  scaleGroup.add(staticGroup);

  // 2. Kelp-Crowned Mystic: GLOWING UNDERWATER-SWAYING KELP-ANTLER CROWNS + luminous sea-glass spores!
  const kelpGroup = new THREE.Group();
  kelpGroup.visible = false;
  const kelpMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: 0x3e8e62,
      normalMap: woolNormalTex,
      normalScale: new THREE.Vector2(0.82, 0.82),
      bumpMap: bumpTex,
      bumpScale: 0.038,
      emissive: 0x1ea87a,
      emissiveIntensity: 0.42,
      roughness: 0.82,
      metalness: 0.0,
      sheen: 0.88,
      sheenRoughness: 0.72,
      sheenColor: new THREE.Color(0x9ef7cf),
    }),
  );
  applyWoolFresnelRim(kelpMat, 0x6ef7c8, 0.72, 2.0);
  const kelpPearlMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: 0xcfffe8,
      emissive: 0x45e6aa,
      emissiveIntensity: 0.78,
      roughness: 0.25,
      metalness: 0.0,
      clearcoat: 0.65,
      clearcoatRoughness: 0.18,
    }),
  );
  const kelpCrownBand = new THREE.Mesh(keep(new THREE.TorusGeometry(0.26, 0.042, 8, 22)), kelpMat);
  kelpCrownBand.rotation.x = Math.PI * 0.5;
  kelpCrownBand.position.set(0, 1.24, 0.56);
  kelpCrownBand.castShadow = true;
  kelpGroup.add(kelpCrownBand);

  const kelpFrondGeo = createCurvedKelpFrondGeometry(0.54, owned);
  const kelpFronds: THREE.Mesh[] = [];
  const kelpTipPearlGeo = keep(new THREE.SphereGeometry(0.048, 10, 8));
  for (let i = 0; i < 6; i++) {
    const side = i < 3 ? -1 : 1;
    const tier = i % 3;
    const frond = new THREE.Mesh(kelpFrondGeo, kelpMat);
    frond.position.set(side * (0.16 + tier * 0.085), 1.22, 0.54 + (tier === 1 ? 0.06 : -0.04));
    frond.rotation.set(0.18 - tier * 0.08, side * 0.25, side * (-0.3 - tier * 0.24));
    frond.scale.setScalar(0.8 + tier * 0.16);
    frond.castShadow = true;
    const spore = new THREE.Mesh(kelpTipPearlGeo, kelpPearlMat);
    spore.position.set(0.015, 0.54, 0.01);
    frond.add(spore);
    kelpGroup.add(frond);
    kelpFronds.push(frond);
  }
  const pearl = new THREE.Mesh(keep(new THREE.SphereGeometry(0.06, 12, 10)), kelpPearlMat);
  pearl.position.set(0, 1.29, 0.78);
  kelpGroup.add(pearl);
  const kelpMistRing = new THREE.Mesh(
    keep(new THREE.TorusGeometry(0.95, 0.065, 8, 28)),
    keep(
      new THREE.MeshPhysicalMaterial({
        color: 0x7df0c4,
        emissive: 0x2da67b,
        emissiveIntensity: 0.32,
        roughness: 0.9,
        metalness: 0.0,
        sheen: 0.85,
        sheenColor: new THREE.Color(0xcfffe8),
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      }),
    ),
  );
  kelpMistRing.rotation.x = Math.PI * 0.5;
  kelpMistRing.position.set(0, 0.12, 0.02);
  kelpGroup.add(kelpMistRing);
  scaleGroup.add(kelpGroup);

  // 3. Braided Show-Bangs & Spinning Miniature Tartan Halo!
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
      sheen: 0.94,
      sheenRoughness: 0.78,
      sheenColor: new THREE.Color(0xffe8b4),
    }),
  );
  const tartanHaloTex = keep(createTartanFabricTexture(seed + 303));
  const tartanHaloMat = keep(
    new THREE.MeshPhysicalMaterial({
      map: tartanHaloTex,
      roughness: 0.92,
      metalness: 0.0,
      sheen: 0.95,
      sheenRoughness: 0.76,
      sheenColor: new THREE.Color(0xffe8be),
    }),
  );
  applyWoolFresnelRim(tartanHaloMat, 0xe8b866, 0.5, 2.2);
  const tartanHalo = new THREE.Mesh(keep(new THREE.TorusGeometry(0.28, 0.046, 10, 26)), tartanHaloMat);
  tartanHalo.rotation.x = Math.PI * 0.5 - 0.18;
  tartanHalo.position.set(0, 1.56, -0.06);
  tartanHalo.castShadow = true;
  braidGroup.add(tartanHalo);

  const bellMat = keep(
    new THREE.MeshStandardMaterial({
      color: 0xdcb456,
      normalMap: hornNormalTex,
      normalScale: new THREE.Vector2(0.65, 0.65),
      emissive: 0x4a340a,
      emissiveIntensity: 0.2,
      roughness: 0.38,
      metalness: 0.82,
    }),
  );
  const braidTiara = new THREE.Group();
  const braidArch = new THREE.Mesh(keep(new THREE.TorusGeometry(0.28, 0.036, 8, 20, Math.PI)), braidMat);
  braidArch.position.set(0, 1.24, 0.56);
  braidArch.castShadow = true;
  braidTiara.add(braidArch);
  const plaitBeadGeo = keep(new THREE.SphereGeometry(0.044, 8, 7));
  for (let i = 0; i < 5; i++) {
    const t = (i + 0.5) / 5;
    const ang = t * Math.PI;
    const bead = new THREE.Mesh(plaitBeadGeo, braidMat);
    bead.position.set(Math.cos(ang) * 0.28, 1.24 + Math.sin(ang) * 0.28, 0.57);
    bead.scale.set(1.18, 0.88, 0.95);
    braidTiara.add(bead);
  }
  braidGroup.add(braidTiara);
  const bellGeo = keep(new THREE.ConeGeometry(0.046, 0.088, 10));
  const clapperGeo = keep(new THREE.SphereGeometry(0.018, 7, 6));
  const braidBells: THREE.Mesh[] = [];
  for (const bx of [-0.22, 0, 0.22]) {
    const b = new THREE.Mesh(bellGeo, bellMat);
    b.position.set(bx, 1.27 - Math.abs(bx) * 0.14, 0.68);
    b.castShadow = true;
    const clapper = new THREE.Mesh(clapperGeo, bellMat);
    clapper.position.set(0, -0.045, 0);
    b.add(clapper);
    braidGroup.add(b);
    braidBells.push(b);
  }
  scaleGroup.add(braidGroup);

  // 4. Cloud-Fluff Levitator: 5 lush multi-lobe hand-carded unbleached Scottish wool-felt cumulus clouds!
  const cloudGroup = new THREE.Group();
  cloudGroup.visible = false;
  const cloudMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: 0xf7efe2,
      normalMap: woolNormalTex,
      normalScale: new THREE.Vector2(0.92, 0.92),
      bumpMap: bumpTex,
      bumpScale: 0.055,
      roughness: 0.96,
      metalness: 0.0,
      sheen: 1.0,
      sheenRoughness: 0.78,
      sheenColor: new THREE.Color(0xfff9ee),
    }),
  );
  applyWoolFresnelRim(cloudMat, 0xfff3da, 0.66, 2.0);
  const cloudPuffGeo = keep(new THREE.IcosahedronGeometry(0.24, 1));
  const cloudLobeGeo = keep(new THREE.IcosahedronGeometry(0.16, 1));
  const cloudPuffs: THREE.Mesh[] = [];
  const cloudCoords: readonly [number, number, number][] = [
    [-0.34, -0.02, 0.34],
    [0.34, -0.02, 0.34],
    [-0.32, -0.03, -0.34],
    [0.32, -0.03, -0.34],
    [0.0, -0.05, 0.0],
  ];
  for (let i = 0; i < cloudCoords.length; i++) {
    const [cx, cy, cz] = cloudCoords[i]!;
    const cp = new THREE.Mesh(cloudPuffGeo, cloudMat);
    cp.position.set(cx, cy, cz);
    cp.scale.set(1.26, 0.78, 1.26);
    cp.receiveShadow = true;
    const lobeA = new THREE.Mesh(cloudLobeGeo, cloudMat);
    lobeA.position.set(0.14 * (i % 2 === 0 ? 1 : -1), 0.08, 0.1);
    lobeA.scale.set(1.15, 0.92, 1.08);
    const lobeB = new THREE.Mesh(cloudLobeGeo, cloudMat);
    lobeB.position.set(-0.13 * (i % 2 === 0 ? 1 : -1), 0.06, -0.1);
    lobeB.scale.set(1.02, 0.88, 1.15);
    cp.add(lobeA, lobeB);
    cloudGroup.add(cp);
    cloudPuffs.push(cp);
  }
  scaleGroup.add(cloudGroup);

  // 5. Peak-Fluff Orbiting Miniature Surreal Props (teacup, turnip & bagpipe-reed when groomed >= 0.85!)
  const peakFluffOrbitGroup = new THREE.Group();
  peakFluffOrbitGroup.visible = false;
  const peakOrbitItems: THREE.Group[] = [];

  // 5a. Miniature pastel-blue felt teacup & saucer
  const teacupGrp = new THREE.Group();
  const teacupTex = keep(createTeacupPatternTexture());
  const teacupMat = keep(
    new THREE.MeshPhysicalMaterial({ map: teacupTex, roughness: 0.92, metalness: 0, sheen: 0.9, sheenColor: new THREE.Color(0xffffff) }),
  );
  const saucer = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.15, 0.11, 0.032, 12)), teacupMat);
  const cup = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.095, 0.072, 0.125, 12)), teacupMat);
  cup.position.y = 0.078;
  const handle = new THREE.Mesh(keep(new THREE.TorusGeometry(0.042, 0.012, 6, 12, Math.PI * 1.3)), teacupMat);
  handle.position.set(0.092, 0.08, 0);
  handle.rotation.z = -Math.PI * 0.65;
  const teaSteam = new THREE.Mesh(keep(new THREE.IcosahedronGeometry(0.045, 1)), cloudMat);
  teaSteam.position.set(0, 0.19, 0);
  teacupGrp.add(saucer, cup, handle, teaSteam);
  peakFluffOrbitGroup.add(teacupGrp);
  peakOrbitItems.push(teacupGrp);

  // 5b. Miniature purple-top felt turnip
  const turnipGrp = new THREE.Group();
  const turnipBaseMat = keep(new THREE.MeshPhysicalMaterial({ color: 0xf4ebd2, roughness: 0.94, sheen: 0.9, sheenColor: new THREE.Color(0xffffff) }));
  const turnipTopMat = keep(new THREE.MeshPhysicalMaterial({ color: 0x8f4e94, roughness: 0.92, sheen: 0.92, sheenColor: new THREE.Color(0xecc2f0) }));
  const turnipLeafMat = keep(new THREE.MeshPhysicalMaterial({ color: 0x4f9148, roughness: 0.94, sheen: 0.85 }));
  const bulb = new THREE.Mesh(keep(new THREE.SphereGeometry(0.095, 10, 8)), turnipBaseMat);
  bulb.scale.set(1, 0.92, 1);
  const crownCap = new THREE.Mesh(keep(new THREE.SphereGeometry(0.088, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55)), turnipTopMat);
  crownCap.position.y = 0.018;
  turnipGrp.add(bulb, crownCap);
  for (let l = 0; l < 3; l++) {
    const la = (l / 3) * Math.PI * 2;
    const leaf = new THREE.Mesh(keep(new THREE.ConeGeometry(0.032, 0.14, 5)), turnipLeafMat);
    leaf.position.set(Math.cos(la) * 0.025, 0.135, Math.sin(la) * 0.025);
    leaf.rotation.set(Math.sin(la) * 0.45, 0, -Math.cos(la) * 0.45);
    turnipGrp.add(leaf);
  }
  peakFluffOrbitGroup.add(turnipGrp);
  peakOrbitItems.push(turnipGrp);

  // 5c. Miniature tartan bagpipe-reed
  const bagpipeGrp = new THREE.Group();
  const bag = new THREE.Mesh(keep(new THREE.SphereGeometry(0.095, 10, 8)), tartanHaloMat);
  bag.scale.set(1.3, 0.92, 0.82);
  bagpipeGrp.add(bag);
  for (let p = 0; p < 3; p++) {
    const pipe = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.012, 0.015, 0.22 - p * 0.035, 6)), bellMat);
    pipe.position.set(-0.04 + p * 0.042, 0.14 - p * 0.015, 0);
    pipe.rotation.z = 0.28 - p * 0.18;
    bagpipeGrp.add(pipe);
  }
  peakFluffOrbitGroup.add(bagpipeGrp);
  peakOrbitItems.push(bagpipeGrp);

  scaleGroup.add(peakFluffOrbitGroup);

  // Golden harmonic sound ring shown above the horns during Synchronized Herd Moo Shockwave!
  const mooRingMat = keep(
    new THREE.MeshBasicMaterial({ color: 0xf4cf6c, transparent: true, opacity: 0, depthWrite: false }),
  );
  const mooRing = new THREE.Mesh(keep(new THREE.TorusGeometry(0.52, 0.04, 8, 24)), mooRingMat);
  mooRing.rotation.x = Math.PI * 0.5;
  mooRing.position.set(0, 1.56, 0.44);
  mooRing.visible = false;
  scaleGroup.add(mooRing);

  const feltTrimMat = keep(
    new THREE.MeshPhysicalMaterial({ color: 0x2f6f78, roughness: 0.88, sheen: 0.7, sheenColor: new THREE.Color(0xf0d48a) }),
  );
  const shadesGroup = new THREE.Group();
  shadesGroup.position.set(0, 0.08, 0.46);
  const lensGeo = keep(new THREE.SphereGeometry(0.092, 10, 8));
  for (const side of [-1, 1] as const) {
    const lens = new THREE.Mesh(lensGeo, feltTrimMat);
    lens.position.set(side * 0.12, 0.02, 0.04);
    lens.scale.set(1.22, 0.78, 0.48);
    shadesGroup.add(lens);
  }
  const bridge = new THREE.Mesh(keep(new THREE.BoxGeometry(0.08, 0.018, 0.018)), feltTrimMat);
  shadesGroup.add(bridge);
  shadesGroup.visible = false;
  headGroup.add(shadesGroup);

  const crownFeltMat = keep(
    new THREE.MeshPhysicalMaterial({ color: 0xe8c56a, roughness: 0.82, sheen: 0.74, sheenColor: new THREE.Color(0xfff1c2) }),
  );
  const crownGroup = new THREE.Group();
  crownGroup.position.set(0, 0.42, 0.08);
  const crownBand = new THREE.Mesh(keep(new THREE.TorusGeometry(0.18, 0.038, 8, 18)), crownFeltMat);
  crownBand.rotation.x = Math.PI * 0.5;
  crownGroup.add(crownBand);
  for (let i = 0; i < 5; i++) {
    const spike = new THREE.Mesh(keep(new THREE.ConeGeometry(0.038, 0.14, 6)), crownFeltMat);
    const ang = (i / 5) * Math.PI * 2;
    spike.position.set(Math.cos(ang) * 0.15, 0.09, Math.sin(ang) * 0.15);
    crownGroup.add(spike);
  }
  crownGroup.visible = false;
  headGroup.add(crownGroup);

  const runwayRingMat = keep(
    new THREE.MeshBasicMaterial({ color: 0xf0c45a, transparent: true, opacity: 0.78, depthWrite: false }),
  );
  const runwayRing = new THREE.Mesh(keep(new THREE.RingGeometry(1.02, 1.38, 32)), runwayRingMat);
  runwayRing.rotation.x = -Math.PI * 0.5;
  runwayRing.position.y = 0.04;
  runwayRing.visible = false;
  root.add(runwayRing);

  const bandana = new THREE.Mesh(keep(new THREE.TorusGeometry(0.2, 0.035, 8, 16)), feltTrimMat);
  bandana.rotation.x = Math.PI * 0.55;
  bandana.position.set(0, -0.18, 0.12);
  bandana.visible = false;
  headGroup.add(bandana);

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
    hairCoat,
    staticGroup,
    staticSparks,
    staticBolts,
    staticCloud,
    kelpGroup,
    kelpFronds,
    kelpMistRing,
    braidGroup,
    braidTiara,
    tartanHalo,
    braidBells,
    cloudGroup,
    cloudPuffs,
    peakFluffOrbitGroup,
    peakOrbitItems,
    shadesGroup,
    crownGroup,
    runwayRing,
    runwayRingMat,
    bandana,
    crownBaseY: 0.42,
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
    fluffBouncePos: 0,
    fluffBounceVel: 0,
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
  // Our sculpted plush GLB already has rounded wool tufts + sculpted 3D curtain bangs; hide flat overlapping hair cards
  // so faces and silhouettes stay ultra-clean and adorable from every angle!
  if (instance.fringeLeftNode && instance.fringeRightNode) {
    rig.hairCoat.bangsLeft.visible = false;
    rig.hairCoat.bangsRight.visible = false;
    rig.hairCoat.group.visible = false;
  }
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
  // Procedural body (and its head-mounted fair kit) hides under the GLB; remount glamour on scaleGroup.
  rig.scaleGroup.add(rig.shadesGroup);
  rig.shadesGroup.position.set(0, 1.1, 0.98);
  rig.shadesGroup.scale.setScalar(1.18);
  rig.scaleGroup.add(rig.crownGroup);
  rig.crownBaseY = 1.38;
  rig.crownGroup.position.set(0, rig.crownBaseY, 0.38);
  rig.crownGroup.scale.setScalar(1.35);
  rig.scaleGroup.add(rig.bandana);
  rig.bandana.position.set(0, 0.9, 0.5);
  rig.bandana.scale.setScalar(1.15);
}

/**
 * Animates the needle-felted Highland cow rig using the hybrid signature cadence:
 * - Stepped ~12 Hz stop-motion puppet poses for trot bounce, legs, head tilts, ears, tail & GLB mixer
 * - Locked silky 60 fps spring-damped wool-fringe parting (`Cow_Fringe_Brushable` + 13 locks)
 *   with bristle impulse ripples & sunlit warm wool sheen glint!
 */
/** Body scale after fluff, moo squash, and Anger puff. */
export function composeHighlandCowBodyScale(opts: {
  readonly defScale: number;
  readonly puff: number;
  readonly fluffPuff: number;
  readonly fluffBouncePos: number;
  readonly steppedMoo: number;
  readonly mooWave: number;
}): { x: number; y: number; z: number } {
  const puff = opts.puff;
  if (opts.steppedMoo > 0) {
    return {
      x: opts.defScale * puff * (0.9 + opts.fluffPuff - opts.mooWave * 0.55),
      y: opts.defScale * puff * (1.18 + opts.fluffPuff * 0.6 + opts.mooWave * 1.15),
      z:
        opts.defScale *
        puff *
        (1.22 + opts.fluffPuff * 0.7 + Math.min(1, opts.steppedMoo * 1.4) * 0.16 + opts.mooWave),
    };
  }
  return {
    x: opts.defScale * puff * (1 + opts.fluffPuff + opts.fluffBouncePos * 0.14),
    y: opts.defScale * puff * (1 + opts.fluffPuff * 0.55 - opts.fluffBouncePos * 0.12),
    z: opts.defScale * puff * (1 + opts.fluffPuff * 0.75 + opts.fluffBouncePos * 0.12),
  };
}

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

  const puff = state.puffScale ?? 1;
  const glamour = state.glamourTier ?? glamourTierOf(state.groomed);
  rig.shadesGroup.visible = glamour === "shades" || glamour === "crown";
  rig.crownGroup.visible = glamour === "crown";
  rig.runwayRing.visible = glamour === "crown";
  if (rig.crownGroup.visible) {
    rig.crownGroup.rotation.y = renderTime * 1.6;
    rig.crownGroup.position.y = rig.crownBaseY + Math.sin(renderTime * 3.1) * 0.03;
    rig.runwayRing.rotation.z = renderTime * 0.9;
    rig.runwayRingMat.opacity = 0.62 + Math.sin(renderTime * 3.0) * 0.16;
  }
  rig.bandana.visible = (state.generation ?? def.generation) >= 2;

  const dt = Math.max(0, Math.min(0.1, renderTime - rig.lastElapsed));
  const movedDist = Math.hypot(state.x - rig.lastX, state.z - rig.lastZ);
  rig.lastX = state.x;
  rig.lastZ = state.z;
  rig.lastElapsed = renderTime;

  // Detect fresh brush contact to trigger a 60 fps micro-bristle parting ripple & springy fluff-puff squash/stretch!
  if (state.groomed > rig.lastGroomed + 0.01) {
    rig.fringeBrushImpulse = 1.0;
    rig.fringeSpringVel += 2.6;
    rig.fluffBounceVel += 3.2;
  }
  rig.lastGroomed = state.groomed;

  // Step silky 60 fps spring-damped wool fringe parting (even when body is quantized at 12 Hz!)
  if (dt > 0) {
    const spring = stepDampedSpring(rig.fringeSpringPos, rig.fringeSpringVel, state.groomed, 88, 12.5, dt);
    rig.fringeSpringPos = Math.max(0, Math.min(1.18, spring.pos));
    rig.fringeSpringVel = spring.vel;
    const fluffSpring = stepDampedSpring(rig.fluffBouncePos, rig.fluffBounceVel, 0, 120, 10.5, dt);
    rig.fluffBouncePos = Math.max(-0.22, Math.min(0.35, fluffSpring.pos));
    rig.fluffBounceVel = fluffSpring.vel;
    rig.fringeBrushImpulse = Math.max(0, rig.fringeBrushImpulse - dt * 2.4);
  } else {
    // Immediate snap when QA frames a static snapshot with dt = 0
    rig.fringeSpringPos = state.groomed;
    rig.fluffBouncePos = 0;
  }

  // Subtle sunlit warm sheen boost on the fringe & wool coat when freshly brushed
  const glintBoost = rig.fringeBrushImpulse * 0.12;
  rig.fringeMat.sheen = Math.min(0.96, 0.84 + glintBoost);
  rig.woolMat.sheen = Math.min(0.94, 0.82 + glintBoost * 0.65);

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

  // Skyward horn-tilt + ACCORDION-NECK STRETCH during Synchronized Herd Moo Shockwave!
  const mooTimer = state.mooChorusTimer ?? 0;
  const steppedMoo = quantizeStopMotion(mooTimer, STOP_MOTION.cowHz, 0);
  const fluffPuff = state.groomed * 0.13 + rig.fluffBouncePos * 0.22;
  const mooWave = steppedMoo > 0 ? Math.sin(steppedMoo * 14) * 0.08 * motionScale : 0;
  const bodyScale = composeHighlandCowBodyScale({
    defScale: def.scale,
    puff,
    fluffPuff,
    fluffBouncePos: rig.fluffBouncePos,
    steppedMoo,
    mooWave,
  });
  rig.scaleGroup.scale.set(bodyScale.x, bodyScale.y, bodyScale.z);
  if (steppedMoo > 0) {
    rig.scaleGroup.rotation.x = -0.24 * Math.min(1, steppedMoo * 1.4);
  } else {
    rig.scaleGroup.rotation.x = 0;
  }

  // Drive lifelike 60 fps layered shaggy hair-card shader: coastal wind sway, movement lag, fluff puff & parting eye-bangs!
  const velX = dt > 0.001 ? Math.max(-0.22, Math.min(0.22, -(state.x - rig.lastX) * 2.2)) : 0;
  const velZ = dt > 0.001 ? Math.max(-0.22, Math.min(0.22, -(state.z - rig.lastZ) * 2.2)) : 0;
  rig.hairCoat.uniforms.uTime.value = renderTime + rig.puppetPhaseOffset * 11;
  rig.hairCoat.uniforms.uWindAmp.value = motionScale * (1.0 + rig.fringeBrushImpulse * 1.4);
  rig.hairCoat.uniforms.uFluff.value = Math.max(0, Math.min(1.35, rig.fringeSpringPos + rig.fluffBouncePos * 0.55));
  rig.hairCoat.uniforms.uLagX.value += (velX - rig.hairCoat.uniforms.uLagX.value) * (dt > 0 ? Math.min(1, dt * 8) : 1);
  rig.hairCoat.uniforms.uLagZ.value += (velZ - rig.hairCoat.uniforms.uLagZ.value) * (dt > 0 ? Math.min(1, dt * 8) : 1);
  // Part the shaggy dossan eye-bangs gracefully left/right so her glossy dark eyes shine through as you groom!
  const bangPart = Math.max(0, Math.min(1, rig.fringeSpringPos));
  const bangSwish = Math.sin(renderTime * 3.1 + state.x) * 0.045 * motionScale + rig.fringeBrushImpulse * 0.09;
  rig.hairCoat.bangsLeft.position.set(-bangPart * 0.12 - rig.fringeBrushImpulse * 0.025, bangPart * 0.025, -bangPart * 0.02);
  rig.hairCoat.bangsLeft.rotation.z = -bangPart * 0.22 - bangSwish;
  rig.hairCoat.bangsRight.position.set(bangPart * 0.12 + rig.fringeBrushImpulse * 0.025, bangPart * 0.025, -bangPart * 0.02);
  rig.hairCoat.bangsRight.rotation.z = bangPart * 0.22 + bangSwish;

  if (mooTimer > 0) {
    const t = Math.min(1, (1.15 - mooTimer) / 1.15);
    rig.mooRing.visible = true;
    rig.mooRing.position.y = 1.65 + t * 0.65;
    rig.mooRing.scale.setScalar(0.85 + t * 1.85);
    rig.mooRingMat.opacity = Math.max(0, (1 - t) * 0.82);
  } else {
    rig.mooRing.visible = false;
  }

  // Animate the 4 heritable weird visual mutations + peak-fluff orbiting surreal keepsakes!
  rig.staticGroup.visible = hasStatic;
  if (hasStatic) {
    const zapFlare = (state.staticChargeTimer ?? 0) > 0 ? 1.24 : 1.0;
    rig.staticCloud.position.y = 1.84 + Math.sin(renderTime * 2.8 + state.x) * 0.06 * motionScale;
    rig.staticCloud.scale.setScalar(0.76 * zapFlare * (0.98 + Math.sin(renderTime * 4.5 + state.z) * 0.05));
    for (let i = 0; i < rig.staticBolts.length; i++) {
      const bolt = rig.staticBolts[i]!;
      const flicker = ((Math.floor(renderTime * 11) + i) % 3) !== 0 || (state.staticChargeTimer ?? 0) > 0;
      bolt.visible = flicker;
      bolt.rotation.y = Math.sin(puppetT * 9 + i * 2) * 0.35;
    }
    for (let i = 0; i < rig.staticSparks.length; i++) {
      const sp = rig.staticSparks[i]!;
      const ang = renderTime * (3.2 * zapFlare) + i * ((Math.PI * 2) / rig.staticSparks.length);
      const rad = 0.56 + Math.sin(renderTime * 7 + i * 2) * 0.08;
      sp.position.set(Math.cos(ang) * rad, 1.56 + Math.sin(ang * 2.1 + state.x) * 0.14, Math.sin(ang) * rad);
      sp.scale.setScalar(zapFlare * (0.72 + Math.sin(renderTime * 12 + i) * 0.28));
    }
  }

  rig.kelpGroup.visible = hasKelp;
  if (hasKelp) {
    rig.kelpMistRing.rotation.z = renderTime * 0.9;
    const pulse = 0.97 + Math.sin(renderTime * 2.4 + state.z) * 0.06;
    rig.kelpMistRing.scale.setScalar(pulse);
    // Underwater-style travelling wave sway on kelp antlers in open Scottish air!
    for (let i = 0; i < rig.kelpFronds.length; i++) {
      const f = rig.kelpFronds[i]!;
      const side = i < 3 ? -1 : 1;
      const tier = i % 3;
      const wave = Math.sin(renderTime * 2.1 + i * 0.9 + state.x) * 0.22 * motionScale;
      f.rotation.z = side * (-0.28 - tier * 0.24) + wave;
      f.rotation.x = 0.18 - tier * 0.08 + Math.cos(renderTime * 1.7 + i * 1.1) * 0.14 * motionScale;
    }
  }

  // Spinning miniature tartan halo shows on Braided Show-Bangs OR well-fluffed cows (>= 0.65)!
  // The braided tiara headband & brass bells only show on actual `braidedBangs` mutated cows.
  const showHalo = hasBraid || state.groomed >= 0.65;
  rig.braidGroup.visible = showHalo;
  rig.braidTiara.visible = hasBraid;
  if (showHalo) {
    rig.tartanHalo.rotation.z = renderTime * 1.35 * motionScale;
    rig.tartanHalo.position.y = 1.56 + Math.sin(renderTime * 2.8 + state.x) * 0.04 * motionScale;
    for (let i = 0; i < rig.braidBells.length; i++) {
      const bell = rig.braidBells[i]!;
      bell.visible = hasBraid;
      bell.rotation.z = Math.sin(renderTime * 4.4 + i * 1.3 + state.x) * 0.22 * motionScale;
    }
  }

  rig.cloudGroup.visible = hasCloud;
  if (hasCloud) {
    for (let i = 0; i < rig.cloudPuffs.length; i++) {
      const cp = rig.cloudPuffs[i]!;
      cp.position.y = -0.03 + Math.sin(renderTime * 3.6 + i * 1.4) * 0.042 * motionScale;
      const puffS = 1 + Math.cos(renderTime * 2.7 + i) * 0.08;
      cp.scale.set(1.26 * puffS, 0.78 * puffS, 1.26 * puffS);
    }
  }

  // Peak-fluff orbiting miniature teacups, turnips & bagpipe-reeds!
  const peakFluff = state.groomed >= 0.85;
  rig.peakFluffOrbitGroup.visible = peakFluff;
  if (peakFluff) {
    for (let i = 0; i < rig.peakOrbitItems.length; i++) {
      const item = rig.peakOrbitItems[i]!;
      const ang = renderTime * 1.15 + i * ((Math.PI * 2) / rig.peakOrbitItems.length) + state.x * 0.5;
      item.position.set(
        Math.cos(ang) * 0.96,
        1.48 + Math.sin(renderTime * 2.6 + i * 2.1) * 0.14 * motionScale,
        Math.sin(ang) * 0.96,
      );
      item.rotation.y = -ang + renderTime * 0.8;
      item.rotation.z = Math.sin(renderTime * 2.2 + i) * 0.14;
    }
  }

  const part = rig.fringeSpringPos;
  const bristleRipple = rig.fringeBrushImpulse * Math.sin(renderTime * 26 + state.x) * 0.11 * motionScale;
  const camDist = cameraPos.distanceTo(rig.root.position);

  // Drive incoming rigged Blender 5.2.1 cute plush GLB animations (stepped at 12 Hz) + 60 fps expressions & bangs!
  if (rig.glbInstance) {
    const isHappy = state.happyTimer > 0.08 || rig.fringeBrushImpulse > 0.22;
    const clip =
      state.snortTimer > 0.05 || isHappy
        ? "brush"
        : state.state === "chasing"
          ? "charge"
          : movedDist > 0.008
            ? "walk"
            : "idle";
    rig.glbInstance.playClip(clip, clip === "charge" ? 1.35 : 1.0);
    rig.glbInstance.updateStepped(dt, STOP_MOTION.cowHz);

    if (rig.glbPivot) {
      // Charming stop-motion puppet sway, sleepy breathing, happy wiggle bounce & curious head tilt on approach!
      const trotRoll = Math.sin(steppedBob) * 0.055 * motionScale;
      const snortTilt = steppedSnort > 0 ? -Math.sin((steppedSnort / 0.85) * Math.PI) * 0.11 : 0;
      const chasePitch = state.state === "chasing" ? 0.13 : 0;
      const sleepySway = movedDist <= 0.008 ? Math.sin(puppetT * 1.35 + rig.puppetPhaseOffset * 9) * 0.026 * motionScale : 0;
      const happyWiggle = isHappy ? Math.sin(puppetT * 10.5) * 0.068 * motionScale : 0;
      const curiousTilt =
        camDist < 5.5 && state.state !== "chasing"
          ? Math.sin(rig.puppetPhaseOffset * 20 + state.x) * 0.065 * (1 - camDist / 5.5) * motionScale
          : 0;
      rig.glbPivot.rotation.set(
        chasePitch + snortTilt + Math.sin(puppetT * 1.55 + state.x) * 0.016 * motionScale,
        happyWiggle,
        trotRoll + sleepySway + curiousTilt + quantizeAngle(state.headTilt * 0.35, 0.03),
      );
    }

    // Idle blinks (~every 3.8–4.8s), happy `⌒ ⌒` squints when brushed, and rosy cheek blush bloom!
    const blinkPeriod = 3.6 + (rig.puppetPhaseOffset % 1.4);
    const blinkPhase = (renderTime + rig.puppetPhaseOffset * 13.7) % blinkPeriod;
    const isBlinking = !isHappy && state.state !== "chasing" && blinkPhase < 0.17;
    // Show soft wool eyelids during BOTH idle blinks AND happy squints so the espresso `^ ^` arcs shine cleanly!
    const showClosedLid = isBlinking || isHappy;
    if (rig.glbInstance.eyelidLeftNode) rig.glbInstance.eyelidLeftNode.visible = showClosedLid;
    if (rig.glbInstance.eyelidRightNode) rig.glbInstance.eyelidRightNode.visible = showClosedLid;
    if (rig.glbInstance.squintLeftNode) rig.glbInstance.squintLeftNode.visible = isHappy;
    if (rig.glbInstance.squintRightNode) rig.glbInstance.squintRightNode.visible = isHappy;
    const blushScale = isHappy ? 1.24 + Math.sin(renderTime * 8.0) * 0.08 : 0.85;
    if (rig.glbInstance.blushLeftNode) {
      rig.glbInstance.blushLeftNode.visible = isHappy || state.groomed >= 0.45;
      rig.glbInstance.blushLeftNode.scale.setScalar(blushScale);
    }
    if (rig.glbInstance.blushRightNode) {
      rig.glbInstance.blushRightNode.visible = isHappy || state.groomed >= 0.45;
      rig.glbInstance.blushRightNode.scale.setScalar(blushScale);
    }

    // Note: Ear_L / Ear_R bones are already animated by the exported Blender NLA clips (idle flick, walk bob, brush joy).
    // Avoid `+=` on bone rotations between stepped mixer frames to prevent drift accumulation.

    // Silky 60 fps spring-damped parting curtain bangs!
    const breeze = Math.sin(renderTime * 2.5 + state.x) * (0.048 - Math.min(1, part) * 0.018) * motionScale;
    if (rig.glbInstance.fringeLeftNode && rig.glbInstance.fringeRightNode) {
      const fl = rig.glbInstance.fringeLeftNode;
      const fr = rig.glbInstance.fringeRightNode;
      const lift = part * 0.042 + rig.fringeBrushImpulse * 0.018;
      const spread = part * 0.055 + rig.fringeBrushImpulse * 0.018;
      fl.position.set(
        rig.glbInstance.fringeLeftBasePos.x,
        rig.glbInstance.fringeLeftBasePos.y - spread,
        rig.glbInstance.fringeLeftBasePos.z + lift,
      );
      fr.position.set(
        rig.glbInstance.fringeRightBasePos.x,
        rig.glbInstance.fringeRightBasePos.y + spread,
        rig.glbInstance.fringeRightBasePos.z + lift,
      );
      fl.rotation.set(
        rig.glbInstance.fringeLeftBaseRot.x - part * 0.18 - breeze - bristleRipple,
        rig.glbInstance.fringeLeftBaseRot.y - part * 0.14,
        rig.glbInstance.fringeLeftBaseRot.z + part * 0.12,
      );
      fr.rotation.set(
        rig.glbInstance.fringeRightBaseRot.x + part * 0.18 + breeze + bristleRipple,
        rig.glbInstance.fringeRightBaseRot.y + part * 0.14,
        rig.glbInstance.fringeRightBaseRot.z - part * 0.12,
      );
    } else if (rig.glbInstance.fringeNode) {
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

  // Update compact overhead billboard bars & live Fair Value tag (soft distance fade to avoid clutter!)
  const tagAlpha = camDist > 26 ? 0 : camDist > 16 ? 1 - (camDist - 16) / 10 : 1;
  rig.barGroup.visible = tagAlpha > 0.04;
  rig.tagMat.opacity = tagAlpha;
  rig.hungerMat.opacity = tagAlpha;
  rig.groomMat.opacity = tagAlpha;
  rig.barGroup.lookAt(cameraPos);
  const hFrac = Math.max(0.02, state.hunger / 100);
  rig.hungerFill.scale.x = hFrac;
  rig.hungerFill.position.x = -0.43 * (1 - hFrac);
  rig.hungerMat.color.setHex(state.hunger < 32 ? PALETTE.telegraphRedHex : state.hunger < 58 ? 0xd9a745 : 0x76b85a);

  const gFrac = Math.max(0.04, state.groomed);
  rig.groomFill.scale.x = gFrac;
  rig.groomFill.position.x = -0.43 * (1 - gFrac);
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
