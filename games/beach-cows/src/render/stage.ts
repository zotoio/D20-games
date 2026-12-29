import * as THREE from "three";
import { COWS, type CowKind } from "../content/cows.ts";
import { FOODS, type FoodKind } from "../content/foods.ts";
import { RIVALS, type RivalKind } from "../content/rivals.ts";
import { RULES } from "../content/rules.ts";
import type { Chapter } from "../content/story.ts";
import type { BeachLayout } from "../world/beach.ts";

/** Read-only frame snapshot rendered by the grey-box stage (keeps `render` decoupled from `game`). */
export interface StageSnapshot {
  readonly elapsed: number;
  readonly chapter: Chapter;
  readonly gateOpen: boolean;
  readonly tideZ: number;
  readonly tideRising: boolean;
  readonly player: {
    readonly x: number;
    readonly z: number;
    readonly yaw: number;
    readonly pitch: number;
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
    readonly state: "graze" | "chasing" | "departed" | "escort";
    readonly happyTimer: number;
    readonly bobPhase: number;
    readonly playerFeeds: number;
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
    readonly state: "forage" | "deliver" | "aim" | "hidden";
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
  readonly nameSprite: THREE.Sprite;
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
  readonly aimSprite: THREE.Sprite;
}

/** Flat grey-box Three.js first-person stage for Beach Cows. Tracks every GPU allocation and frees it in `dispose()`. */
export class Stage {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.08, 220);
  private readonly owned: { dispose(): void }[] = [];

  private readonly water: THREE.Mesh;
  private readonly foam: THREE.Mesh;
  private readonly handsGroup: THREE.Group;
  private readonly handCarryMeshes: THREE.Mesh[] = [];
  private readonly handCarryMats: THREE.MeshLambertMaterial[] = [];
  private readonly cowRigs: CowRig[] = [];
  private readonly gullRigs: GullRig[] = [];
  private readonly rivalRigs: RivalRig[] = [];
  private readonly gateBanner: THREE.Mesh;
  private readonly gateBannerMat: THREE.MeshBasicMaterial;
  private readonly truckGroup: THREE.Group;
  private readonly fairSignSprite: THREE.Sprite;
  private readonly goldenBell: THREE.Mesh;
  private readonly foodPool: {
    group: THREE.Group;
    base: THREE.Mesh;
    top: THREE.Mesh;
    baseMat: THREE.MeshLambertMaterial;
    topMat: THREE.MeshLambertMaterial;
    ring: THREE.Mesh;
  }[] = [];
  private readonly propMeshes: { mesh: THREE.Mesh; kind: BeachLayout["props"][number]["kind"] }[] = [];

  constructor(renderer: THREE.WebGLRenderer, layout: BeachLayout) {
    this.renderer = renderer;
    this.scene.background = new THREE.Color(0x9bd0e4);
    this.scene.fog = new THREE.Fog(0x9bd0e4, 28, 95);
    this.camera.rotation.order = "YXZ";

    const sun = new THREE.DirectionalLight(0xfff7e6, 2.0);
    sun.position.set(14, 28, 12);
    const hemi = new THREE.HemisphereLight(0xd9f0fa, 0x8f7a54, 1.15);
    this.scene.add(sun, hemi);

    const width = RULES.beachHalfX * 2;

    // Farmyard grass north of the coastal path.
    const farmDepth = RULES.farmMaxZ - RULES.farmMinZ + 2;
    const farmFloor = this.box(width + 8, 0.7, farmDepth, 0x4f8a3f);
    farmFloor.position.set(0, -0.32, (RULES.farmMinZ + RULES.farmMaxZ) * 0.5);

    // Coastal path strip.
    const pathDepth = RULES.duneMinZ - RULES.farmMaxZ;
    const pathFloor = this.box(10, 0.55, pathDepth, 0xc2a36a);
    pathFloor.position.set(0, -0.28, (RULES.farmMaxZ + RULES.duneMinZ) * 0.5);
    const pathEdgeL = this.box(3.5, 0.7, pathDepth, 0x5c8f46);
    pathEdgeL.position.set(-6.5, -0.3, (RULES.farmMaxZ + RULES.duneMinZ) * 0.5);
    const pathEdgeR = this.box(3.5, 0.7, pathDepth, 0x5c8f46);
    pathEdgeR.position.set(6.5, -0.3, (RULES.farmMaxZ + RULES.duneMinZ) * 0.5);

    const duneDepth = RULES.duneMaxZ - RULES.duneMinZ + 2;
    const duneFloor = this.box(width + 4, 0.8, duneDepth, 0x5c8f46);
    duneFloor.position.set(0, -0.35, (RULES.duneMinZ + RULES.duneMaxZ) * 0.5);

    const dryDepth = RULES.dryMaxZ - RULES.duneMaxZ;
    const drySand = this.box(width + 4, 0.6, dryDepth, 0xdcc58c);
    drySand.position.set(0, -0.3, (RULES.duneMaxZ + RULES.dryMaxZ) * 0.5);

    const wetDepth = RULES.waterOuterZ - RULES.dryMaxZ;
    const wetSand = this.box(width + 4, 0.56, wetDepth, 0xb59b67);
    wetSand.position.set(0, -0.32, (RULES.dryMaxZ + RULES.waterOuterZ) * 0.5);

    const boundaryLine = this.box(width, 0.04, 0.16, 0x998051);
    boundaryLine.position.set(0, 0.01, RULES.dryMaxZ);

    const waterDepth = RULES.waterOuterZ - RULES.tideHighZ + 6;
    this.water = this.box(width + 12, 0.25, waterDepth, 0x267591);
    this.water.position.set(0, -0.06, RULES.tideLowZ + waterDepth * 0.5);

    this.foam = this.box(width + 10, 0.08, 0.65, 0xe8f7fb);
    this.foam.position.set(0, 0.05, RULES.tideLowZ);

    for (const p of layout.props) {
      const color =
        p.kind === "duneBale" || p.kind === "fairSign"
          ? 0xcfa942
          : p.kind === "farmBarn"
            ? 0x8b4f2f
            : p.kind === "gatePost"
              ? 0xd8c27a
              : p.kind === "truck"
                ? 0x3d6ea5
                : p.kind === "pathRock"
                  ? 0x7a756c
                  : p.kind === "farmFence" || p.kind === "duneFence"
                    ? 0x8a6944
                    : 0x7a6a58;
      const m = this.box(p.width, p.height, p.depth, color);
      m.position.set(p.x, p.height * 0.5, p.z);
      this.propMeshes.push({ mesh: m, kind: p.kind });
    }

    this.gateBannerMat = this.track(new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.92 }));
    const bannerGeo = this.track(new THREE.BoxGeometry(RULES.gateHalfWidth * 2 - 0.4, 0.55, 0.12));
    this.gateBanner = new THREE.Mesh(bannerGeo, this.gateBannerMat);
    this.gateBanner.position.set(RULES.gateX, 2.55, RULES.gateZ);
    this.gateBanner.visible = false;
    this.scene.add(this.gateBanner);

    this.truckGroup = new THREE.Group();
    const truckBody = this.box(3.4, 1.6, 5.0, 0x3d6ea5, false);
    truckBody.position.y = 1.1;
    const truckCab = this.box(3.0, 1.2, 2.0, 0x2f5478, false);
    truckCab.position.set(0, 2.0, -1.4);
    this.truckGroup.add(truckBody, truckCab);
    this.truckGroup.position.set(RULES.gateX - 6.5, 0, RULES.gateZ - 2.2);
    this.truckGroup.visible = false;
    this.scene.add(this.truckGroup);

    this.fairSignSprite = this.makeTextSprite("SEASIDE FAIR\nGolden Bell Contest", "#1c2a22", "#ffe08a", 512, 220);
    this.fairSignSprite.position.set(0, 3.1, RULES.duneMinZ + 0.1);
    this.fairSignSprite.scale.set(5.2, 2.2, 1);
    this.scene.add(this.fairSignSprite);

    const bellGeo = this.track(new THREE.SphereGeometry(0.55, 12, 10));
    const bellMat = this.track(new THREE.MeshLambertMaterial({ color: 0xffd24a }));
    this.goldenBell = new THREE.Mesh(bellGeo, bellMat);
    this.goldenBell.position.set(RULES.gateX, 1.4, RULES.gateZ - 0.8);
    this.goldenBell.visible = false;
    this.scene.add(this.goldenBell);

    // First-person hands + carried food (parented to camera).
    this.handsGroup = new THREE.Group();
    const armL = this.box(0.18, 0.18, 0.55, 0xf2cfa6, false);
    armL.position.set(-0.28, -0.28, -0.55);
    const armR = this.box(0.18, 0.18, 0.55, 0xf2cfa6, false);
    armR.position.set(0.28, -0.28, -0.55);
    this.handsGroup.add(armL, armR);
    const carryGeo = this.track(new THREE.BoxGeometry(0.28, 0.2, 0.28));
    for (let i = 0; i < RULES.playerCarryLimit; i++) {
      const mat = this.track(new THREE.MeshLambertMaterial({ color: 0x2a8f5c }));
      const mesh = new THREE.Mesh(carryGeo, mat);
      mesh.position.set(-0.12 + i * 0.28, -0.18, -0.85);
      mesh.visible = false;
      this.handsGroup.add(mesh);
      this.handCarryMeshes.push(mesh);
      this.handCarryMats.push(mat);
    }
    this.camera.add(this.handsGroup);
    this.scene.add(this.camera);

    for (const c of layout.farmCows) {
      const rig = this.buildCowRig(c.kind);
      rig.root.position.set(c.x, 0, c.z);
      this.scene.add(rig.root);
      this.cowRigs.push(rig);
    }

    for (let i = 0; i < RULES.seagullCount; i++) {
      const rig = this.buildGullRig();
      this.scene.add(rig.root, rig.shadow);
      this.gullRigs.push(rig);
    }

    for (const r of layout.rivals) {
      const rig = this.buildRivalRig(r.kind);
      rig.root.position.set(r.x, 0, r.z);
      this.scene.add(rig.root, rig.coneGroup, rig.blastGroup);
      this.rivalRigs.push(rig);
    }

    const poolSize = RULES.maxFoodOnBeach + 8;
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
    const waterDepth = RULES.waterOuterZ - RULES.tideHighZ + 6;
    this.water.position.z = s.tideZ + waterDepth * 0.5;
    this.foam.position.z = s.tideZ;
    this.foam.scale.z = s.tideRising ? 1.45 : 0.9;

    // First-person camera at eye height.
    const bob = Math.abs(Math.sin(s.player.hopPhase)) * (s.player.dashTimer > 0 ? 0.08 : 0.04);
    this.camera.position.set(s.player.x, RULES.eyeHeight + bob, s.player.z);
    this.camera.rotation.y = s.player.yaw;
    this.camera.rotation.x = s.player.pitch;

    const flash = s.player.invulnTimer > 0 && Math.floor(s.player.invulnTimer * 16) % 2 === 0;
    this.handsGroup.visible = !flash;
    for (let i = 0; i < this.handCarryMeshes.length; i++) {
      const kind = s.player.carrying[i];
      const mesh = this.handCarryMeshes[i]!;
      mesh.visible = kind !== undefined;
      if (kind !== undefined) this.handCarryMats[i]!.color.setHex(FOODS[kind].color);
    }

    this.gateBanner.visible = s.gateOpen;
    this.truckGroup.visible = s.gateOpen || s.chapter === "ending";
    this.goldenBell.visible = s.chapter === "ending";
    if (s.gateOpen) {
      this.gateBannerMat.color.setHex(Math.floor(s.elapsed * 6) % 2 === 0 ? 0xffe08a : 0xfff6c8);
      this.gateBanner.position.y = 2.55 + Math.sin(s.elapsed * 4) * 0.08;
    }
    for (const prop of this.propMeshes) {
      if (prop.kind === "gatePost" && s.gateOpen) {
        (prop.mesh.material as THREE.MeshLambertMaterial).color.setHex(Math.floor(s.elapsed * 8) % 2 === 0 ? 0xffe08a : 0xfff3b0);
      }
      if (prop.kind === "truck") prop.mesh.visible = false; // use truckGroup instead
    }

    for (let i = 0; i < s.cows.length; i++) {
      const cow = s.cows[i]!;
      const rig = this.cowRigs[i]!;
      const bounce = cow.happyTimer > 0 ? Math.abs(Math.sin(cow.happyTimer * 14)) * 0.35 : Math.abs(Math.sin(cow.bobPhase)) * 0.08;
      rig.root.position.set(cow.x, bounce, cow.z);
      rig.root.rotation.y = cow.yaw;
      rig.root.visible = cow.state !== "departed" || cow.z > RULES.farmMinZ - 6;

      // Billboard hunger bar toward the camera for first-person readability.
      rig.barGroup.quaternion.copy(this.camera.quaternion);
      const pct = Math.max(0.03, cow.hunger / 100);
      rig.barFill.scale.x = pct;
      rig.barFill.position.x = -(1 - pct) * 0.85;
      rig.barFillMat.color.setHex(cow.hunger < 28 ? 0xe5483b : cow.hunger < 55 ? 0xe8a838 : 0x52c263);
      rig.chaseBadge.visible = cow.state === "chasing";
      if (rig.chaseBadge.visible) rig.chaseBadge.rotation.y = s.elapsed * 5;
      // Scale bars up slightly when far so FP players can still spot hunger.
      const dist = Math.hypot(cow.x - s.player.x, cow.z - s.player.z);
      const barScale = clamp(0.85 + dist * 0.035, 0.85, 1.85);
      rig.barGroup.scale.set(barScale, barScale, barScale);
    }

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
      slot.base.scale.set(def.radius * 1.9, def.washRisk ? 0.55 : 1.0, def.radius * 1.9);
      slot.top.scale.set(def.radius * 1.4, def.washRisk ? 0.65 : 1.0, def.radius * 1.4);
      slot.ring.visible = item.targetedByGullId !== null;
      if (slot.ring.visible) {
        const pulse = 1 + Math.sin(s.elapsed * 12) * 0.14;
        slot.ring.scale.set(pulse, 1, pulse);
      }
    }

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
      if (gull.carriedFood !== null) rig.carriedMat.color.setHex(FOODS[gull.carriedFood].color);
    }

    for (let i = 0; i < s.rivals.length; i++) {
      const rival = s.rivals[i]!;
      const rig = this.rivalRigs[i]!;
      const hidden = rival.state === "hidden";
      rig.root.visible = !hidden;
      const bob = rival.state === "aim" ? 0 : Math.abs(Math.sin(rival.bobPhase)) * 0.1;
      rig.root.position.set(rival.x, bob, rival.z);
      rig.root.rotation.y = rival.yaw;

      rig.carryMesh.visible = rival.carrying !== null;
      if (rival.carrying !== null) rig.carryMat.color.setHex(FOODS[rival.carrying].color);

      const aiming = rival.state === "aim";
      rig.warnBadge.visible = aiming;
      rig.coneGroup.visible = aiming;
      rig.aimSprite.visible = aiming;
      if (aiming) {
        rig.coneGroup.position.set(rival.x, 0.06, rival.z);
        rig.coneGroup.rotation.y = rival.aimYaw;
        const pulse = 0.55 + Math.abs(Math.sin(s.elapsed * (rival.aimLocked ? 28 : 12))) * 0.35;
        rig.coneMat.color.setHex(rival.aimLocked ? 0xff2b2b : 0xff8d24);
        rig.coneMat.opacity = pulse * 0.55;
        rig.warnBadge.position.y = 2.35 + Math.sin(s.elapsed * 20) * 0.12;
        rig.aimSprite.position.set(rival.x, 3.1, rival.z);
        const aimLabel = rival.aimLocked ? "LOCKED — DASH!" : "SHOTGUN!";
        // Keep sprite facing camera; text is baked once as generic warn (color pulse via scale).
        const pulseScale = 1.6 + pulse * 0.35;
        rig.aimSprite.scale.set(pulseScale * 1.8, pulseScale * 0.7, 1);
        void aimLabel;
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

  private makeTextSprite(text: string, bg: string, fg: string, w: number, h: number): THREE.Sprite {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = fg;
      ctx.lineWidth = 8;
      ctx.strokeRect(6, 6, w - 12, h - 12);
      ctx.fillStyle = fg;
      ctx.font = "bold 42px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const lines = text.split("\n");
      lines.forEach((line, i) => {
        ctx.fillText(line, w / 2, h / 2 + (i - (lines.length - 1) / 2) * 52);
      });
    }
    const tex = this.track(new THREE.CanvasTexture(canvas));
    const mat = this.track(new THREE.SpriteMaterial({ map: tex, transparent: true }));
    return new THREE.Sprite(mat);
  }

  private buildCowRig(kind: CowKind): CowRig {
    const def = COWS[kind];
    const root = new THREE.Group();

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

    const barGroup = new THREE.Group();
    barGroup.position.set(0, 2.55, 0);
    const barBgGeo = this.track(new THREE.BoxGeometry(1.78, 0.28, 0.08));
    const barBgMat = this.track(new THREE.MeshBasicMaterial({ color: 0x1c2529 }));
    const barBg = new THREE.Mesh(barBgGeo, barBgMat);
    const barFillGeo = this.track(new THREE.BoxGeometry(1.7, 0.2, 0.1));
    const barFillMat = this.track(new THREE.MeshBasicMaterial({ color: 0x52c263 }));
    const barFill = new THREE.Mesh(barFillGeo, barFillMat);
    barFill.position.set(0, 0, 0.02);
    barGroup.add(barBg, barFill);

    const badgeGeo = this.track(new THREE.OctahedronGeometry(0.38));
    const badgeMat = this.track(new THREE.MeshBasicMaterial({ color: 0xffd642 }));
    const chaseBadge = new THREE.Mesh(badgeGeo, badgeMat);
    chaseBadge.position.set(0, 3.15, 0);
    chaseBadge.visible = false;

    const nameSprite = this.makeTextSprite(def.name, "#142028", "#e8f6ff", 256, 96);
    nameSprite.position.set(0, 3.55, 0);
    nameSprite.scale.set(1.8, 0.65, 1);

    root.add(body, patchA, patchB, head, snout, hornL, hornR, barGroup, chaseBadge, nameSprite);
    return { root, barGroup, barFill, barFillMat, chaseBadge, nameSprite };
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

    const warnBadge = this.box(0.28, 0.62, 0.28, 0xff2b2b, false);
    warnBadge.position.set(0, 2.55, 0);
    warnBadge.visible = false;

    root.add(legs, torso, head, hatBrim, hatCrown, stock, barrelL, barrelR, carryMesh, warnBadge);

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
    coneGeo.rotateX(Math.PI * 0.5);
    const coneMat = this.track(new THREE.MeshBasicMaterial({ color: 0xff8d24, transparent: true, opacity: 0.42, side: THREE.DoubleSide }));
    const coneMesh = new THREE.Mesh(coneGeo, coneMat);
    coneGroup.add(coneMesh);
    coneGroup.visible = false;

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

    const aimSprite = this.makeTextSprite("SHOTGUN!", "#5a1010", "#ffe08a", 256, 96);
    aimSprite.position.set(0, 3.1, 0);
    aimSprite.scale.set(2.2, 0.8, 1);
    aimSprite.visible = false;
    this.scene.add(aimSprite);

    return { root, carryMesh, carryMat, warnBadge, coneGroup, coneMesh, coneMat, blastGroup, aimSprite };
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
