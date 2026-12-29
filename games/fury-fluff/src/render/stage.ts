import type { AdaptiveView, QualityPresetId } from "@demos/quality";
import * as THREE from "three";
import { MOWERS, OBSTACLES, RIVALS } from "../content/entities.ts";
import { PALETTE } from "../content/palette.ts";
import { TUNING } from "../content/tuning.ts";
import type { FuryFluffSim, SimEvent } from "../game/types.ts";

interface Spark {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface PatchVisual {
  group: THREE.Group;
  disc: THREE.Mesh;
  ring: THREE.Mesh;
  flowers: THREE.Group;
}

interface MowerVisual {
  group: THREE.Group;
  body: THREE.Mesh;
  beacon: THREE.Mesh;
  blade: THREE.Mesh;
  bodyMat: THREE.MeshLambertMaterial;
}

interface RivalVisual {
  group: THREE.Group;
  puff: THREE.Group;
  stars: THREE.Group;
  telegraph: THREE.Group;
  bodyMat: THREE.MeshLambertMaterial;
}

const SPARK_POOL_SIZE = 36;

interface FluffQualityConfig {
  far: number;
  fogNear: number;
  fogFar: number;
  sparks: number;
  maxRatio: number;
}

/** Ultra keeps the grey-box meadow. Mobile pulls fog in so the shorter far plane never pops. */
export const FLUFF_QUALITY_CONFIGS: Readonly<Record<QualityPresetId, FluffQualityConfig>> = {
  mobile: { far: 92, fogNear: 22, fogFar: 48, sparks: 16, maxRatio: 1.5 },
  low: { far: 100, fogNear: 24, fogFar: 52, sparks: 16, maxRatio: 1.0 },
  medium: { far: 120, fogNear: 28, fogFar: 62, sparks: 24, maxRatio: 1.35 },
  high: { far: 132, fogNear: 32, fogFar: 68, sparks: 32, maxRatio: 1.75 },
  ultra: { far: 140, fogNear: 34, fogFar: 72, sparks: 36, maxRatio: 2.0 },
};

/**
 * Stage 2 grey-box 3D renderer: plain semantic shapes, expressive fluff puff scaling,
 * spinning mower beacons, bright dashed rival charge telegraphs, and full GPU disposal.
 */
export class MeadowStage {
  readonly quality: QualityPresetId;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(44, 16 / 9, 0.5, 140);
  private readonly sparkBudget: number;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private readonly shared: {
    sphere: THREE.SphereGeometry;
    box: THREE.BoxGeometry;
    cylinder: THREE.CylinderGeometry;
    octa: THREE.OctahedronGeometry;
    ring: THREE.RingGeometry;
    dash: THREE.PlaneGeometry;
    seedMat: THREE.MeshLambertMaterial;
    damagedMat: THREE.MeshLambertMaterial;
    restoredMat: THREE.MeshLambertMaterial;
    ringMat: THREE.MeshBasicMaterial;
    bloomMat: THREE.MeshLambertMaterial;
    stemMat: THREE.MeshLambertMaterial;
    dangerMat: THREE.MeshBasicMaterial;
    bladeMat: THREE.MeshLambertMaterial;
    starMat: THREE.MeshBasicMaterial;
    telegraphMat: THREE.MeshBasicMaterial;
    crateMat: THREE.MeshLambertMaterial;
    hedgeMat: THREE.MeshLambertMaterial;
    sparkGoldMat: THREE.MeshBasicMaterial;
    sparkRedMat: THREE.MeshBasicMaterial;
    sparkGreenMat: THREE.MeshBasicMaterial;
  };

  private readonly playerGroup = new THREE.Group();
  private readonly playerPuff = new THREE.Group();
  private readonly playerMat: THREE.MeshLambertMaterial;
  private readonly playerBrowL: THREE.Mesh;
  private readonly playerBrowR: THREE.Mesh;
  private readonly carriedSeeds: THREE.Mesh[] = [];
  private readonly tauntRing: THREE.Mesh;
  private readonly calmHalo: THREE.Mesh;

  private readonly gardenMound: THREE.Mesh;
  private readonly gardenFlowers: THREE.Group[] = [];
  private readonly gardenMat: THREE.MeshLambertMaterial;

  private readonly patchVisuals = new Map<number, PatchVisual>();
  private readonly seedVisuals = new Map<number, THREE.Group>();
  private readonly obstacleVisuals = new Map<number, THREE.Group>();
  private readonly mowerVisuals = new Map<number, MowerVisual>();
  private readonly rivalVisuals = new Map<number, RivalVisual>();
  private readonly sparks: Spark[] = [];

  private shakeTime = 0;
  private shakeAmp = 0;
  private camX = 0;
  private camZ = 4.5;
  private animTime = 0;
  reducedMotion = false;

  constructor(quality: QualityPresetId = "ultra") {
    this.quality = quality;
    const cfg = FLUFF_QUALITY_CONFIGS[quality];
    this.sparkBudget = cfg.sparks;
    this.camera.far = cfg.far;
    this.camera.updateProjectionMatrix();
    this.scene.background = new THREE.Color(PALETTE.skyBg);
    this.scene.fog = new THREE.Fog(PALETTE.skyBg, cfg.fogNear, cfg.fogFar);

    const trackG = <T extends THREE.BufferGeometry>(g: T): T => {
      this.geometries.push(g);
      return g;
    };
    const trackM = <T extends THREE.Material>(m: T): T => {
      this.materials.push(m);
      return m;
    };

    this.shared = {
      sphere: trackG(new THREE.SphereGeometry(0.5, 14, 10)),
      box: trackG(new THREE.BoxGeometry(1, 1, 1)),
      cylinder: trackG(new THREE.CylinderGeometry(1, 1, 1, 24)),
      octa: trackG(new THREE.OctahedronGeometry(0.36, 0)),
      ring: trackG(new THREE.RingGeometry(0.82, 1.0, 24)),
      dash: trackG(new THREE.PlaneGeometry(0.75, 1.15)),
      seedMat: trackM(new THREE.MeshLambertMaterial({ color: PALETTE.seedGold, emissive: 0x3b2c00 })),
      damagedMat: trackM(new THREE.MeshLambertMaterial({ color: PALETTE.patchDamaged })),
      restoredMat: trackM(new THREE.MeshLambertMaterial({ color: PALETTE.patchRestored })),
      ringMat: trackM(new THREE.MeshBasicMaterial({ color: PALETTE.seedGlow, side: THREE.DoubleSide })),
      bloomMat: trackM(new THREE.MeshLambertMaterial({ color: PALETTE.patchBloom })),
      stemMat: trackM(new THREE.MeshLambertMaterial({ color: PALETTE.gardenLush })),
      dangerMat: trackM(new THREE.MeshBasicMaterial({ color: PALETTE.mowerDanger })),
      bladeMat: trackM(new THREE.MeshLambertMaterial({ color: PALETTE.mowerBlade })),
      starMat: trackM(new THREE.MeshBasicMaterial({ color: PALETTE.dizzyStar })),
      telegraphMat: trackM(
        new THREE.MeshBasicMaterial({
          color: PALETTE.telegraphRed,
          transparent: true,
          opacity: 0.8,
          side: THREE.DoubleSide,
        }),
      ),
      crateMat: trackM(new THREE.MeshLambertMaterial({ color: PALETTE.crateWood })),
      hedgeMat: trackM(new THREE.MeshLambertMaterial({ color: PALETTE.hedgeWall })),
      sparkGoldMat: trackM(new THREE.MeshBasicMaterial({ color: PALETTE.seedGold })),
      sparkRedMat: trackM(new THREE.MeshBasicMaterial({ color: PALETTE.playerAngry })),
      sparkGreenMat: trackM(new THREE.MeshBasicMaterial({ color: PALETTE.gardenLush })),
    };

    // Lighting: warm sunlight + soft cool meadow fill
    const hemi = new THREE.HemisphereLight(0xf6f8e2, 0x2a3b2a, 1.05);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff5db, 1.25);
    sun.position.set(14, 24, 12);
    this.scene.add(sun);

    // Meadow floor & outer rim boundary
    const floorMat = trackM(new THREE.MeshLambertMaterial({ color: PALETTE.meadowFloor }));
    const rimMat = trackM(new THREE.MeshLambertMaterial({ color: PALETTE.meadowRim }));
    const floor = new THREE.Mesh(this.shared.cylinder, floorMat);
    floor.scale.set(TUNING.arenaRadius, 0.4, TUNING.arenaRadius);
    floor.position.y = -0.2;
    this.scene.add(floor);

    const rim = new THREE.Mesh(this.shared.cylinder, rimMat);
    rim.scale.set(TUNING.arenaRadius + 1.4, 0.35, TUNING.arenaRadius + 1.4);
    rim.position.y = -0.28;
    this.scene.add(rim);

    // Fence posts around the meadow edge for clear scale & motion parallax
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const post = new THREE.Mesh(this.shared.box, rimMat);
      post.scale.set(0.5, 1.1, 0.5);
      post.position.set(Math.cos(a) * (TUNING.arenaRadius + 0.5), 0.55, Math.sin(a) * (TUNING.arenaRadius + 0.5));
      post.rotation.y = -a;
      this.scene.add(post);
    }

    // Central Garden Heart
    this.gardenMat = trackM(new THREE.MeshLambertMaterial({ color: PALETTE.gardenLush }));
    this.gardenMound = new THREE.Mesh(this.shared.cylinder, this.gardenMat);
    this.gardenMound.scale.set(TUNING.gardenRadius, 0.42, TUNING.gardenRadius);
    this.gardenMound.position.y = 0.21;
    this.scene.add(this.gardenMound);

    for (let i = 0; i < 7; i++) {
      const fg = new THREE.Group();
      const a = (i / 7) * Math.PI * 2;
      const r = i === 0 ? 0 : 1.55;
      fg.position.set(Math.cos(a) * r, 0.42, Math.sin(a) * r);
      const stem = new THREE.Mesh(this.shared.box, this.shared.stemMat);
      stem.scale.set(0.16, 0.9, 0.16);
      stem.position.y = 0.45;
      const head = new THREE.Mesh(this.shared.octa, this.shared.bloomMat);
      head.scale.setScalar(i === 0 ? 1.5 : 1.05);
      head.position.y = 0.98;
      fg.add(stem, head);
      this.scene.add(fg);
      this.gardenFlowers.push(fg);
    }

    // Player: Tiny Very Fluffy Very Angry Creature
    this.playerMat = trackM(new THREE.MeshLambertMaterial({ color: PALETTE.playerCalm }));
    const eyeMat = trackM(new THREE.MeshBasicMaterial({ color: PALETTE.playerEye }));
    const browMat = trackM(new THREE.MeshBasicMaterial({ color: PALETTE.playerBrow }));

    const core = new THREE.Mesh(this.shared.sphere, this.playerMat);
    core.scale.setScalar(1.05);
    this.playerPuff.add(core);
    // Ring of overlapping mini fluff puffs for instant fluffy cloud silhouette
    const puffOffsets: Array<[number, number, number, number]> = [
      [0.34, 0.08, 0.12, 0.62],
      [-0.34, 0.08, 0.12, 0.62],
      [0, 0.28, -0.18, 0.66],
      [0.24, -0.05, -0.28, 0.58],
      [-0.24, -0.05, -0.28, 0.58],
      [0.26, 0.46, 0.05, 0.38], // ear nub R
      [-0.26, 0.46, 0.05, 0.38], // ear nub L
    ];
    for (const [ox, oy, oz, sc] of puffOffsets) {
      const lobe = new THREE.Mesh(this.shared.sphere, this.playerMat);
      lobe.position.set(ox, oy, oz);
      lobe.scale.setScalar(sc);
      this.playerPuff.add(lobe);
    }

    const eyeL = new THREE.Mesh(this.shared.sphere, eyeMat);
    eyeL.scale.setScalar(0.18);
    eyeL.position.set(-0.18, 0.1, 0.46);
    const eyeR = new THREE.Mesh(this.shared.sphere, eyeMat);
    eyeR.scale.setScalar(0.18);
    eyeR.position.set(0.18, 0.1, 0.46);

    this.playerBrowL = new THREE.Mesh(this.shared.box, browMat);
    this.playerBrowL.scale.set(0.28, 0.075, 0.09);
    this.playerBrowL.position.set(-0.19, 0.24, 0.48);
    this.playerBrowL.rotation.z = -0.35;

    this.playerBrowR = new THREE.Mesh(this.shared.box, browMat);
    this.playerBrowR.scale.set(0.28, 0.075, 0.09);
    this.playerBrowR.position.set(0.19, 0.24, 0.48);
    this.playerBrowR.rotation.z = 0.35;

    this.playerPuff.add(eyeL, eyeR, this.playerBrowL, this.playerBrowR);

    for (let i = 0; i < TUNING.seedMaxCarry; i++) {
      const s = new THREE.Mesh(this.shared.octa, this.shared.seedMat);
      s.scale.setScalar(0.55);
      s.position.set((i - 1) * 0.28, 0.65, -0.15);
      s.visible = false;
      this.playerPuff.add(s);
      this.carriedSeeds.push(s);
    }

    this.playerPuff.position.y = 0.58;
    this.playerGroup.add(this.playerPuff);

    const tauntMat = trackM(
      new THREE.MeshBasicMaterial({ color: PALETTE.telegraphRed, transparent: true, opacity: 0.75, side: THREE.DoubleSide }),
    );
    this.tauntRing = new THREE.Mesh(this.shared.ring, tauntMat);
    this.tauntRing.rotation.x = -Math.PI / 2;
    this.tauntRing.position.y = 0.08;
    this.tauntRing.visible = false;
    this.playerGroup.add(this.tauntRing);

    const calmMat = trackM(
      new THREE.MeshBasicMaterial({ color: PALETTE.patchRestored, transparent: true, opacity: 0.45, side: THREE.DoubleSide }),
    );
    this.calmHalo = new THREE.Mesh(this.shared.ring, calmMat);
    this.calmHalo.rotation.x = -Math.PI / 2;
    this.calmHalo.position.y = 0.06;
    this.calmHalo.scale.setScalar(TUNING.calmPickupRadius);
    this.calmHalo.visible = false;
    this.playerGroup.add(this.calmHalo);

    this.scene.add(this.playerGroup);

    // Pre-allocate pooled impact sparks (zero runtime allocations)
    for (let i = 0; i < SPARK_POOL_SIZE; i++) {
      const mesh = new THREE.Mesh(this.shared.box, this.shared.sparkGoldMat);
      mesh.scale.setScalar(0.22);
      mesh.visible = false;
      this.scene.add(mesh);
      this.sparks.push({ mesh, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.4 });
    }

    this.camera.position.set(0, 15.5, 19.5);
    this.camera.lookAt(0, 0, 2);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  applyAdaptive(view: AdaptiveView): void {
    const cfg = FLUFF_QUALITY_CONFIGS[this.quality];
    const far = cfg.far * view.farScale * Math.max(0.55, view.lodBias);
    if (Math.abs(this.camera.far - far) > 0.4) {
      this.camera.far = far;
      this.camera.updateProjectionMatrix();
    }
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.near = cfg.fogNear * view.farScale;
      this.scene.fog.far = cfg.fogFar * view.farScale;
    }
  }

  private emitBurst(x: number, z: number, count: number, mat: THREE.MeshBasicMaterial, speed = 6.5): void {
    let spawned = 0;
    for (const sp of this.sparks) {
      if (sp.life > 0) continue;
      const a = (spawned / count) * Math.PI * 2 + this.animTime * 3.1;
      sp.mesh.material = mat;
      sp.mesh.position.set(x, 0.7, z);
      sp.mesh.visible = true;
      sp.vx = Math.cos(a) * speed;
      sp.vy = 3.2 + (spawned % 3) * 1.4;
      sp.vz = Math.sin(a) * speed;
      sp.maxLife = 0.42;
      sp.life = sp.maxLife;
      spawned++;
      if (spawned >= count || spawned >= this.sparkBudget) break;
    }
  }

  private triggerShake(amp: number, sec: number): void {
    if (this.reducedMotion) return;
    this.shakeAmp = Math.max(this.shakeAmp, amp);
    this.shakeTime = Math.max(this.shakeTime, sec);
  }

  sync(sim: FuryFluffSim, dt: number, events: readonly SimEvent[]): void {
    this.animTime += dt;

    for (const ev of events) {
      if (ev.kind === "plant") {
        this.emitBurst(ev.x, ev.z, 8, this.shared.sparkGreenMat, 5.2);
      } else if (ev.kind === "seed_pickup" || ev.kind === "seed_scatter") {
        this.emitBurst(ev.x, ev.z, 6, this.shared.sparkGoldMat, 4.8);
      } else if (ev.kind === "puff_charge") {
        this.emitBurst(ev.x, ev.z, 8, this.shared.sparkRedMat, 7.2);
        this.triggerShake(0.24, 0.16);
      } else if (ev.kind === "mower_bonk") {
        this.emitBurst(ev.x, ev.z, 10, this.shared.sparkRedMat, 8.2);
        this.triggerShake(0.32, 0.2);
      } else if (ev.kind === "rival_crash") {
        this.emitBurst(ev.x, ev.z, 14, this.shared.sparkGoldMat, 9.5);
        this.triggerShake(0.45, 0.28);
      } else if (ev.kind === "crate_break") {
        this.emitBurst(ev.x, ev.z, 9, this.shared.sparkGoldMat, 6.8);
        this.triggerShake(0.2, 0.14);
      } else if (ev.kind === "player_hurt") {
        this.emitBurst(ev.x, ev.z, 8, this.shared.sparkRedMat, 6.0);
        this.triggerShake(0.35, 0.22);
      } else if (ev.kind === "final_wave") {
        this.triggerShake(0.3, 0.26);
      }
    }

    // Central Garden health feedback
    const gRatio = sim.gardenHp / sim.gardenMaxHp;
    this.gardenMat.color.setHex(PALETTE.gardenHurt).lerp(new THREE.Color(PALETTE.gardenLush), gRatio);
    this.gardenFlowers.forEach((fg, idx) => {
      const alive = gRatio > idx * 0.13;
      const sc = alive ? 0.55 + gRatio * 0.55 : 0.22;
      fg.scale.setScalar(sc);
      fg.rotation.z = Math.sin(this.animTime * 2.2 + idx) * 0.06;
    });

    // Player fluffball sync
    const p = sim.player;
    this.playerGroup.position.set(p.x, 0, p.z);
    const yaw = Math.atan2(p.facingX, p.facingZ);
    const hopY = p.dodgeTimer > 0 ? Math.sin((p.dodgeTimer / TUNING.dodgeDurationSec) * Math.PI) * 1.15 : Math.abs(Math.sin(this.animTime * 11)) * Math.min(1, Math.hypot(p.vx, p.vz) / 6) * 0.16;
    this.playerPuff.position.y = 0.56 * p.puffScale + hopY;
    this.playerPuff.rotation.y = yaw;
    this.playerPuff.scale.setScalar(p.puffScale);

    const angerRatio = p.anger / TUNING.angerMax;
    this.playerMat.color.setHex(PALETTE.playerCalm).lerp(new THREE.Color(PALETTE.playerAngry), angerRatio * 0.85);
    this.playerBrowL.rotation.z = -0.25 - angerRatio * 0.45;
    this.playerBrowR.rotation.z = 0.25 + angerRatio * 0.45;
    this.playerPuff.visible = p.invulnTimer <= 0 || p.chargeTimer > 0 || Math.floor(this.animTime * 18) % 2 === 0;

    for (let i = 0; i < this.carriedSeeds.length; i++) {
      const sm = this.carriedSeeds[i]!;
      sm.visible = i < p.seeds;
      sm.rotation.y = this.animTime * 3 + i;
    }

    if (p.tauntPulseTimer > 0) {
      const prog = 1 - p.tauntPulseTimer / 0.45;
      this.tauntRing.visible = true;
      this.tauntRing.scale.setScalar(1 + prog * TUNING.tauntRange);
    } else {
      this.tauntRing.visible = false;
    }
    this.calmHalo.visible = p.calmFocus;

    // Patches
    const patchIds = new Set<number>();
    for (const patch of sim.patches) {
      patchIds.add(patch.id);
      let vis = this.patchVisuals.get(patch.id);
      if (!vis) {
        const group = new THREE.Group();
        const disc = new THREE.Mesh(this.shared.cylinder, this.shared.damagedMat);
        disc.scale.set(patch.radius, 0.08, patch.radius);
        disc.position.y = 0.04;
        const ring = new THREE.Mesh(this.shared.ring, this.shared.ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.1;
        const flowers = new THREE.Group();
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI * 2;
          const fl = new THREE.Mesh(this.shared.octa, this.shared.bloomMat);
          fl.position.set(Math.cos(a) * 0.58, 0.35, Math.sin(a) * 0.58);
          fl.scale.setScalar(0.7);
          flowers.add(fl);
        }
        group.add(disc, ring, flowers);
        this.scene.add(group);
        vis = { group, disc, ring, flowers };
        this.patchVisuals.set(patch.id, vis);
      }
      vis.group.position.set(patch.x, 0, patch.z);
      vis.disc.material = patch.state === "restored" ? this.shared.restoredMat : this.shared.damagedMat;
      vis.flowers.visible = patch.state === "restored";
      if (patch.state === "damaged" && patch.plantProgress > 0.01) {
        vis.ring.visible = true;
        vis.ring.scale.setScalar(0.4 + patch.plantProgress * (patch.radius + 0.15));
      } else {
        vis.ring.visible = patch.state === "damaged";
        vis.ring.scale.setScalar(patch.radius + 0.05);
      }
    }
    for (const [id, vis] of this.patchVisuals) {
      if (!patchIds.has(id)) {
        this.scene.remove(vis.group);
        this.patchVisuals.delete(id);
      }
    }

    // Seed Pods
    const seedIds = new Set<number>();
    for (const s of sim.seeds) {
      seedIds.add(s.id);
      let grp = this.seedVisuals.get(s.id);
      if (!grp) {
        grp = new THREE.Group();
        const gem = new THREE.Mesh(this.shared.octa, this.shared.seedMat);
        const leaf = new THREE.Mesh(this.shared.box, this.shared.stemMat);
        leaf.scale.set(0.32, 0.08, 0.14);
        leaf.position.set(0.14, 0.32, 0);
        leaf.rotation.z = 0.45;
        grp.add(gem, leaf);
        this.scene.add(grp);
        this.seedVisuals.set(s.id, grp);
      }
      grp.position.set(s.x, 0.55 + Math.sin(s.bobPhase) * 0.16, s.z);
      grp.rotation.y = s.bobPhase * 0.9;
    }
    for (const [id, grp] of this.seedVisuals) {
      if (!seedIds.has(id)) {
        this.scene.remove(grp);
        this.seedVisuals.delete(id);
      }
    }

    // Breakable Obstacles
    const obsIds = new Set<number>();
    for (const o of sim.obstacles) {
      if (o.broken) continue;
      obsIds.add(o.id);
      let grp = this.obstacleVisuals.get(o.id);
      if (!grp) {
        const def = OBSTACLES[o.kind];
        grp = new THREE.Group();
        const mat = def.colourKey === "crateWood" ? this.shared.crateMat : this.shared.hedgeMat;
        const box = new THREE.Mesh(this.shared.box, mat);
        box.scale.set(def.radius * 1.5, def.height, def.radius * 1.5);
        box.position.y = def.height * 0.5;
        const cap = new THREE.Mesh(this.shared.box, this.shared.seedMat);
        cap.scale.set(def.radius * 0.65, 0.12, def.radius * 0.65);
        cap.position.y = def.height + 0.06;
        grp.add(box, cap);
        this.scene.add(grp);
        this.obstacleVisuals.set(o.id, grp);
      }
      grp.position.set(o.x, 0, o.z);
    }
    for (const [id, grp] of this.obstacleVisuals) {
      if (!obsIds.has(id)) {
        this.scene.remove(grp);
        this.obstacleVisuals.delete(id);
      }
    }

    // Robotic Mowers (active + tumbling knockouts)
    const mowerIds = new Set<number>();
    const allMowers = [...sim.mowers, ...sim.tumbledMowers];
    for (const m of allMowers) {
      mowerIds.add(m.id);
      let vis = this.mowerVisuals.get(m.id);
      const def = MOWERS[m.kind];
      if (!vis) {
        const group = new THREE.Group();
        const bodyMat = new THREE.MeshLambertMaterial({ color: PALETTE[def.colourKey] });
        this.materials.push(bodyMat);
        const body = new THREE.Mesh(this.shared.box, bodyMat);
        body.scale.set(def.radius * 1.5, def.height, def.radius * 1.75);
        body.position.y = def.height * 0.55;

        const blade = new THREE.Mesh(this.shared.box, this.shared.bladeMat);
        blade.scale.set(def.radius * 1.75, 0.12, 0.35);
        blade.position.set(0, 0.14, def.radius * 0.85);

        const beacon = new THREE.Mesh(this.shared.box, this.shared.dangerMat);
        beacon.scale.set(0.32, 0.3, 0.32);
        beacon.position.set(0, def.height + 0.2, -0.15);

        group.add(body, blade, beacon);
        this.scene.add(group);
        vis = { group, body, beacon, blade, bodyMat };
        this.mowerVisuals.set(m.id, vis);
      }

      const tumbling = m.tumbleTimer > 0;
      const liftY = tumbling ? Math.sin((m.tumbleTimer / TUNING.tumbleDurationSec) * Math.PI) * 2.4 : 0;
      vis.group.position.set(m.x, liftY, m.z);
      vis.group.rotation.set(tumbling ? this.animTime * 9 : 0, m.facing, tumbling ? this.animTime * 7 : 0);
      vis.beacon.rotation.y = this.animTime * 9;
      vis.bodyMat.color.setHex(m.hitFlash > 0 ? 0xffffff : PALETTE[def.colourKey]);
    }
    for (const [id, vis] of this.mowerVisuals) {
      if (!mowerIds.has(id)) {
        this.scene.remove(vis.group);
        vis.bodyMat.dispose();
        const idx = this.materials.indexOf(vis.bodyMat);
        if (idx >= 0) this.materials.splice(idx, 1);
        this.mowerVisuals.delete(id);
      }
    }

    // Rival Furious Fluffies + Bright Dashed Telegraphed Charge Lanes
    const rivalIds = new Set<number>();
    for (const r of sim.rivals) {
      rivalIds.add(r.id);
      let vis = this.rivalVisuals.get(r.id);
      const def = RIVALS[r.kind];
      if (!vis) {
        const group = new THREE.Group();
        const puff = new THREE.Group();
        const rMat = new THREE.MeshLambertMaterial({ color: PALETTE[def.colourKey] });
        this.materials.push(rMat);

        const body = new THREE.Mesh(this.shared.sphere, rMat);
        body.scale.setScalar(def.radius * 2);
        puff.add(body);
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * Math.PI * 2;
          const lobe = new THREE.Mesh(this.shared.sphere, rMat);
          lobe.scale.setScalar(def.radius * 1.05);
          lobe.position.set(Math.cos(a) * def.radius * 0.65, 0.08, Math.sin(a) * def.radius * 0.65);
          puff.add(lobe);
        }
        const browL = new THREE.Mesh(this.shared.box, this.shared.dangerMat);
        browL.scale.set(0.36, 0.1, 0.1);
        browL.position.set(-0.22, 0.25, def.radius * 0.92);
        browL.rotation.z = -0.45;
        const browR = new THREE.Mesh(this.shared.box, this.shared.dangerMat);
        browR.scale.set(0.36, 0.1, 0.1);
        browR.position.set(0.22, 0.25, def.radius * 0.92);
        browR.rotation.z = 0.45;
        puff.add(browL, browR);
        puff.position.y = def.radius + 0.08;

        const stars = new THREE.Group();
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI * 2;
          const st = new THREE.Mesh(this.shared.box, this.shared.starMat);
          st.scale.setScalar(0.2);
          st.position.set(Math.cos(a) * 0.65, def.radius * 2 + 0.45, Math.sin(a) * 0.65);
          stars.add(st);
        }

        const telegraph = new THREE.Group();
        for (let k = 0; k < 6; k++) {
          const dash = new THREE.Mesh(this.shared.dash, this.shared.telegraphMat);
          dash.rotation.x = -Math.PI / 2;
          dash.position.set(0, 0.12, 1.5 + k * 1.85);
          telegraph.add(dash);
        }
        telegraph.visible = false;

        group.add(puff, stars, telegraph);
        this.scene.add(group);
        vis = { group, puff, stars, telegraph, bodyMat: rMat };
        this.rivalVisuals.set(r.id, vis);
      }

      vis.group.position.set(r.x, 0, r.z);
      const rYaw = Math.atan2(r.dirX, r.dirZ);
      vis.puff.rotation.y = rYaw;
      const shake = r.state === "telegraph" ? Math.sin(this.animTime * 48) * 0.14 : 0;
      vis.puff.position.x = shake;
      const puffSc = r.state === "charge" ? 1.38 : r.state === "telegraph" ? 1.24 : 1.0;
      vis.puff.scale.setScalar(puffSc);
      vis.stars.visible = r.state === "dizzy";
      vis.stars.rotation.y = this.animTime * 5.5;
      vis.telegraph.visible = r.state === "telegraph" || r.state === "charge";
      vis.telegraph.rotation.y = rYaw;
    }
    for (const [id, vis] of this.rivalVisuals) {
      if (!rivalIds.has(id)) {
        this.scene.remove(vis.group);
        vis.bodyMat.dispose();
        const idx = this.materials.indexOf(vis.bodyMat);
        if (idx >= 0) this.materials.splice(idx, 1);
        this.rivalVisuals.delete(id);
      }
    }

    // Update pooled sparks
    for (const sp of this.sparks) {
      if (sp.life <= 0) continue;
      sp.life -= dt;
      if (sp.life <= 0) {
        sp.mesh.visible = false;
        continue;
      }
      sp.vy -= 14 * dt;
      sp.mesh.position.x += sp.vx * dt;
      sp.mesh.position.y = Math.max(0.1, sp.mesh.position.y + sp.vy * dt);
      sp.mesh.position.z += sp.vz * dt;
      sp.mesh.scale.setScalar(0.24 * (sp.life / sp.maxLife));
    }

    // Smooth angled third-person camera following player with subtle center-meadow bias
    const targetX = p.x * 0.72;
    const targetZ = p.z * 0.72;
    const smooth = Math.min(1, 6.5 * dt);
    this.camX += (targetX - this.camX) * smooth;
    this.camZ += (targetZ - this.camZ) * smooth;

    let sx = 0;
    let sy = 0;
    if (this.shakeTime > 0 && !this.reducedMotion) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      const decay = this.shakeTime / 0.25;
      sx = Math.sin(this.animTime * 61) * this.shakeAmp * Math.min(1, decay);
      sy = Math.cos(this.animTime * 47) * this.shakeAmp * Math.min(1, decay);
    }
    this.camera.position.set(this.camX + sx, 16.5 + sy, this.camZ + 14.5);
    this.camera.lookAt(this.camX, 0.2, this.camZ - 0.6);
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
    this.patchVisuals.clear();
    this.seedVisuals.clear();
    this.obstacleVisuals.clear();
    this.mowerVisuals.clear();
    this.rivalVisuals.clear();
  }
}
