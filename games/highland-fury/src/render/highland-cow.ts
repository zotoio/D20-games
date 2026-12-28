import * as THREE from "three";
import { coatGradeOf, type CowDef, type HornStyle } from "../content/cows.ts";
import { PALETTE } from "../content/palette.ts";
import { createTagTexture, createWoolBumpTexture, createWoolTexture } from "./textures.ts";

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
  readonly woolMat: THREE.MeshStandardMaterial;
  readonly fringeMat: THREE.MeshStandardMaterial;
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

/** Builds a curved ivory-to-charcoal Highland horn TubeGeometry with vertex-coloured tips (org1.jpg). */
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
      new THREE.Vector3(s * 0.24 * span, 0.18 * span, 0.09 * span),
    ];
  } else if (style === "wideSwept") {
    pts = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(s * 0.24 * span, -0.02 * span, 0.04 * span),
      new THREE.Vector3(s * 0.46 * span, 0.11 * span, 0.14 * span),
      new THREE.Vector3(s * 0.56 * span, 0.34 * span, 0.12 * span),
    ];
  } else {
    // highLyre
    pts = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(s * 0.22 * span, 0.02 * span, 0.06 * span),
      new THREE.Vector3(s * 0.42 * span, 0.19 * span, 0.12 * span),
      new THREE.Vector3(s * 0.47 * span, 0.43 * span, 0.07 * span),
    ];
  }

  const curve = new THREE.CatmullRomCurve3(pts);
  const segs = 12;
  const radial = 7;
  const baseR = style === "calfBuds" ? 0.052 : 0.064;
  const geo = new THREE.TubeGeometry(curve, segs, baseR, radial, false);

  // Taper radius smoothly from base to tip AND blend ivory -> charcoal tip vertex colours!
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const ivory = new THREE.Color(PALETTE.hornBaseHex);
  const tip = new THREE.Color(PALETTE.hornTipHex);
  const col = new THREE.Color();

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const center = curve.getPointAt(t);
    const radiusScale = Math.max(0.18, 1 - t * 0.82);
    // Smooth darkening into charcoal over the outer 35% of the horn
    const tipBlend = t < 0.62 ? 0 : (t - 0.62) / 0.38;
    col.copy(ivory).lerp(tip, tipBlend * tipBlend);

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
 * - Chunky woolly barrel body with layered tufted felt clumps & swinging wool flanks
 * - Curved ivory-to-charcoal Highland horns (lyre, wide-swept, or calf buds)
 * - Soft blush-beige felt muzzle + wide expressive white eyes with dark pupils
 * - Thick 9-lock shaggy eye fringe hanging over the eyes that physically parts outward when brushed!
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

  // Pure matte needle-felted wool materials (roughness 0.94, metalness 0 — zero plastic gloss!)
  const woolMat = keep(
    new THREE.MeshStandardMaterial({
      map: woolTex,
      bumpMap: bumpTex,
      bumpScale: 0.048,
      roughness: 0.94,
      metalness: 0.0,
    }),
  );
  const fringeMat = keep(
    new THREE.MeshStandardMaterial({
      map: accentTex,
      bumpMap: bumpTex,
      bumpScale: 0.052,
      roughness: 0.93,
      metalness: 0.0,
    }),
  );
  const muzzleMat = keep(
    new THREE.MeshStandardMaterial({
      color: PALETTE.snoutBlushHex,
      bumpMap: bumpTex,
      bumpScale: 0.02,
      roughness: 0.91,
      metalness: 0.0,
    }),
  );
  const nostrilMat = keep(new THREE.MeshStandardMaterial({ color: 0x3b2620, roughness: 0.95, metalness: 0 }));
  const eyeWhiteMat = keep(new THREE.MeshStandardMaterial({ color: PALETTE.eyeWhiteHex, roughness: 0.65, metalness: 0 }));
  const pupilMat = keep(new THREE.MeshStandardMaterial({ color: PALETTE.eyePupilHex, roughness: 0.45, metalness: 0 }));
  const hornMat = keep(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      bumpMap: bumpTex,
      bumpScale: 0.014,
      roughness: 0.82,
      metalness: 0.02,
    }),
  );
  const hoofMat = keep(new THREE.MeshStandardMaterial({ color: PALETTE.hoofHex, roughness: 0.88, metalness: 0.05 }));
  const puffMat = keep(
    new THREE.MeshStandardMaterial({ color: 0xf0eadc, roughness: 0.96, metalness: 0, transparent: true, opacity: 0.78 }),
  );

  const root = new THREE.Group();
  const shadowGeo = keep(new THREE.CircleGeometry(0.76 * def.scale, 16));
  const shadowMat = keep(
    new THREE.MeshBasicMaterial({
      color: 0x1a1e1a,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    }),
  );
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.rotation.x = -Math.PI * 0.5;
  contactShadow.scale.set(0.88, 1.24, 1);
  contactShadow.position.y = 0.025;
  root.add(contactShadow);

  const scaleGroup = new THREE.Group();
  scaleGroup.scale.setScalar(def.scale);
  root.add(scaleGroup);

  const bodyGroup = new THREE.Group();
  bodyGroup.position.set(0, 0.84, 0);
  scaleGroup.add(bodyGroup);

  // Chunky needle-felted barrel torso (cohesive dense fleece silhouette matching org1.jpg)
  const torsoGeo = keep(new THREE.SphereGeometry(0.58, 18, 14));
  const torso = new THREE.Mesh(torsoGeo, woolMat);
  torso.scale.set(0.96, 0.94, 1.42);
  torso.castShadow = true;
  bodyGroup.add(torso);

  // Blended organic woolly fleece humps across shoulders, chest ruff, and rump
  const tuftGeo = keep(new THREE.SphereGeometry(0.32, 12, 10));
  const tuftPositions: readonly [number, number, number, number, number, number][] = [
    [0, 0.24, 0.34, 1.32, 0.86, 1.15], // woolly shoulder ruff
    [0, 0.2, -0.24, 1.28, 0.84, 1.22], // shaggy back
    [0, -0.1, 0.56, 1.18, 1.0, 0.88], // chunky chest wool ruff
    [0, 0.04, -0.6, 1.18, 0.96, 0.86], // fluffy rump
    [-0.3, 0.04, 0.14, 0.95, 0.96, 1.35],
    [0.3, 0.04, 0.14, 0.95, 0.96, 1.35],
  ];
  for (const [x, y, z, sx, sy, sz] of tuftPositions) {
    const t = new THREE.Mesh(tuftGeo, woolMat);
    t.position.set(x, y, z);
    t.scale.set(sx, sy, sz);
    bodyGroup.add(t);
  }

  // Hanging woolly flank skirts blended tightly against the sides (sway softly & tidy when brushed)
  const skirtGeo = keep(new THREE.CapsuleGeometry(0.16, 0.3, 6, 9));
  const woolSkirts: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    for (const zOff of [-0.36, -0.02, 0.32]) {
      const skirt = new THREE.Mesh(skirtGeo, zOff === -0.02 ? fringeMat : woolMat);
      skirt.position.set(side * 0.42, -0.22, zOff);
      skirt.scale.set(0.75, 1.0, 1.18);
      skirt.rotation.z = side * 0.1;
      bodyGroup.add(skirt);
      woolSkirts.push(skirt);
    }
  }

  // 4 stubby woolly legs + dark-charcoal hooves
  const legUpperGeo = keep(new THREE.CylinderGeometry(0.145, 0.125, 0.56, 9));
  const hoofGeo = keep(new THREE.CylinderGeometry(0.12, 0.135, 0.16, 9));
  const legs: THREE.Group[] = [];
  const legCoords: readonly [number, number][] = [
    [-0.29, 0.46],
    [0.29, 0.46],
    [-0.29, -0.46],
    [0.29, -0.46],
  ];
  for (const [lx, lz] of legCoords) {
    const legPivot = new THREE.Group();
    legPivot.position.set(lx, 0.58, lz);
    const shin = new THREE.Mesh(legUpperGeo, woolMat);
    shin.position.y = -0.24;
    const hoof = new THREE.Mesh(hoofGeo, hoofMat);
    hoof.position.y = -0.5;
    legPivot.add(shin, hoof);
    scaleGroup.add(legPivot);
    legs.push(legPivot);
  }

  // Fluffy tufted tail
  const tailGroup = new THREE.Group();
  tailGroup.position.set(0, 0.14, -0.82);
  const tailStemGeo = keep(new THREE.CylinderGeometry(0.04, 0.055, 0.42, 7));
  const tailStem = new THREE.Mesh(tailStemGeo, woolMat);
  tailStem.position.set(0, -0.18, -0.08);
  tailStem.rotation.x = 0.42;
  const tailTipGeo = keep(new THREE.SphereGeometry(0.11, 8, 7));
  const tailTip = new THREE.Mesh(tailTipGeo, fringeMat);
  tailTip.position.set(0, -0.38, -0.16);
  tailTip.scale.set(0.85, 1.35, 0.85);
  tailGroup.add(tailStem, tailTip);
  bodyGroup.add(tailGroup);

  // Expressive oversized stop-motion Highland head!
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.24, 0.82);
  bodyGroup.add(headGroup);

  const craniumGeo = keep(new THREE.SphereGeometry(0.36, 14, 12));
  const cranium = new THREE.Mesh(craniumGeo, woolMat);
  cranium.scale.set(1.02, 0.98, 1.08);
  headGroup.add(cranium);

  // Cheek wool puffs
  const cheekGeo = keep(new THREE.SphereGeometry(0.18, 9, 8));
  for (const side of [-1, 1]) {
    const cheek = new THREE.Mesh(cheekGeo, woolMat);
    cheek.position.set(side * 0.26, -0.08, 0.08);
    headGroup.add(cheek);
  }

  // Soft blush-beige felt muzzle + nostrils + deadpan stitched mouth (exact org1.jpg silhouette!)
  const muzzleGeo = keep(new THREE.SphereGeometry(0.24, 14, 10));
  const muzzle = new THREE.Mesh(muzzleGeo, muzzleMat);
  muzzle.position.set(0, -0.14, 0.34);
  muzzle.scale.set(1.08, 0.78, 0.72);
  headGroup.add(muzzle);

  const nostrilGeo = keep(new THREE.SphereGeometry(0.036, 8, 7));
  for (const side of [-1, 1]) {
    const nos = new THREE.Mesh(nostrilGeo, nostrilMat);
    nos.position.set(side * 0.095, -0.11, 0.49);
    nos.scale.set(1.15, 0.78, 0.7);
    headGroup.add(nos);
  }

  // Wide expressive matte-white eyes with crisp dark pupils peeking out under the fringe!
  const eyeGeo = keep(new THREE.SphereGeometry(0.088, 12, 10));
  const pupilGeo = keep(new THREE.SphereGeometry(0.044, 10, 8));
  const glintGeo = keep(new THREE.SphereGeometry(0.015, 6, 6));
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeWhiteMat);
    eye.position.set(side * 0.165, 0.06, 0.31);
    const pupil = new THREE.Mesh(pupilGeo, pupilMat);
    pupil.position.set(side * 0.172, 0.055, 0.385);
    const glint = new THREE.Mesh(glintGeo, eyeWhiteMat);
    glint.position.set(side * 0.155, 0.082, 0.418);
    headGroup.add(eye, pupil, glint);
  }

  // Curved Highland Horns (ivory -> dark charcoal tip)
  const leftHornGeo = createCurvedHornGeometry(-1, def.hornStyle, def.hornSpan, owned);
  const rightHornGeo = createCurvedHornGeometry(1, def.hornStyle, def.hornSpan, owned);
  const leftHorn = new THREE.Mesh(leftHornGeo, hornMat);
  leftHorn.position.set(-0.24, 0.24, 0.02);
  const rightHorn = new THREE.Mesh(rightHornGeo, hornMat);
  rightHorn.position.set(0.24, 0.24, 0.02);
  headGroup.add(leftHorn, rightHorn);

  // Floppy furry Highland ears
  const earGeo = keep(new THREE.SphereGeometry(0.14, 9, 7));
  const makeEar = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.34, 0.1, -0.02);
    const ear = new THREE.Mesh(earGeo, woolMat);
    ear.position.set(side * 0.08, -0.02, 0);
    ear.scale.set(1.25, 0.65, 0.7);
    pivot.add(ear);
    headGroup.add(pivot);
    return pivot;
  };
  const leftEar = makeEar(-1);
  const rightEar = makeEar(1);

  // Crown mop + 11 wispy tapered shaggy eye-fringe locks cascading naturally over the brow & eyes (org1.jpg!)
  const crownGeo = keep(new THREE.SphereGeometry(0.28, 12, 10));
  const crown = new THREE.Mesh(crownGeo, fringeMat);
  crown.position.set(0, 0.26, 0.1);
  crown.scale.set(1.24, 0.72, 1.08);
  headGroup.add(crown);

  const lockGeo = keep(new THREE.ConeGeometry(0.052, 0.34 * def.fringeLength, 7));
  // Point cone tip downward so each wool lock tapers like real shaggy Highland hair!
  lockGeo.rotateX(Math.PI);
  const fringeLocks: FringeLock[] = [];
  const lockSpecs: readonly [number, number, number, number, number][] = [
    [-0.25, 0.22, -1, 0.2, 0.22],
    [-0.2, 0.25, -1, 0.7, 0.28],
    [-0.15, 0.27, -1, 1.2, 0.32],
    [-0.1, 0.28, -0.8, 1.8, 0.34],
    [-0.05, 0.29, -0.4, 2.4, 0.36],
    [0.0, 0.3, 0, 3.0, 0.37],
    [0.05, 0.29, 0.4, 3.6, 0.36],
    [0.1, 0.28, 0.8, 4.2, 0.34],
    [0.15, 0.27, 1, 4.8, 0.32],
    [0.2, 0.25, 1, 5.3, 0.28],
    [0.25, 0.22, 1, 5.9, 0.22],
  ];
  for (let i = 0; i < lockSpecs.length; i++) {
    const [bx, by, side, phase, bz] = lockSpecs[i]!;
    const mesh = new THREE.Mesh(lockGeo, i % 2 === 0 ? fringeMat : woolMat);
    const baseRotX = -0.22 - (i % 3) * 0.06; // drapes gently down and slightly forward over eyes
    const baseRotZ = side * 0.14;
    const baseRotY = side * 0.12;
    mesh.position.set(bx, by - 0.12, bz);
    mesh.rotation.set(baseRotX, baseRotY, baseRotZ);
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
    lastTagKey: initialTagKey,
  };
}

/**
 * Optional hook: attaches a Blender 5.2.1 hero GLB inside the cow's articulated container
 * while keeping stop-motion bounce, contact shadow, and diegetic tags intact.
 */
export function attachOptionalCowGlb(rig: HighlandCowRig, template: THREE.Group): void {
  rig.bodyGroup.visible = false;
  for (const leg of rig.legs) leg.visible = false;
  const clone = template.clone(true);
  clone.name = "optional-hero-cow-glb";
  rig.scaleGroup.add(clone);
}

/** Animates the needle-felted Highland cow rig, including physical eye-fringe parting as `groomed` increases! */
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

  // Subtle stop-motion-friendly bounce with grounded contact shadow!
  const stepBounce = Math.abs(Math.sin(state.bobPhase)) * 0.058;
  const happyHop = state.happyTimer > 0 ? Math.abs(Math.sin(elapsed * 11)) * 0.095 : 0;
  const liftY = stepBounce + happyHop;
  rig.root.position.set(state.x, liftY, state.z);
  rig.root.rotation.y = state.yaw;
  rig.contactShadow.position.y = Math.max(0.02, 0.025 - liftY);
  rig.contactShadow.scale.set(0.88 * (1 - liftY * 0.45), 1.24 * (1 - liftY * 0.45), 1);

  // Alternating stout woolly leg stride
  const stride = Math.sin(state.bobPhase) * 0.42;
  rig.legs[0]!.rotation.x = stride;
  rig.legs[1]!.rotation.x = -stride;
  rig.legs[2]!.rotation.x = -stride;
  rig.legs[3]!.rotation.x = stride;

  // Deadpan eccentric head-tilt + dramatic snort toss when brushed!
  const snortPitch = state.snortTimer > 0 ? -Math.sin((state.snortTimer / 0.85) * Math.PI) * 0.34 : 0;
  const chaseLower = state.state === "chasing" ? 0.28 : 0;
  rig.headGroup.rotation.x = snortPitch + chaseLower + Math.sin(elapsed * 1.4 + state.x) * 0.035;
  rig.headGroup.rotation.z = state.headTilt;

  // Floppy ear flicks & happy tail swish
  const earPerk = state.snortTimer > 0 ? 0.22 : 0;
  rig.leftEar.rotation.z = -0.18 + earPerk + Math.sin(elapsed * 3.1 + state.z) * 0.08;
  rig.rightEar.rotation.z = 0.18 - earPerk - Math.sin(elapsed * 2.7 + state.x) * 0.08;
  const tailSpeed = 2.6 + (state.friendliness / 100) * 5.2;
  rig.tailGroup.rotation.z = Math.sin(elapsed * tailSpeed) * (0.2 + (state.friendliness / 100) * 0.28);

  // KEY MECHANIC: Shaggy Eye Fringe physically parts outward as `groomed` rises 0 -> 1, revealing both wide white eyes!
  const part = state.groomed;
  for (const lock of rig.fringeLocks) {
    const breeze = Math.sin(elapsed * 2.6 + lock.phase) * (0.09 - part * 0.035);
    const sideDir = lock.side === 0 ? (lock.phase > 2.8 ? 0.55 : -0.55) : lock.side;
    // Slide outward from center of brow & sweep open to the sides + lift slightly
    lock.mesh.position.x = lock.baseX + sideDir * part * 0.16;
    lock.mesh.position.y = lock.baseY + part * 0.09;
    lock.mesh.rotation.z = lock.baseRotZ + sideDir * part * 0.82 + breeze;
    lock.mesh.rotation.x = lock.baseRotX + part * 0.3;
  }

  // Hanging wool flanks sway in breeze and tidy slightly as cow is groomed
  for (let i = 0; i < rig.woolSkirts.length; i++) {
    const s = rig.woolSkirts[i]!;
    const side = i < 3 ? -1 : 1;
    s.rotation.z = side * (0.16 - part * 0.07) + Math.sin(state.bobPhase + i) * 0.05;
  }

  // Dramatic snort mist puffs on brush!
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
