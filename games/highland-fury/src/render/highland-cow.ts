import * as THREE from "three";
import { coatGradeOf, type CowDef, type HornStyle } from "../content/cows.ts";
import { PALETTE } from "../content/palette.ts";
import { terrainHeight } from "../world/terrain.ts";
import {
  type DioramaGlbInstance,
  instantiateDioramaGlb,
  type LoadedGlbAsset,
} from "./optional-assets.ts";
import {
  createHornBumpTexture,
  createTagTexture,
  createWoolBumpTexture,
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
  readonly sheenHex: number;
  glbInstance: DioramaGlbInstance | null;
  lastX: number;
  lastZ: number;
  lastElapsed: number;
  lastTagKey: string;
}

export interface CowRenderState {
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

/**
 * Builds an articulated, needle-felted stop-motion Highland Cow rig matching Andrew's approved `org1.jpg` aesthetic:
 * - `MeshPhysicalMaterial` needle-felted wool sheen (`roughness: 0.92`, `sheen: 0.85`, `sheenRoughness: 0.88`)
 * - Chunky woolly barrel body with layered shaggy fleece clumps & hanging wool locks
 * - Natural banded weathered curved horns (ivory -> charcoal tips)
 * - Velvety pink-tan matte sculpted snout with recessed nostrils & lower lip
 * - Glossy expressive eyes with crisp catchlights (`roughness: 0.08`, `clearcoat: 1.0`) peeking under a shaggy 13-lock brushable fringe
 * - Dark cloven hooves (two distinct sculpted toes per leg)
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
  const accentTex = keep(createWoolTexture(def.woolAccentHex, def.coatHex, seed + 17));
  const hornBumpTex = keep(createHornBumpTexture(seed + 43));

  // Warm ginger / honey / cream needle-felted wool sheen colour
  const sheenColor = new THREE.Color(def.woolAccentHex).lerp(new THREE.Color(0xf6d5a4), 0.45);
  const sheenHex = sheenColor.getHex();

  // Tactile needle-felted wool `MeshPhysicalMaterial` (high roughness + soft fibre sheen, zero plastic!)
  const woolMat = keep(
    new THREE.MeshPhysicalMaterial({
      map: woolTex,
      bumpMap: bumpTex,
      bumpScale: 0.068,
      roughness: 0.92,
      metalness: 0.0,
      sheen: 0.85,
      sheenRoughness: 0.88,
      sheenColor,
    }),
  );
  const fringeMat = keep(
    new THREE.MeshPhysicalMaterial({
      map: accentTex,
      bumpMap: bumpTex,
      bumpScale: 0.072,
      roughness: 0.92,
      metalness: 0.0,
      sheen: 0.88,
      sheenRoughness: 0.86,
      sheenColor: sheenColor.clone().lerp(new THREE.Color(0xfff0d4), 0.25),
    }),
  );

  // Velvety pink-tan matte sculpted snout (`org1.jpg` panel 1!)
  const muzzleMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: 0xe4b8a6,
      bumpMap: bumpTex,
      bumpScale: 0.018,
      roughness: 0.91,
      metalness: 0.0,
      sheen: 0.42,
      sheenRoughness: 0.92,
      sheenColor: new THREE.Color(0xf7ddd0),
    }),
  );
  const nostrilMat = keep(new THREE.MeshStandardMaterial({ color: 0x35211b, roughness: 0.94, metalness: 0 }));

  // GLOSSY expressive catchlight eyes ONLY on the cow's eyes (`roughness: 0.08`, `clearcoat: 1.0`)!
  const eyeWhiteMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: 0xfbfaf6,
      roughness: 0.08,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
    }),
  );
  const pupilMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: 0x0b0b0d,
      roughness: 0.06,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
    }),
  );
  const catchlightMat = keep(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const lidRimMat = keep(new THREE.MeshStandardMaterial({ color: 0x3a2014, roughness: 0.94, metalness: 0 }));

  const hornMat = keep(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      bumpMap: hornBumpTex,
      bumpScale: 0.022,
      roughness: 0.78,
      metalness: 0.02,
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
  const shadowGeo = keep(new THREE.CircleGeometry(0.76 * def.scale, 16));
  const shadowMat = keep(
    new THREE.MeshBasicMaterial({
      color: 0x1a1e1a,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    }),
  );
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.rotation.x = -Math.PI * 0.5;
  contactShadow.scale.set(0.88, 1.24, 1);
  contactShadow.position.y = 0.03;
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

  // Wide GLOSSY expressive white eyes with deep black pupils & crisp catchlights peeking out under the fringe!
  const eyeGeo = keep(new THREE.SphereGeometry(0.092, 14, 12));
  const lidGeo = keep(new THREE.TorusGeometry(0.092, 0.013, 6, 14));
  const pupilGeo = keep(new THREE.SphereGeometry(0.046, 12, 10));
  const glintGeo = keep(new THREE.SphereGeometry(0.016, 7, 7));
  const subGlintGeo = keep(new THREE.SphereGeometry(0.008, 6, 6));
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeWhiteMat);
    eye.position.set(side * 0.168, 0.058, 0.312);
    const lid = new THREE.Mesh(lidGeo, lidRimMat);
    lid.position.set(side * 0.168, 0.06, 0.316);
    lid.rotation.y = side * 0.25;
    const pupil = new THREE.Mesh(pupilGeo, pupilMat);
    pupil.position.set(side * 0.174, 0.052, 0.386);
    const glint = new THREE.Mesh(glintGeo, catchlightMat);
    glint.position.set(side * 0.156, 0.08, 0.422);
    const subGlint = new THREE.Mesh(subGlintGeo, catchlightMat);
    subGlint.position.set(side * 0.19, 0.036, 0.42);
    headGroup.add(eye, lid, pupil, glint, subGlint);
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

  const lockGeo = keep(new THREE.ConeGeometry(0.05, 0.36 * def.fringeLength, 7));
  lockGeo.rotateX(Math.PI);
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
    sheenHex,
    glbInstance: null,
    lastX: def.farmHomeX,
    lastZ: def.farmHomeZ,
    lastElapsed: 0,
    lastTagKey: initialTagKey,
  };
}

/**
 * Attaches an optional rigged TRELLIS.2 + Blender 5.2.1 + SkinTokens `highland-cow.glb` inside the cow's
 * articulated container using `SkeletonUtils.clone`, binding its `AnimationMixer` and `Cow_Fringe_Brushable`
 * node while keeping stop-motion bounce, terrain grounding, contact shadow, and diegetic tags intact.
 */
export function attachOptionalCowGlb(
  rig: HighlandCowRig,
  asset: LoadedGlbAsset,
  owned: { dispose(): void }[],
): void {
  if (rig.glbInstance) {
    rig.glbInstance.dispose();
    rig.scaleGroup.remove(rig.glbInstance.root);
    rig.glbInstance = null;
  }
  rig.bodyGroup.visible = false;
  for (const leg of rig.legs) leg.visible = false;
  const instance = instantiateDioramaGlb(asset, "highlandCow", owned, rig.sheenHex);
  instance.root.name = "optional-hero-cow-glb";
  rig.scaleGroup.add(instance.root);
  rig.glbInstance = instance;
}

/** Animates the needle-felted Highland cow rig, including terrain grounding, GLB mixer, and physical eye-fringe parting! */
export function updateHighlandCowRig(
  rig: HighlandCowRig,
  def: CowDef,
  state: CowRenderState,
  cameraPos: THREE.Vector3,
  elapsed: number,
  owned: { dispose(): void }[],
): void {
  const visible = state.state !== "lost" && state.state !== "departed";
  rig.root.visible = visible;
  if (!visible) return;

  const dt = Math.max(0, Math.min(0.1, elapsed - rig.lastElapsed));
  const movedDist = Math.hypot(state.x - rig.lastX, state.z - rig.lastZ);
  rig.lastX = state.x;
  rig.lastZ = state.z;
  rig.lastElapsed = elapsed;

  // Ground cleanly onto the sculpted miniature coastal terrain heightfield (`terrainHeight`)!
  const groundY = terrainHeight(state.x, state.z);
  const stepBounce = Math.abs(Math.sin(state.bobPhase)) * 0.058;
  const happyHop = state.happyTimer > 0 ? Math.abs(Math.sin(elapsed * 11)) * 0.095 : 0;
  const liftY = stepBounce + happyHop;
  rig.root.position.set(state.x, groundY + liftY, state.z);
  rig.root.rotation.y = state.yaw;
  rig.contactShadow.position.y = Math.max(0.025, 0.035 - liftY);
  rig.contactShadow.scale.set(0.88 * (1 - liftY * 0.45), 1.24 * (1 - liftY * 0.45), 1);

  const part = state.groomed;

  // Drive incoming rigged TRELLIS.2 + Blender 5.2.1 GLB animations & `Cow_Fringe_Brushable` bone/node when loaded!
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
    rig.glbInstance.update(dt);

    if (rig.glbInstance.fringeNode) {
      const breeze = Math.sin(elapsed * 2.5 + state.x) * (0.06 - part * 0.025);
      rig.glbInstance.fringeNode.rotation.set(
        rig.glbInstance.fringeBaseRot.x - part * 0.65,
        rig.glbInstance.fringeBaseRot.y,
        rig.glbInstance.fringeBaseRot.z + breeze,
      );
      rig.glbInstance.fringeNode.position.set(
        rig.glbInstance.fringeBasePos.x,
        rig.glbInstance.fringeBasePos.y + part * 0.08,
        rig.glbInstance.fringeBasePos.z - part * 0.05,
      );
    }
  } else {
    // Procedural needle-felted wool rig animation
    const stride = Math.sin(state.bobPhase) * 0.42;
    rig.legs[0]!.rotation.x = stride;
    rig.legs[1]!.rotation.x = -stride;
    rig.legs[2]!.rotation.x = -stride;
    rig.legs[3]!.rotation.x = stride;

    const snortPitch = state.snortTimer > 0 ? -Math.sin((state.snortTimer / 0.85) * Math.PI) * 0.34 : 0;
    const chaseLower = state.state === "chasing" ? 0.28 : 0;
    rig.headGroup.rotation.x = snortPitch + chaseLower + Math.sin(elapsed * 1.4 + state.x) * 0.035;
    rig.headGroup.rotation.z = state.headTilt;

    const earPerk = state.snortTimer > 0 ? 0.22 : 0;
    rig.leftEar.rotation.z = -0.18 + earPerk + Math.sin(elapsed * 3.1 + state.z) * 0.08;
    rig.rightEar.rotation.z = 0.18 - earPerk - Math.sin(elapsed * 2.7 + state.x) * 0.08;
    const tailSpeed = 2.6 + (state.friendliness / 100) * 5.2;
    rig.tailGroup.rotation.z = Math.sin(elapsed * tailSpeed) * (0.2 + (state.friendliness / 100) * 0.28);

    // KEY MECHANIC: Shaggy Eye Fringe physically parts outward as `groomed` rises 0 -> 1, revealing both glossy eyes!
    for (const lock of rig.fringeLocks) {
      const breeze = Math.sin(elapsed * 2.6 + lock.phase) * (0.09 - part * 0.035);
      const sideDir = lock.side === 0 ? (lock.phase > 3.0 ? 0.58 : -0.58) : lock.side;
      lock.mesh.position.x = lock.baseX + sideDir * part * 0.165;
      lock.mesh.position.y = lock.baseY + part * 0.095;
      lock.mesh.rotation.z = lock.baseRotZ + sideDir * part * 0.84 + breeze;
      lock.mesh.rotation.x = lock.baseRotX + part * 0.32;
    }

    for (let i = 0; i < rig.woolSkirts.length; i++) {
      const s = rig.woolSkirts[i]!;
      const side = i < 5 ? -1 : 1;
      s.rotation.z = side * (0.16 - part * 0.06) + Math.sin(state.bobPhase + i * 0.8) * 0.06;
    }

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
  const tagKey = `${def.name}|G${def.generation}|£${state.fairValue}|${pct}|${grade}`;
  if (tagKey !== rig.lastTagKey) {
    rig.lastTagKey = tagKey;
    const oldMap = rig.tagMat.map;
    const nextMap = createTagTexture(
      `${def.name} · Gen ${def.generation}`,
      `£${state.fairValue} · ${grade} (${pct}%)`,
      "rgba(32,26,22,0.88)",
      state.groomed >= 0.7 ? "#e2be58" : "#b89566",
    );
    owned.push(nextMap);
    rig.tagMat.map = nextMap;
    rig.tagMat.needsUpdate = true;
    oldMap?.dispose();
  }
}
