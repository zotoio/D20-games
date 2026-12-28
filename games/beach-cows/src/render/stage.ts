import * as THREE from "three";
import { COWS, type CowKind } from "../content/cows.ts";
import { FOODS, type FoodKind } from "../content/foods.ts";
import { RIVALS, type RivalKind } from "../content/rivals.ts";
import { RULES } from "../content/rules.ts";
import type { BeachLayout } from "../world/beach.ts";

/** Read-only frame snapshot rendered by the grey-box stage (keeps `render` decoupled from `game`). */
export interface StageSnapshot {
  readonly elapsed: number;
  readonly tideZ: number;
  readonly tideRising: boolean;
  readonly player: {
    readonly x: number;
    readonly z: number;
    readonly yaw: number;
    readonly carrying: readonly FoodKind[];
    readonly dashTimer: number;
    readonly invulnTimer: number;
    readonly hopPhase: number;
  };
  readonly cows: readonly {
    readonly kind: CowKind;
    readonly x: number;
    readonly z: number;
    readonly yaw: number;
    readonly hunger: number;
    readonly state: "graze" | "chasing" | "departed";
    readonly happyTimer: number;
    readonly bobPhase: number;
  }[];
  readonly foods: readonly {
    readonly id: number;
    readonly kind: FoodKind;
    readonly x: number;
    readonly z: number;
    readonly age: number;
    readonly targetedByGullId: number | null;
  }[];
  readonly seagulls: readonly {
    readonly id: number;
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly yaw: number;
    readonly state: "patrol" | "swoop" | "grab" | "flee";
    readonly wingPhase: number;
    readonly carriedFood: FoodKind | null;
  }[];
  readonly rivals: readonly {
    readonly kind: RivalKind;
    readonly x: number;
    readonly z: number;
    readonly yaw: number;
    readonly state: "forage" | "deliver" | "aim";
    readonly carrying: FoodKind | null;
    readonly aimTimer: number;
    readonly aimYaw: number;
    readonly aimLocked: boolean;
    readonly blastFlashTimer: number;
    readonly blastYaw: number;
    readonly bobPhase: number;
  }[];
}

interface CowRig {
  readonly root: THREE.Group;
  readonly barGroup: THREE.Group;
  readonly barFill: THREE.Mesh;
  readonly barFillMat: THREE.MeshBasicMaterial;
  readonly chaseBadge: THREE.Mesh;
}

interface GullRig {
  readonly root: THREE.Group;
  readonly leftWing: THREE.Mesh;
  readonly rightWing: THREE.Mesh;
  readonly shadow: THREE.Mesh;
  readonly carried: THREE.Mesh;
  readonly carriedMat: THREE.MeshLambertMaterial;
}

interface RivalRig {
  readonly root: THREE.Group;
  readonly carryMesh: THREE.Mesh;
  readonly carryMat: THREE.MeshLambertMaterial;
  readonly warnBadge: THREE.Mesh;
  readonly coneGroup: THREE.Group;
  readonly coneMesh: THREE.Mesh;
  readonly coneMat: THREE.MeshBasicMaterial;
  readonly blastGroup: THREE.Group;
}

/** Flat grey-box Three.js stage for Beach Cows. Tracks every GPU allocation and frees it in `dispose()`. */
export class Stage {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.5, 180);
  private readonly owned: { dispose(): void }[] = [];

  private readonly water: THREE.Mesh;
  private readonly foam: THREE.Mesh;
  private readonly playerGroup: THREE.Group;
  private readonly playerCarryMeshes: THREE.Mesh[] = [];
  private readonly playerCarryMats: THREE.MeshLambertMaterial[] = [];
  private readonly cowRigs: CowRig[] = [];
  private readonly gullRigs: GullRig[] = [];
  private readonly rivalRigs: RivalRig[] = [];

  private readonly foodPool: { group: THREE.Group; base: THREE.Mesh; top: THREE.Mesh; baseMat: THREE.MeshLambertMaterial; topMat: THREE.MeshLambertMaterial; ring: THREE.Mesh }[] = [];

  constructor(renderer: THREE.WebGLRenderer, layout: BeachLayout) {
    this.renderer = renderer;
    this.scene.background = new THREE.Color(0x9bd0e4);
    this.camera.position.set(0, 26.5, 23.5);
    this.camera.lookAt(0, 0, -0.8);

    // Simple flat grey-box lighting (Stage 5 lighting polish deferred until after playtest).
    const sun = new THREE.DirectionalLight(0xfff7e6, 2.0);
    sun.position.set(14, 28, 12);
    const hemi = new THREE.HemisphereLight(0xd9f0fa, 0x8f7a54, 1.15);
    this.scene.add(sun, hemi);

    // 1. Beach zones (real metres, semantic flat colours).
    const width = RULES.beachHalfX * 2;
    const duneDepth = RULES.duneMaxZ - RULES.duneMinZ + 4;
    const duneFloor = this.box(width + 4, 0.8, duneDepth, 0x5c8f46);
    duneFloor.position.set(0, -0.35, (RULES.duneMinZ - 4 + RULES.duneMaxZ) * 0.5);

    const dryDepth = RULES.dryMaxZ - RULES.duneMaxZ;
    const drySand = this.box(width + 4, 0.6, dryDepth, 0xdcc58c);
    drySand.position.set(0, -0.3, (RULES.duneMaxZ + RULES.dryMaxZ) * 0.5);

    const wetDepth = RULES.waterOuterZ - RULES.dryMaxZ;
    const wetSand = this.box(width + 4, 0.56, wetDepth, 0xb59b67);
    wetSand.position.set(0, -0.32, (RULES.dryMaxZ + RULES.waterOuterZ) * 0.5);

    // Subtle tide-risk boundary marker strip between dry sand and wet tide zone.
    const boundaryLine = this.box(width, 0.04, 0.16, 0x998051);
    boundaryLine.position.set(0, 0.01, RULES.dryMaxZ);

    // Animated shallow ocean water plane + white surf foam edge.
    const waterDepth = RULES.waterOuterZ - RULES.tideHighZ + 6;
    this.water = this.box(width + 12, 0.25, waterDepth, 0x267591);
    this.water.position.set(0, -0.06, RULES.tideLowZ + waterDepth * 0.5);

    this.foam = this.box(width + 10, 0.08, 0.65, 0xe8f7fb);
    this.foam.position.set(0, 0.05, RULES.tideLowZ);

    // Simple dune border props (hay stacks, fence rail, driftwood blocks).
    for (const p of layout.props) {
      const color = p.kind === "duneBale" ? 0xcfa942 : p.kind === "duneFence" ? 0x8a6944 : 0x7a6a58;
      const m = this.box(p.width, p.height, p.depth, color);
      m.position.set(p.x, p.height * 0.5, p.z);
    }

    // 2. Player farmer (1.8 m tall flat grey-box rig).
    this.playerGroup = this.buildPlayerRig();
    this.scene.add(this.playerGroup);

    // 3. Three cows with floating hunger bars & defensive chase badges.
    for (const c of layout.cows) {
      const rig = this.buildCowRig(c.kind);
      rig.root.position.set(c.x, 0, c.z);
      this.scene.add(rig.root);
      this.cowRigs.push(rig);
    }

    // 4. Seagulls + ground shadow target rings.
    for (let i = 0; i < RULES.seagullCount; i++) {
      const rig = this.buildGullRig();
      this.scene.add(rig.root, rig.shadow);
      this.gullRigs.push(rig);
    }

    // 5. Competing farmers with shotguns and warning aim cones.
    for (const r of layout.rivals) {
      const rig = this.buildRivalRig(r.kind);
      rig.root.position.set(r.x, 0, r.z);
      this.scene.add(rig.root, rig.coneGroup, rig.blastGroup);
      this.rivalRigs.push(rig);
    }

    // 6. Pooled food meshes (seaweed, hay, grass) so no geometry is allocated during play.
    const poolSize = RULES.maxFoodOnBeach + 4;
    const baseGeo = this.track(new THREE.BoxGeometry(0.88, 0.34, 0.88));
    const topGeo = this.track(new THREE.BoxGeometry(0.62, 0.24, 0.62));
    const ringGeo = this.track(new THREE.RingGeometry(0.62, 0.86, 16));
    ringGeo.rotateX(-Math.PI * 0.5);
    const ringMat = this.track(new THREE.MeshBasicMaterial({ color: 0xffd147, side: THREE.DoubleSide }));
    for (let i = 0; i < poolSize; i++) {
      const group = new THREE.Group();
      const baseMat = this.track(new THREE.MeshLambertMaterial({ color: 0x6ab344 }));
      const topMat = this.track(new THREE.MeshLambertMaterial({ color: 0xa6e078 }));
      const base = new THREE.Mesh(baseGeo, baseMat);
      base.position.y = 0.18;
      const top = new THREE.Mesh(topGeo, topMat);
      top.position.y = 0.44;
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.y = 0.04;
      ring.visible = false;
      group.add(base, top, ring);
      group.visible = false;
      this.scene.add(group);
      this.foodPool.push({ group, base, top, baseMat, topMat, ring });
    }
  }

  sync(s: StageSnapshot): void {
    // 1. Tide water & foam strip.
    const waterDepth = RULES.waterOuterZ - RULES.tideHighZ + 6;
    this.water.position.z = s.tideZ + waterDepth * 0.5;
    this.foam.position.z = s.tideZ;
    this.foam.scale.z = s.tideRising ? 1.45 : 0.9;

    // 2. Player farmer & carried food stack.
    const hop = Math.abs(Math.sin(s.player.hopPhase)) * 0.16;
    this.playerGroup.position.set(s.player.x, hop, s.player.z);
    this.playerGroup.rotation.y = s.player.yaw;
    this.playerGroup.scale.set(
      s.player.dashTimer > 0 ? 0.88 : 1,
      s.player.dashTimer > 0 ? 0.92 : 1,
      s.player.dashTimer > 0 ? 1.25 : 1,
    );
    this.playerGroup.visible = s.player.invulnTimer <= 0 || Math.floor(s.player.invulnTimer * 16) % 2 === 0;

    for (let i = 0; i < this.playerCarryMeshes.length; i++) {
      const kind = s.player.carrying[i];
      const mesh = this.playerCarryMeshes[i]!;
      mesh.visible = kind !== undefined;
      if (kind !== undefined) {
        this.playerCarryMats[i]!.color.setHex(FOODS[kind].color);
      }
    }

    // 3. Three cows & floating hunger bars.
    for (let i = 0; i < s.cows.length; i++) {
      const cow = s.cows[i]!;
      const rig = this.cowRigs[i]!;
      const bounce = cow.happyTimer > 0 ? Math.abs(Math.sin(cow.happyTimer * 14)) * 0.35 : Math.abs(Math.sin(cow.bobPhase)) * 0.08;
      rig.root.position.set(cow.x, bounce, cow.z);
      rig.root.rotation.y = cow.yaw;
      rig.root.visible = cow.z > RULES.duneMinZ - 8;

      const pct = Math.max(0.03, cow.hunger / 100);
      rig.barGroup.rotation.y = -cow.yaw;
      rig.barFill.scale.x = pct;
      rig.barFill.position.x = -(1 - pct) * 0.85;
      rig.barFillMat.color.setHex(cow.hunger < 28 ? 0xe5483b : cow.hunger < 55 ? 0xe8a838 : 0x52c263);
      rig.chaseBadge.visible = cow.state === "chasing";
      if (rig.chaseBadge.visible) {
        rig.chaseBadge.rotation.y = s.elapsed * 5;
      }
    }

    // 4. Uncollected beach food items.
    for (let i = 0; i < this.foodPool.length; i++) {
      const slot = this.foodPool[i]!;
      const item = s.foods[i];
      if (!item) {
        slot.group.visible = false;
        continue;
      }
      const def = FOODS[item.kind];
      slot.group.visible = true;
      slot.group.position.set(item.x, Math.sin(s.elapsed * 3.5 + item.id) * 0.06, item.z);
      slot.baseMat.color.setHex(def.color);
      slot.topMat.color.setHex(def.accentColor);
      // Distinct flat grey-box proportions per food row (driven by washRisk/radius, never id string).
      slot.base.scale.set(def.radius * 1.9, def.washRisk ? 0.55 : 1.0, def.radius * 1.9);
      slot.top.scale.set(def.radius * 1.4, def.washRisk ? 0.65 : 1.0, def.radius * 1.4);
      slot.ring.visible = item.targetedByGullId !== null;
      if (slot.ring.visible) {
        const pulse = 1 + Math.sin(s.elapsed * 12) * 0.14;
        slot.ring.scale.set(pulse, 1, pulse);
      }
    }

    // 5. Seagulls.
    for (let i = 0; i < s.seagulls.length; i++) {
      const gull = s.seagulls[i]!;
      const rig = this.gullRigs[i]!;
      rig.root.position.set(gull.x, gull.y, gull.z);
      rig.root.rotation.y = gull.yaw;
      const flap = Math.sin(gull.wingPhase) * 0.55;
      rig.leftWing.rotation.z = flap;
      rig.rightWing.rotation.z = -flap;
      rig.shadow.position.set(gull.x, 0.04, gull.z);
      const shadowScale = Math.max(0.4, 1.3 - gull.y * 0.14);
      rig.shadow.scale.set(shadowScale, 1, shadowScale);
      rig.carried.visible = gull.carriedFood !== null;
      if (gull.carriedFood !== null) {
        rig.carriedMat.color.setHex(FOODS[gull.carriedFood].color);
      }
    }

    // 6. Competing farmers with shotguns & telegraphed warning cones.
    for (let i = 0; i < s.rivals.length; i++) {
      const rival = s.rivals[i]!;
      const rig = this.rivalRigs[i]!;
      const bob = rival.state === "aim" ? 0 : Math.abs(Math.sin(rival.bobPhase)) * 0.1;
      rig.root.position.set(rival.x, bob, rival.z);
      rig.root.rotation.y = rival.yaw;

      rig.carryMesh.visible = rival.carrying !== null;
      if (rival.carrying !== null) {
        rig.carryMat.color.setHex(FOODS[rival.carrying].color);
      }

      const aiming = rival.state === "aim";
      rig.warnBadge.visible = aiming;
      rig.coneGroup.visible = aiming;
      if (aiming) {
        rig.coneGroup.position.set(rival.x, 0.06, rival.z);
        rig.coneGroup.rotation.y = rival.aimYaw;
        const pulse = 0.55 + Math.abs(Math.sin(s.elapsed * (rival.aimLocked ? 28 : 12))) * 0.35;
        rig.coneMat.color.setHex(rival.aimLocked ? 0xff2b2b : 0xff8d24);
        rig.coneMat.opacity = pulse * 0.55;
        rig.warnBadge.position.y = 2.35 + Math.sin(s.elapsed * 20) * 0.12;
      }

      rig.blastGroup.visible = rival.blastFlashTimer > 0;
      if (rival.blastFlashTimer > 0) {
        rig.blastGroup.position.set(rival.x, 0.95, rival.z);
        rig.blastGroup.rotation.y = rival.blastYaw;
        const t = 1 - rival.blastFlashTimer / 0.28;
        const sc = 0.65 + t * 0.85;
        rig.blastGroup.scale.set(sc, sc, sc);
      }
    }
  }

  resize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    for (const item of this.owned) item.dispose();
    this.owned.length = 0;
    this.scene.clear();
  }

  private track<T extends { dispose(): void }>(res: T): T {
    this.owned.push(res);
    return res;
  }

  private box(w: number, h: number, d: number, color: number, addToScene = true): THREE.Mesh {
    const geo = this.track(new THREE.BoxGeometry(w, h, d));
    const mat = this.track(new THREE.MeshLambertMaterial({ color }));
    const mesh = new THREE.Mesh(geo, mat);
    if (addToScene) this.scene.add(mesh);
    return mesh;
  }

  private buildPlayerRig(): THREE.Group {
    const g = new THREE.Group();
    const torso = this.box(0.86, 0.95, 0.62, 0x2b7dd6, false);
    torso.position.y = 0.82;
    const legs = this.box(0.7, 0.45, 0.48, 0x254978, false);
    legs.position.y = 0.24;
    const head = this.box(0.56, 0.54, 0.54, 0xf2cfa6, false);
    head.position.y = 1.56;
    const hatBrim = this.box(1.12, 0.1, 1.12, 0xeec95d, false);
    hatBrim.position.y = 1.84;
    const hatTop = this.box(0.62, 0.28, 0.62, 0xdfb440, false);
    hatTop.position.y = 2.02;
    g.add(legs, torso, head, hatBrim, hatTop);

    // Visual carried-food slots stacked in front of the farmer.
    const carryGeo = this.track(new THREE.BoxGeometry(0.52, 0.34, 0.52));
    for (let i = 0; i < RULES.playerCarryLimit; i++) {
      const mat = this.track(new THREE.MeshLambertMaterial({ color: 0x2a8f5c }));
      const mesh = new THREE.Mesh(carryGeo, mat);
      mesh.position.set(0, 0.92 + i * 0.38, 0.62);
      mesh.visible = false;
      g.add(mesh);
      this.playerCarryMeshes.push(mesh);
      this.playerCarryMats.push(mat);
    }
    return g;
  }

  private buildCowRig(kind: CowKind): CowRig {
    const def = COWS[kind];
    const root = new THREE.Group();

    // Boxy cow body (approx 2.1 m long x 1.35 m tall).
    const body = this.box(1.12, 0.88, 1.95, def.coatColor, false);
    body.position.y = 0.92;
    const patchA = this.box(1.16, 0.46, 0.66, def.patchColor, false);
    patchA.position.set(0, 0.98, -0.25);
    const patchB = this.box(1.16, 0.38, 0.48, def.patchColor, false);
    patchB.position.set(0, 0.82, 0.48);
    const head = this.box(0.76, 0.68, 0.72, def.coatColor, false);
    head.position.set(0, 1.24, 1.18);
    const snout = this.box(0.62, 0.34, 0.34, 0xe8b5b0, false);
    snout.position.set(0, 1.06, 1.56);
    const hornL = this.box(0.14, 0.26, 0.14, 0xd8cdb8, false);
    hornL.position.set(-0.34, 1.66, 1.15);
    const hornR = this.box(0.14, 0.26, 0.14, 0xd8cdb8, false);
    hornR.position.set(0.34, 1.66, 1.15);

    const legGeo = this.track(new THREE.BoxGeometry(0.24, 0.56, 0.24));
    const legMat = this.track(new THREE.MeshLambertMaterial({ color: def.patchColor }));
    for (const [lx, lz] of [
      [-0.38, -0.68],
      [0.38, -0.68],
      [-0.38, 0.68],
      [0.38, 0.68],
    ] as const) {
      const leg = new THREE.Mesh(legGeo, legMat);
      leg.position.set(lx, 0.28, lz);
      root.add(leg);
    }

    // Floating hunger bar above the cow (counter-rotated each frame so it always faces the camera cleanly).
    const barGroup = new THREE.Group();
    barGroup.position.set(0, 2.35, 0);
    const barBgGeo = this.track(new THREE.BoxGeometry(1.78, 0.24, 0.08));
    const barBgMat = this.track(new THREE.MeshBasicMaterial({ color: 0x1c2529 }));
    const barBg = new THREE.Mesh(barBgGeo, barBgMat);

    const barFillGeo = this.track(new THREE.BoxGeometry(1.7, 0.16, 0.1));
    const barFillMat = this.track(new THREE.MeshBasicMaterial({ color: 0x52c263 }));
    const barFill = new THREE.Mesh(barFillGeo, barFillMat);
    barFill.position.set(0, 0, 0.02);
    barGroup.add(barBg, barFill);

    // Defensive chase badge (bright gold diamond over head when chasing a gull).
    const badgeGeo = this.track(new THREE.OctahedronGeometry(0.32));
    const badgeMat = this.track(new THREE.MeshBasicMaterial({ color: 0xffd642 }));
    const chaseBadge = new THREE.Mesh(badgeGeo, badgeMat);
    chaseBadge.position.set(0, 2.85, 0);
    chaseBadge.visible = false;

    root.add(body, patchA, patchB, head, snout, hornL, hornR, barGroup, chaseBadge);
    return { root, barGroup, barFill, barFillMat, chaseBadge };
  }

  private buildGullRig(): GullRig {
    const root = new THREE.Group();
    const body = this.box(0.46, 0.34, 0.88, 0xf7f9fb, false);
    const beak = this.box(0.18, 0.14, 0.34, 0xf0ad2e, false);
    beak.position.set(0, -0.02, 0.56);

    const wingGeo = this.track(new THREE.BoxGeometry(0.95, 0.08, 0.42));
    const wingMat = this.track(new THREE.MeshLambertMaterial({ color: 0xd5dfe6 }));
    const leftWing = new THREE.Mesh(wingGeo, wingMat);
    leftWing.position.set(-0.62, 0.06, 0);
    const rightWing = new THREE.Mesh(wingGeo, wingMat);
    rightWing.position.set(0.62, 0.06, 0);

    const carriedGeo = this.track(new THREE.BoxGeometry(0.36, 0.24, 0.36));
    const carriedMat = this.track(new THREE.MeshLambertMaterial({ color: 0x2a8f5c }));
    const carried = new THREE.Mesh(carriedGeo, carriedMat);
    carried.position.set(0, -0.32, 0.1);
    carried.visible = false;

    root.add(body, beak, leftWing, rightWing, carried);

    const shadowGeo = this.track(new THREE.CircleGeometry(0.65, 16));
    shadowGeo.rotateX(-Math.PI * 0.5);
    const shadowMat = this.track(new THREE.MeshBasicMaterial({ color: 0x1a262c, transparent: true, opacity: 0.35 }));
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    return { root, leftWing, rightWing, shadow, carried, carriedMat };
  }

  private buildRivalRig(kind: RivalKind): RivalRig {
    const def = RIVALS[kind];
    const root = new THREE.Group();

    const legs = this.box(0.68, 0.46, 0.48, 0x383635, false);
    legs.position.y = 0.24;
    const torso = this.box(0.9, 0.96, 0.64, def.coatColor, false);
    torso.position.y = 0.84;
    const head = this.box(0.54, 0.52, 0.54, 0xe8c29a, false);
    head.position.y = 1.56;
    const hatBrim = this.box(1.18, 0.1, 1.18, def.hatColor, false);
    hatBrim.position.y = 1.84;
    const hatCrown = this.box(0.64, 0.32, 0.64, def.hatColor, false);
    hatCrown.position.y = 2.04;

    // Stylized blocky double-barrel shotgun held clearly forward.
    const stock = this.box(0.18, 0.22, 0.64, 0x6e4729, false);
    stock.position.set(0.52, 0.98, 0.38);
    const barrelL = this.box(0.09, 0.1, 1.15, 0x2c3035, false);
    barrelL.position.set(0.47, 1.04, 1.02);
    const barrelR = this.box(0.09, 0.1, 1.15, 0x2c3035, false);
    barrelR.position.set(0.57, 1.04, 1.02);

    const carryGeo = this.track(new THREE.BoxGeometry(0.48, 0.36, 0.48));
    const carryMat = this.track(new THREE.MeshLambertMaterial({ color: 0x2a8f5c }));
    const carryMesh = new THREE.Mesh(carryGeo, carryMat);
    carryMesh.position.set(0, 1.05, -0.52);
    carryMesh.visible = false;

    // Floating exclamation warning block above rival hat while aiming.
    const warnBadge = this.box(0.28, 0.62, 0.28, 0xff2b2b, false);
    warnBadge.position.set(0, 2.55, 0);
    warnBadge.visible = false;

    root.add(legs, torso, head, hatBrim, hatCrown, stock, barrelL, barrelR, carryMesh, warnBadge);

    // Ground-projected shotgun warning wedge (clear telegraph before firing!).
    const coneGroup = new THREE.Group();
    const wedgeShape = new THREE.Shape();
    wedgeShape.moveTo(0, 0);
    const segs = 12;
    for (let i = 0; i <= segs; i++) {
      const a = -def.coneHalfAngle + (i / segs) * def.coneHalfAngle * 2;
      wedgeShape.lineTo(Math.sin(a) * def.blastRange, Math.cos(a) * def.blastRange);
    }
    wedgeShape.closePath();
    const coneGeo = this.track(new THREE.ShapeGeometry(wedgeShape));
    // ShapeGeometry lies in XY; rotate so +Y maps to +Z on the beach ground plane.
    coneGeo.rotateX(Math.PI * 0.5);
    const coneMat = this.track(new THREE.MeshBasicMaterial({ color: 0xff8d24, transparent: true, opacity: 0.42, side: THREE.DoubleSide }));
    const coneMesh = new THREE.Mesh(coneGeo, coneMat);
    coneGroup.add(coneMesh);
    coneGroup.visible = false;

    // Stylized non-graphic cartoonish blast puff cluster shown briefly on firing.
    const blastGroup = new THREE.Group();
    const puffGeo = this.track(new THREE.BoxGeometry(0.6, 0.45, 0.6));
    const puffMatA = this.track(new THREE.MeshBasicMaterial({ color: 0xffe46b }));
    const puffMatB = this.track(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    for (const [px, pz, mat] of [
      [0, 1.8, puffMatA],
      [-0.65, 3.2, puffMatB],
      [0.65, 3.2, puffMatB],
      [0, 4.6, puffMatA],
    ] as const) {
      const puff = new THREE.Mesh(puffGeo, mat);
      puff.position.set(px, 0, pz);
      blastGroup.add(puff);
    }
    blastGroup.visible = false;

    return { root, carryMesh, carryMat, warnBadge, coneGroup, coneMesh, coneMat, blastGroup };
  }
}
