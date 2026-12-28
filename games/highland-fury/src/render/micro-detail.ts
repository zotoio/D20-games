import { SeededRng } from "@demos/core";
import * as THREE from "three";
import { PALETTE } from "../content/palette.ts";
import { terrainHeight } from "../world/terrain.ts";

interface AmbientMote {
  x: number;
  y: number;
  z: number;
  baseY: number;
  speedX: number;
  speedZ: number;
  phase: number;
  scale: number;
  isSpray: boolean;
}

interface FiberSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  spinX: number;
  spinY: number;
  life: number;
  maxLife: number;
  scale: number;
  isGlint: boolean;
}

interface SparkSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  length: number;
}

interface GearSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  spinX: number;
  spinY: number;
  spinZ: number;
  life: number;
  maxLife: number;
  scale: number;
}

interface ShockwaveSlot {
  readonly mesh: THREE.Mesh;
  readonly mat: THREE.MeshBasicMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  maxRadius: number;
}

interface CurlSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  spinX: number;
  spinY: number;
  spinZ: number;
  life: number;
  maxLife: number;
  scale: number;
}

interface PomPomSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  swayPhase: number;
  life: number;
  maxLife: number;
  scale: number;
  isRain: boolean;
}

interface SmokeRingSlot {
  readonly mesh: THREE.Mesh;
  readonly mat: THREE.MeshStandardMaterial;
  active: boolean;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

const AMBIENT_COUNT = 220;
const FIBER_COUNT = 180;
const CURL_COUNT = 96;
const POM_COUNT = 140;
const SPARK_COUNT = 120;
const GEAR_COUNT = 64;
const PASTEL_POM_HEXES = [0xf8c8dc, 0xfff0b5, 0xc7e6d6, 0xd8cff5, 0xc4e3f6, 0xfad3b8, 0xf7efe0] as const;

/**
 * Locked 60 fps Hyper-Detail Micro-Motion Particle & Atmosphere System:
 * Uses 4 pooled `InstancedMesh` buffers + 2 shockwave rings (flat draw calls, zero per-frame allocations)
 * to create the signature contrast against 12–14 Hz stepped stop-motion puppets:
 * - Floating golden sunlit coastal dust motes & inshore sea-spray mist droplets
 * - Ultra-fine floating wool-fluff micro-fibers & cozy golden sheen glints during close-up cow brushing
 * - Microsecond-feel velocity-stretched sparks, tumbling weathered-tin gears/bolts & wool shockwave rings
 *   during slow-motion Rage Charge mower/rival slams.
 */
export class MicroDetailSystem {
  private readonly owned: { dispose(): void }[] = [];
  private readonly dummy = new THREE.Object3D();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3(0, 1, 0);
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpColor = new THREE.Color();

  private readonly ambientMesh: THREE.InstancedMesh;
  private readonly ambientMotes: AmbientMote[] = [];

  private readonly fiberMesh: THREE.InstancedMesh;
  private readonly fibers: FiberSlot[] = [];
  private fiberCursor = 0;

  private readonly curlMesh: THREE.InstancedMesh;
  private readonly curls: CurlSlot[] = [];
  private curlCursor = 0;

  private readonly pomMesh: THREE.InstancedMesh;
  private readonly poms: PomPomSlot[] = [];
  private pomCursor = 0;

  private readonly smokeRings: SmokeRingSlot[] = [];
  private smokeRingCursor = 0;

  private readonly sparkMesh: THREE.InstancedMesh;
  private readonly sparks: SparkSlot[] = [];
  private sparkCursor = 0;

  private readonly gearMesh: THREE.InstancedMesh;
  private readonly gears: GearSlot[] = [];
  private gearCursor = 0;

  private readonly shockwaves: ShockwaveSlot[] = [];
  private shockwaveCursor = 0;
  private spawnRng: SeededRng;

  constructor(scene: THREE.Scene, seed: number) {
    this.spawnRng = new SeededRng(seed + 1337);
    const initRng = new SeededRng(seed + 919);

    // 1. Living 60 fps Ambient Micro-Atmosphere (golden coastal dust motes + fine inshore sea-spray mist)
    const ambientGeo = this.keep(new THREE.OctahedronGeometry(0.024, 0));
    const ambientMat = this.keep(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
      }),
    );
    this.ambientMesh = new THREE.InstancedMesh(ambientGeo, ambientMat, AMBIENT_COUNT);
    this.ambientMesh.frustumCulled = false;

    for (let i = 0; i < AMBIENT_COUNT; i++) {
      const isSpray = i >= 140;
      const x = isSpray ? initRng.range(-22, 22) : initRng.range(-19, 19);
      const z = isSpray ? initRng.range(-2, 16) : initRng.range(-38, 6);
      const baseY = terrainHeight(x, z) + (isSpray ? initRng.range(0.35, 3.2) : initRng.range(0.45, 3.6));
      const mote: AmbientMote = {
        x,
        y: baseY,
        z,
        baseY,
        speedX: isSpray ? initRng.range(-0.35, 0.35) : initRng.range(-0.22, 0.22),
        speedZ: isSpray ? initRng.range(-1.15, -0.45) : initRng.range(-0.2, 0.2),
        phase: initRng.range(0, Math.PI * 2),
        scale: isSpray ? initRng.range(0.75, 1.55) : initRng.range(0.55, 1.25),
        isSpray,
      };
      this.ambientMotes.push(mote);

      // Warm sunlit golden pollen/dust motes vs crisp pale sea-spray mist droplets
      this.tmpColor.setHex(isSpray ? 0xeaf4f5 : i % 3 === 0 ? 0xffebb0 : 0xf7e1a8);
      this.ambientMesh.setColorAt(i, this.tmpColor);
      this.dummy.position.set(x, baseY, z);
      this.dummy.scale.setScalar(mote.scale);
      this.dummy.updateMatrix();
      this.ambientMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.ambientMesh.instanceMatrix.needsUpdate = true;
    if (this.ambientMesh.instanceColor) this.ambientMesh.instanceColor.needsUpdate = true;
    scene.add(this.ambientMesh);

    // 2. Hyper-Close 60 fps Floating Wool-Fluff Micro-Fibers & Golden Sheen Glints (brushing!)
    const fiberGeo = this.keep(new THREE.CapsuleGeometry(0.011, 0.068, 3, 5));
    const fiberMat = this.keep(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
      }),
    );
    this.fiberMesh = new THREE.InstancedMesh(fiberGeo, fiberMat, FIBER_COUNT);
    this.fiberMesh.frustumCulled = false;
    this.dummy.position.set(0, -50, 0);
    this.dummy.scale.setScalar(0.0001);
    this.dummy.updateMatrix();
    for (let i = 0; i < FIBER_COUNT; i++) {
      this.fibers.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rotX: 0,
        rotY: 0,
        rotZ: 0,
        spinX: 0,
        spinY: 0,
        life: 0,
        maxLife: 1,
        scale: 1,
        isGlint: false,
      });
      this.fiberMesh.setMatrixAt(i, this.dummy.matrix);
      this.fiberMesh.setColorAt(i, this.tmpColor.setHex(PALETTE.coatGingerHex));
    }
    this.fiberMesh.instanceMatrix.needsUpdate = true;
    if (this.fiberMesh.instanceColor) this.fiberMesh.instanceColor.needsUpdate = true;
    scene.add(this.fiberMesh);

    // 2b. Curled Fleece Corkscrew Fibres (swirling springy wool locks!)
    const curlPts: THREE.Vector3[] = [];
    for (let s = 0; s <= 12; s++) {
      const t = s / 12;
      const a = t * Math.PI * 3.4;
      const r = 0.036 * (1 - t * 0.25);
      curlPts.push(new THREE.Vector3(Math.cos(a) * r, (t - 0.5) * 0.14, Math.sin(a) * r));
    }
    const curlGeo = this.keep(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curlPts), 14, 0.011, 5, false));
    const curlMat = this.keep(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        roughness: 0.94,
        metalness: 0.0,
        sheen: 0.9,
        sheenRoughness: 0.85,
        sheenColor: new THREE.Color(0xfff1d4),
      }),
    );
    this.curlMesh = new THREE.InstancedMesh(curlGeo, curlMat, CURL_COUNT);
    this.curlMesh.frustumCulled = false;
    for (let i = 0; i < CURL_COUNT; i++) {
      this.curls.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rotX: 0,
        rotY: 0,
        rotZ: 0,
        spinX: 0,
        spinY: 0,
        spinZ: 0,
        life: 0,
        maxLife: 1.4,
        scale: 1,
      });
      this.curlMesh.setMatrixAt(i, this.dummy.matrix);
      this.curlMesh.setColorAt(i, this.tmpColor.setHex(PALETTE.coatGingerHex));
    }
    this.curlMesh.instanceMatrix.needsUpdate = true;
    if (this.curlMesh.instanceColor) this.curlMesh.instanceColor.needsUpdate = true;
    scene.add(this.curlMesh);

    // 2c. Floating Felt Dandelion Puffs & Pastel Felt Pom-Pom Rain!
    const pomGeo = this.keep(new THREE.IcosahedronGeometry(0.085, 1));
    const pomMat = this.keep(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        roughness: 0.96,
        metalness: 0.0,
        sheen: 1.0,
        sheenRoughness: 0.82,
        sheenColor: new THREE.Color(0xfff5e4),
      }),
    );
    this.pomMesh = new THREE.InstancedMesh(pomGeo, pomMat, POM_COUNT);
    this.pomMesh.frustumCulled = false;
    for (let i = 0; i < POM_COUNT; i++) {
      this.poms.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        swayPhase: 0,
        life: 0,
        maxLife: 2.5,
        scale: 1,
        isRain: false,
      });
      this.pomMesh.setMatrixAt(i, this.dummy.matrix);
      this.pomMesh.setColorAt(i, this.tmpColor.setHex(PASTEL_POM_HEXES[i % PASTEL_POM_HEXES.length]!));
    }
    this.pomMesh.instanceMatrix.needsUpdate = true;
    if (this.pomMesh.instanceColor) this.pomMesh.instanceColor.needsUpdate = true;
    scene.add(this.pomMesh);

    // 2d. Judge-o-Matic Brass Trumpet Wool-Smoke Rings (pooled soft felt rings!)
    const smokeGeo = this.keep(new THREE.TorusGeometry(0.28, 0.075, 8, 16));
    for (let i = 0; i < 8; i++) {
      const smMat = this.keep(
        new THREE.MeshStandardMaterial({
          color: 0xf8f3e8,
          roughness: 0.96,
          metalness: 0.0,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        }),
      );
      const smMesh = new THREE.Mesh(smokeGeo, smMat);
      smMesh.visible = false;
      scene.add(smMesh);
      this.smokeRings.push({
        mesh: smMesh,
        mat: smMat,
        active: false,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1.6,
      });
    }

    // 3. Microsecond-Feel High-FPS Impact Sparks (velocity-aligned bright amber streaks!)
    const sparkGeo = this.keep(new THREE.CylinderGeometry(0.01, 0.004, 0.22, 5));
    const sparkMat = this.keep(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, SPARK_COUNT);
    this.sparkMesh.frustumCulled = false;
    for (let i = 0; i < SPARK_COUNT; i++) {
      this.sparks.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.5,
        length: 1,
      });
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
      this.sparkMesh.setColorAt(i, this.tmpColor.setHex(0xffd26a));
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
    scene.add(this.sparkMesh);

    // 4. Tumbling Weathered-Tin Hex Bolts, Rivets & Miniature Gears (60 fps slow-mo detail!)
    const gearGeo = this.keep(new THREE.CylinderGeometry(0.055, 0.055, 0.026, 6));
    const gearMat = this.keep(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.52,
        metalness: 0.72,
      }),
    );
    this.gearMesh = new THREE.InstancedMesh(gearGeo, gearMat, GEAR_COUNT);
    this.gearMesh.frustumCulled = false;
    this.gearMesh.castShadow = true;
    for (let i = 0; i < GEAR_COUNT; i++) {
      this.gears.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rotX: 0,
        rotY: 0,
        rotZ: 0,
        spinX: 0,
        spinY: 0,
        spinZ: 0,
        life: 0,
        maxLife: 0.9,
        scale: 1,
      });
      this.gearMesh.setMatrixAt(i, this.dummy.matrix);
      this.gearMesh.setColorAt(i, this.tmpColor.setHex(0x889296));
    }
    this.gearMesh.instanceMatrix.needsUpdate = true;
    if (this.gearMesh.instanceColor) this.gearMesh.instanceColor.needsUpdate = true;
    scene.add(this.gearMesh);

    // 5. Tactile Expanding Wool-Felt & Harmonic Moo Shockwave Rings (4 pooled rings!)
    const ringGeo = this.keep(new THREE.TorusGeometry(0.6, 0.055, 8, 28));
    ringGeo.rotateX(Math.PI * 0.5);
    for (let i = 0; i < 4; i++) {
      const mat = this.keep(
        new THREE.MeshBasicMaterial({
          color: 0xf7e4b6,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        }),
      );
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.shockwaves.push({
        mesh,
        mat,
        active: false,
        life: 0,
        maxLife: 0.55,
        maxRadius: 3.4,
      });
    }
  }

  /**
   * Emits ultra-fine 60 fps floating wool-fluff micro-fibers & sunlit golden sheen glints
   * around the Highland cow's brushable eye fringe as the wooden bristles sweep through.
   */
  spawnBrushMicroFibers(x: number, yOffset: number, z: number, coatHex: number, count = 34, combo = 1): void {
    const baseY = terrainHeight(x, z) + yOffset;
    let colorDirty = false;
    const total = Math.min(64, count + Math.max(0, combo - 1) * 6);

    for (let i = 0; i < total; i++) {
      const slot = this.fibers[this.fiberCursor]!;
      const idx = this.fiberCursor;
      this.fiberCursor = (this.fiberCursor + 1) % FIBER_COUNT;

      const isGlint = i % 4 === 0;
      const ang = this.spawnRng.range(0, Math.PI * 2);
      const rad = this.spawnRng.range(0.08, 0.56);
      const speed = isGlint ? this.spawnRng.range(0.45, 1.35) : this.spawnRng.range(0.65, 2.05);

      slot.active = true;
      slot.x = x + Math.cos(ang) * rad;
      slot.y = baseY + this.spawnRng.range(-0.18, 0.32);
      slot.z = z + Math.sin(ang) * rad;
      slot.vx = Math.cos(ang) * speed;
      slot.vy = this.spawnRng.range(0.55, 1.65);
      slot.vz = Math.sin(ang) * speed;
      slot.rotX = this.spawnRng.range(0, Math.PI * 2);
      slot.rotY = this.spawnRng.range(0, Math.PI * 2);
      slot.rotZ = this.spawnRng.range(0, Math.PI * 2);
      slot.spinX = this.spawnRng.range(-6.5, 6.5);
      slot.spinY = this.spawnRng.range(-5.5, 5.5);
      slot.maxLife = isGlint ? this.spawnRng.range(0.75, 1.35) : this.spawnRng.range(0.95, 1.85);
      slot.life = slot.maxLife;
      slot.scale = isGlint ? this.spawnRng.range(0.55, 1.05) : this.spawnRng.range(0.85, 1.75);
      slot.isGlint = isGlint;

      if (isGlint) {
        this.tmpColor.setHex(0xffe9a6);
      } else {
        this.tmpColor.setHex(coatHex);
        this.tmpColor.lerp(new THREE.Color(0xf6dfba), this.spawnRng.range(0.12, 0.48));
      }
      this.fiberMesh.setColorAt(idx, this.tmpColor);
      colorDirty = true;
    }

    if (colorDirty && this.fiberMesh.instanceColor) {
      this.fiberMesh.instanceColor.needsUpdate = true;
    }

    // Swirling curled fleece corkscrew locks!
    const curlCount = Math.min(20, 8 + combo * 2);
    for (let i = 0; i < curlCount; i++) {
      const c = this.curls[this.curlCursor]!;
      const idx = this.curlCursor;
      this.curlCursor = (this.curlCursor + 1) % CURL_COUNT;

      const ang = this.spawnRng.range(0, Math.PI * 2);
      const spd = this.spawnRng.range(0.8, 2.3);
      c.active = true;
      c.x = x + Math.cos(ang) * 0.4;
      c.y = baseY + this.spawnRng.range(0.05, 0.45);
      c.z = z + Math.sin(ang) * 0.4;
      c.vx = Math.cos(ang) * spd;
      c.vy = this.spawnRng.range(0.8, 2.1);
      c.vz = Math.sin(ang) * spd;
      c.rotX = this.spawnRng.range(0, Math.PI * 2);
      c.rotY = this.spawnRng.range(0, Math.PI * 2);
      c.rotZ = this.spawnRng.range(0, Math.PI * 2);
      c.spinX = this.spawnRng.range(-7, 7);
      c.spinY = this.spawnRng.range(-7, 7);
      c.spinZ = this.spawnRng.range(-6, 6);
      c.maxLife = this.spawnRng.range(1.1, 2.1);
      c.life = c.maxLife;
      c.scale = this.spawnRng.range(0.9, 1.55);

      this.tmpColor.setHex(coatHex);
      this.tmpColor.lerp(new THREE.Color(0xfdf2dc), this.spawnRng.range(0.25, 0.65));
      this.curlMesh.setColorAt(idx, this.tmpColor);
    }
    if (this.curlMesh.instanceColor) this.curlMesh.instanceColor.needsUpdate = true;

    // Floating felt dandelion puffs!
    const puffCount = Math.min(12, 3 + combo);
    for (let i = 0; i < puffCount; i++) {
      const p = this.poms[this.pomCursor]!;
      const idx = this.pomCursor;
      this.pomCursor = (this.pomCursor + 1) % POM_COUNT;
      const ang = this.spawnRng.range(0, Math.PI * 2);
      p.active = true;
      p.isRain = false;
      p.x = x + Math.cos(ang) * 0.45;
      p.y = baseY + this.spawnRng.range(0.15, 0.55);
      p.z = z + Math.sin(ang) * 0.45;
      p.vx = Math.cos(ang) * this.spawnRng.range(0.45, 1.45);
      p.vy = this.spawnRng.range(0.65, 1.55);
      p.vz = Math.sin(ang) * this.spawnRng.range(0.45, 1.45);
      p.swayPhase = this.spawnRng.range(0, Math.PI * 2);
      p.maxLife = this.spawnRng.range(1.5, 2.8);
      p.life = p.maxLife;
      p.scale = this.spawnRng.range(0.55, 1.05);
      this.tmpColor.setHex(i === 0 ? 0xfff8ea : PASTEL_POM_HEXES[i % PASTEL_POM_HEXES.length]!);
      this.pomMesh.setColorAt(idx, this.tmpColor);
    }
    if (this.pomMesh.instanceColor) this.pomMesh.instanceColor.needsUpdate = true;
  }

  /**
   * Rains tiny pastel needle-felted pom-poms down from the surreal overhead wool-clouds
   * whenever a Synchronized Herd Moo Shockwave lands!
   */
  spawnPomPomRain(centerX: number, centerZ: number, count = 64): void {
    for (let i = 0; i < count; i++) {
      const p = this.poms[this.pomCursor]!;
      const idx = this.pomCursor;
      this.pomCursor = (this.pomCursor + 1) % POM_COUNT;

      p.active = true;
      p.isRain = true;
      p.x = centerX + this.spawnRng.range(-18, 18);
      p.z = centerZ + this.spawnRng.range(-18, 18);
      p.y = this.spawnRng.range(8.5, 16.0);
      p.vx = this.spawnRng.range(-0.6, 0.6);
      p.vy = this.spawnRng.range(-2.6, -1.35);
      p.vz = this.spawnRng.range(-0.5, 0.5);
      p.swayPhase = this.spawnRng.range(0, Math.PI * 2);
      p.maxLife = this.spawnRng.range(4.2, 7.2);
      p.life = p.maxLife;
      p.scale = this.spawnRng.range(0.85, 1.85);
      this.tmpColor.setHex(PASTEL_POM_HEXES[i % PASTEL_POM_HEXES.length]!);
      this.pomMesh.setColorAt(idx, this.tmpColor);
    }
    if (this.pomMesh.instanceColor) this.pomMesh.instanceColor.needsUpdate = true;
  }

  /** Emits a fluffy white wool-smoke ring puffing outward from Lord Archibald's brass trumpets! */
  spawnWoolSmokeRing(x: number, y: number, z: number, dirX: number, dirZ: number): void {
    const slot = this.smokeRings[this.smokeRingCursor]!;
    this.smokeRingCursor = (this.smokeRingCursor + 1) % this.smokeRings.length;
    slot.active = true;
    slot.maxLife = 1.9;
    slot.life = slot.maxLife;
    slot.vx = dirX * 1.9;
    slot.vy = 1.35;
    slot.vz = dirZ * 1.9;
    slot.mesh.visible = true;
    slot.mesh.position.set(x, y, z);
    slot.mesh.lookAt(x + dirX * 3, y + 0.3, z + dirZ * 3);
    slot.mesh.scale.setScalar(0.55);
    slot.mat.opacity = 0.88;
  }

  /**
   * Emits a dramatic microsecond-feel Rage Charge slam close-up burst:
   * - 48 velocity-stretched golden/white sparks radiating at locked 60 fps
   * - 22 tumbling weathered-tin hex bolts, rivets & toothed micro-gears
   * - 1 expanding tactile wool-felt shockwave ring
   */
  spawnRageImpactMicroBurst(x: number, yOffset: number, z: number, heavy = false): void {
    const baseY = terrainHeight(x, z) + yOffset;
    const sparkCount = heavy ? 58 : 42;
    const gearCount = heavy ? 26 : 18;

    for (let i = 0; i < sparkCount; i++) {
      const slot = this.sparks[this.sparkCursor]!;
      const idx = this.sparkCursor;
      this.sparkCursor = (this.sparkCursor + 1) % SPARK_COUNT;

      const ang = this.spawnRng.range(0, Math.PI * 2);
      const elev = this.spawnRng.range(0.15, 1.25);
      const spd = this.spawnRng.range(3.8, heavy ? 11.5 : 9.2);

      slot.active = true;
      slot.x = x + Math.cos(ang) * 0.22;
      slot.y = baseY + this.spawnRng.range(-0.08, 0.22);
      slot.z = z + Math.sin(ang) * 0.22;
      slot.vx = Math.cos(ang) * Math.cos(elev) * spd;
      slot.vy = Math.sin(elev) * spd + 1.8;
      slot.vz = Math.sin(ang) * Math.cos(elev) * spd;
      slot.maxLife = this.spawnRng.range(0.32, 0.72);
      slot.life = slot.maxLife;
      slot.length = this.spawnRng.range(0.95, 2.35);

      const pick = i % 3;
      this.tmpColor.setHex(pick === 0 ? 0xfff4cf : pick === 1 ? 0xffc852 : 0xff7b38);
      this.sparkMesh.setColorAt(idx, this.tmpColor);
    }
    if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;

    for (let i = 0; i < gearCount; i++) {
      const slot = this.gears[this.gearCursor]!;
      const idx = this.gearCursor;
      this.gearCursor = (this.gearCursor + 1) % GEAR_COUNT;

      const ang = this.spawnRng.range(0, Math.PI * 2);
      const spd = this.spawnRng.range(2.2, heavy ? 6.8 : 5.4);
      slot.active = true;
      slot.x = x + Math.cos(ang) * 0.26;
      slot.y = baseY + this.spawnRng.range(0, 0.26);
      slot.z = z + Math.sin(ang) * 0.26;
      slot.vx = Math.cos(ang) * spd;
      slot.vy = this.spawnRng.range(2.8, 6.2);
      slot.vz = Math.sin(ang) * spd;
      slot.rotX = this.spawnRng.range(0, Math.PI * 2);
      slot.rotY = this.spawnRng.range(0, Math.PI * 2);
      slot.rotZ = this.spawnRng.range(0, Math.PI * 2);
      slot.spinX = this.spawnRng.range(-15, 15);
      slot.spinY = this.spawnRng.range(-15, 15);
      slot.spinZ = this.spawnRng.range(-12, 12);
      slot.maxLife = this.spawnRng.range(0.65, 1.25);
      slot.life = slot.maxLife;
      slot.scale = this.spawnRng.range(0.75, 1.55);

      const pick = i % 4;
      this.tmpColor.setHex(
        pick === 0
          ? PALETTE.mowerWheelRustHex
          : pick === 1
            ? PALETTE.goldenBellHex
            : pick === 2
              ? 0x7e8a90
              : 0x4b5154,
      );
      this.gearMesh.setColorAt(idx, this.tmpColor);
    }
    if (this.gearMesh.instanceColor) this.gearMesh.instanceColor.needsUpdate = true;

    // Trigger tactile wool-felt expanding shockwave ring!
    const sw = this.shockwaves[this.shockwaveCursor]!;
    this.shockwaveCursor = (this.shockwaveCursor + 1) % this.shockwaves.length;
    sw.active = true;
    sw.maxLife = heavy ? 0.56 : 0.44;
    sw.life = sw.maxLife;
    sw.maxRadius = heavy ? 4.2 : 3.1;
    sw.mat.color.setHex(0xf7e4b6);
    sw.mesh.visible = true;
    sw.mesh.position.set(x, baseY + 0.08, z);
    sw.mesh.scale.set(0.35, 1, 0.35);
    sw.mat.opacity = 0.82;
  }

  /**
   * Emits a crackling 60 fps blue-gold wool-lightning arc streaking from a Static Puffball cow
   * into a zapped tin mower, brass leaf-blower, or hedge-shears!
   */
  spawnStaticZapArc(fromX: number, fromZ: number, toX: number, toZ: number): void {
    const startY = terrainHeight(fromX, fromZ) + 1.15;
    const endY = terrainHeight(toX, toZ) + 0.65;
    const count = 28;
    for (let i = 0; i < count; i++) {
      const slot = this.sparks[this.sparkCursor]!;
      const idx = this.sparkCursor;
      this.sparkCursor = (this.sparkCursor + 1) % SPARK_COUNT;

      const t = i / count;
      const jitter = Math.sin(t * Math.PI) * 0.45;
      slot.active = true;
      slot.x = fromX + (toX - fromX) * t + this.spawnRng.range(-jitter, jitter);
      slot.y = startY + (endY - startY) * t + this.spawnRng.range(-jitter * 0.5, jitter * 0.7);
      slot.z = fromZ + (toZ - fromZ) * t + this.spawnRng.range(-jitter, jitter);
      slot.vx = (toX - fromX) * 1.1 + this.spawnRng.range(-2.6, 2.6);
      slot.vy = this.spawnRng.range(1.2, 4.4);
      slot.vz = (toZ - fromZ) * 1.1 + this.spawnRng.range(-2.6, 2.6);
      slot.maxLife = this.spawnRng.range(0.24, 0.52);
      slot.life = slot.maxLife;
      slot.length = this.spawnRng.range(1.2, 2.6);

      this.tmpColor.setHex(i % 3 === 0 ? 0xffffff : i % 3 === 1 ? 0x74c6ff : 0xffe488);
      this.sparkMesh.setColorAt(idx, this.tmpColor);
    }
    if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
  }

  /**
   * Emits a 3-ring golden-cream Synchronized Herd Moo Shockwave + radiant wool-fluff cloud at 60 fps!
   */
  spawnMooShockwaveBurst(x: number, z: number, cowCount: number): void {
    const baseY = terrainHeight(x, z) + 0.42;
    const ringColors = [0xffdf78, 0x90dcff, 0xf8ebd0];
    for (let r = 0; r < 3; r++) {
      const sw = this.shockwaves[this.shockwaveCursor]!;
      this.shockwaveCursor = (this.shockwaveCursor + 1) % this.shockwaves.length;
      sw.active = true;
      sw.maxLife = 0.72 + r * 0.14;
      sw.life = sw.maxLife;
      sw.maxRadius = 11.5 + r * 3.2;
      sw.mat.color.setHex(ringColors[r]!);
      sw.mesh.visible = true;
      sw.mesh.position.set(x, baseY + r * 0.24, z);
      sw.mesh.scale.set(0.55, 1, 0.55);
      sw.mat.opacity = 0.9;
    }
    this.spawnBrushMicroFibers(x, 1.1, z, 0xffdf78, Math.min(64, 24 + cowCount * 8), 3);
    this.spawnPomPomRain(x, z, Math.min(82, 42 + cowCount * 6));
  }

  /**
   * Steps all silky 60 fps micro-detail pools cleanly.
   * `effectDt` can be gently scaled during slow-motion bullet-time so sparks & gears glide smoothly at 60 fps!
   */
  step(realDt: number, effectDt: number, elapsed: number, reducedMotion: boolean): void {
    const motion = reducedMotion ? 0.22 : 1.0;

    // 1. Living 60 fps golden coastal dust motes & inshore sea-spray mist
    for (let i = 0; i < AMBIENT_COUNT; i++) {
      const m = this.ambientMotes[i]!;
      m.x += m.speedX * realDt * motion;
      m.z += m.speedZ * realDt * motion;

      // Soft wrap within diorama bounds
      if (m.x > 22) m.x = -22;
      if (m.x < -22) m.x = 22;
      if (m.isSpray) {
        if (m.z < -4) m.z = 16;
      } else {
        if (m.z > 7) m.z = -38;
        if (m.z < -38) m.z = 7;
      }

      const bob = Math.sin(elapsed * (m.isSpray ? 2.1 : 1.25) + m.phase) * (m.isSpray ? 0.24 : 0.32) * motion;
      const pulse = 0.72 + 0.28 * Math.sin(elapsed * 2.8 + m.phase * 1.7);
      const y = m.baseY + bob;

      this.dummy.position.set(m.x, y, m.z);
      this.dummy.rotation.set(elapsed * 0.4 + m.phase, elapsed * 0.6, 0);
      this.dummy.scale.setScalar(m.scale * pulse);
      this.dummy.updateMatrix();
      this.ambientMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.ambientMesh.instanceMatrix.needsUpdate = true;

    // 2. Silky 60 fps wool-fluff micro-fibers & cozy golden sheen glints
    let fiberDirty = false;
    for (let i = 0; i < FIBER_COUNT; i++) {
      const f = this.fibers[i]!;
      if (!f.active) continue;
      fiberDirty = true;
      f.life -= effectDt;
      if (f.life <= 0) {
        f.active = false;
        this.dummy.position.set(0, -50, 0);
        this.dummy.scale.setScalar(0.0001);
        this.dummy.updateMatrix();
        this.fiberMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      const drag = Math.max(0, 1 - 3.6 * effectDt);
      f.vx = f.vx * drag + Math.sin(elapsed * 5.2 + i) * 0.55 * effectDt;
      f.vz = f.vz * drag + Math.cos(elapsed * 4.7 + i * 1.3) * 0.55 * effectDt;
      f.vy = f.vy * Math.max(0, 1 - 2.8 * effectDt) - (f.isGlint ? 0.18 : 0.52) * effectDt;

      f.x += f.vx * effectDt;
      f.y = Math.max(terrainHeight(f.x, f.z) + 0.04, f.y + f.vy * effectDt);
      f.z += f.vz * effectDt;
      f.rotX += f.spinX * effectDt;
      f.rotY += f.spinY * effectDt;

      const frac = Math.max(0, f.life / f.maxLife);
      const fade = Math.min(1, frac * 2.2);
      this.dummy.position.set(f.x, f.y, f.z);
      this.dummy.rotation.set(f.rotX, f.rotY, f.rotZ);
      if (f.isGlint) {
        const twinkle = 0.6 + 0.55 * Math.abs(Math.sin(elapsed * 14 + i));
        this.dummy.scale.set(f.scale * 0.85 * fade * twinkle, f.scale * 0.35 * fade * twinkle, f.scale * 0.85 * fade * twinkle);
      } else {
        this.dummy.scale.set(f.scale * fade, f.scale * 1.45 * fade, f.scale * fade);
      }
      this.dummy.updateMatrix();
      this.fiberMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (fiberDirty) this.fiberMesh.instanceMatrix.needsUpdate = true;

    // 2b. Curled fleece corkscrew locks
    let curlDirty = false;
    for (let i = 0; i < CURL_COUNT; i++) {
      const c = this.curls[i]!;
      if (!c.active) continue;
      curlDirty = true;
      c.life -= effectDt;
      if (c.life <= 0) {
        c.active = false;
        this.dummy.position.set(0, -50, 0);
        this.dummy.scale.setScalar(0.0001);
        this.dummy.updateMatrix();
        this.curlMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      const drag = Math.max(0, 1 - 2.6 * effectDt);
      c.vx = c.vx * drag + Math.sin(elapsed * 4.4 + i) * 0.8 * effectDt;
      c.vz = c.vz * drag + Math.cos(elapsed * 3.8 + i * 1.4) * 0.8 * effectDt;
      c.vy = c.vy * Math.max(0, 1 - 2.0 * effectDt) - 0.68 * effectDt;
      c.x += c.vx * effectDt;
      c.y = Math.max(terrainHeight(c.x, c.z) + 0.05, c.y + c.vy * effectDt);
      c.z += c.vz * effectDt;
      c.rotX += c.spinX * effectDt;
      c.rotY += c.spinY * effectDt;
      c.rotZ += c.spinZ * effectDt;
      const frac = Math.max(0, c.life / c.maxLife);
      const fade = Math.min(1, frac * 2.4);
      this.dummy.position.set(c.x, c.y, c.z);
      this.dummy.rotation.set(c.rotX, c.rotY, c.rotZ);
      this.dummy.scale.setScalar(c.scale * fade);
      this.dummy.updateMatrix();
      this.curlMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (curlDirty) this.curlMesh.instanceMatrix.needsUpdate = true;

    // 2c. Floating felt dandelion puffs & pastel felt pom-pom rain
    let pomDirty = false;
    for (let i = 0; i < POM_COUNT; i++) {
      const p = this.poms[i]!;
      if (!p.active) continue;
      pomDirty = true;
      p.life -= realDt;
      if (p.life <= 0) {
        p.active = false;
        this.dummy.position.set(0, -50, 0);
        this.dummy.scale.setScalar(0.0001);
        this.dummy.updateMatrix();
        this.pomMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      if (p.isRain) {
        p.x += (p.vx + Math.sin(elapsed * 2.2 + p.swayPhase) * 0.9) * realDt;
        p.z += (p.vz + Math.cos(elapsed * 1.9 + p.swayPhase) * 0.7) * realDt;
        p.y += p.vy * realDt;
        const floor = terrainHeight(p.x, p.z) + 0.09;
        if (p.y < floor) {
          p.y = floor;
          p.vy = Math.abs(p.vy) * 0.36;
          p.vx *= 0.65;
          p.vz *= 0.65;
        }
      } else {
        const drag = Math.max(0, 1 - 1.9 * realDt);
        p.vx = p.vx * drag + Math.sin(elapsed * 2.8 + p.swayPhase) * 0.55 * realDt;
        p.vz = p.vz * drag + Math.cos(elapsed * 2.4 + p.swayPhase) * 0.55 * realDt;
        p.vy = p.vy * drag + Math.sin(elapsed * 1.8 + p.swayPhase) * 0.35 * realDt - 0.14 * realDt;
        p.x += p.vx * realDt;
        p.y = Math.max(terrainHeight(p.x, p.z) + 0.08, p.y + p.vy * realDt);
        p.z += p.vz * realDt;
      }
      const frac = Math.max(0, p.life / p.maxLife);
      const fade = Math.min(1, frac * 2.6);
      const bounce = p.isRain ? 1.0 + Math.sin(elapsed * 6.5 + p.swayPhase) * 0.08 : 1.0;
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.rotation.set(elapsed * 1.4 + p.swayPhase, elapsed * 1.1, 0);
      this.dummy.scale.setScalar(p.scale * fade * bounce);
      this.dummy.updateMatrix();
      this.pomMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (pomDirty) this.pomMesh.instanceMatrix.needsUpdate = true;

    // 2d. Judge-o-Matic brass trumpet wool-smoke rings
    for (const sr of this.smokeRings) {
      if (!sr.active) continue;
      sr.life -= realDt;
      if (sr.life <= 0) {
        sr.active = false;
        sr.mesh.visible = false;
        continue;
      }
      const t = 1 - sr.life / sr.maxLife;
      sr.mesh.position.x += sr.vx * realDt;
      sr.mesh.position.y += (sr.vy + t * 0.4) * realDt;
      sr.mesh.position.z += sr.vz * realDt;
      sr.mesh.scale.setScalar(0.55 + t * 2.15);
      sr.mat.opacity = Math.max(0, (1 - t) * (1 - t) * 0.85);
    }

    // 3. Velocity-stretched 60 fps impact sparks
    let sparkDirty = false;
    for (let i = 0; i < SPARK_COUNT; i++) {
      const s = this.sparks[i]!;
      if (!s.active) continue;
      sparkDirty = true;
      s.life -= effectDt;
      if (s.life <= 0) {
        s.active = false;
        this.dummy.position.set(0, -50, 0);
        this.dummy.scale.setScalar(0.0001);
        this.dummy.updateMatrix();
        this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      s.vy -= 12.5 * effectDt;
      const damp = Math.max(0, 1 - 1.4 * effectDt);
      s.vx *= damp;
      s.vz *= damp;
      s.x += s.vx * effectDt;
      s.z += s.vz * effectDt;
      const floor = terrainHeight(s.x, s.z) + 0.04;
      s.y += s.vy * effectDt;
      if (s.y < floor) {
        s.y = floor;
        s.vy = Math.abs(s.vy) * 0.42;
      }

      const frac = Math.max(0, s.life / s.maxLife);
      const speed = Math.hypot(s.vx, s.vy, s.vz);
      this.tmpDir.set(s.vx, s.vy, s.vz);
      if (speed > 0.01) {
        this.tmpDir.divideScalar(speed);
        this.tmpQuat.setFromUnitVectors(this.tmpUp, this.tmpDir);
      } else {
        this.tmpQuat.identity();
      }
      this.dummy.position.set(s.x, s.y, s.z);
      this.dummy.quaternion.copy(this.tmpQuat);
      this.dummy.scale.set(0.75 + frac * 0.6, s.length * (0.55 + Math.min(2.2, speed * 0.22)) * frac, 0.75 + frac * 0.6);
      this.dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (sparkDirty) this.sparkMesh.instanceMatrix.needsUpdate = true;

    // 4. Tumbling weathered-tin bolts & micro-gears
    let gearDirty = false;
    for (let i = 0; i < GEAR_COUNT; i++) {
      const g = this.gears[i]!;
      if (!g.active) continue;
      gearDirty = true;
      g.life -= effectDt;
      if (g.life <= 0) {
        g.active = false;
        this.dummy.position.set(0, -50, 0);
        this.dummy.scale.setScalar(0.0001);
        this.dummy.updateMatrix();
        this.gearMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      g.vy -= 13.0 * effectDt;
      const damp = Math.max(0, 1 - 0.85 * effectDt);
      g.vx *= damp;
      g.vz *= damp;
      g.x += g.vx * effectDt;
      g.z += g.vz * effectDt;
      const floor = terrainHeight(g.x, g.z) + 0.04;
      g.y += g.vy * effectDt;
      if (g.y < floor) {
        g.y = floor;
        g.vy = Math.abs(g.vy) * 0.38;
        g.vx *= 0.7;
        g.vz *= 0.7;
      }
      g.rotX += g.spinX * effectDt;
      g.rotY += g.spinY * effectDt;
      g.rotZ += g.spinZ * effectDt;

      const frac = Math.max(0, g.life / g.maxLife);
      const s = g.scale * Math.min(1, frac * 2.5);
      this.dummy.position.set(g.x, g.y, g.z);
      this.dummy.rotation.set(g.rotX, g.rotY, g.rotZ);
      this.dummy.scale.setScalar(s);
      this.dummy.updateMatrix();
      this.gearMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (gearDirty) this.gearMesh.instanceMatrix.needsUpdate = true;

    // 5. Expanding tactile wool-felt shockwave rings
    for (const sw of this.shockwaves) {
      if (!sw.active) continue;
      sw.life -= effectDt;
      if (sw.life <= 0) {
        sw.active = false;
        sw.mesh.visible = false;
        continue;
      }
      const t = 1 - sw.life / sw.maxLife;
      const eased = 1 - (1 - t) * (1 - t);
      const rad = 0.35 + eased * sw.maxRadius;
      sw.mesh.scale.set(rad, 1 - t * 0.45, rad);
      sw.mat.opacity = (1 - t) * (1 - t) * 0.78;
    }
  }

  /** Active transient micro-particles + ambient motes currently pooled on GPU. */
  get activeCount(): number {
    let n = AMBIENT_COUNT;
    for (const f of this.fibers) if (f.active) n++;
    for (const c of this.curls) if (c.active) n++;
    for (const p of this.poms) if (p.active) n++;
    for (const sr of this.smokeRings) if (sr.active) n++;
    for (const s of this.sparks) if (s.active) n++;
    for (const g of this.gears) if (g.active) n++;
    for (const sw of this.shockwaves) if (sw.active) n++;
    return n;
  }

  dispose(): void {
    for (const item of this.owned) {
      try {
        item.dispose();
      } catch {
        // Ignore already-disposed GPU item.
      }
    }
    this.owned.length = 0;
  }

  private keep<T extends { dispose(): void }>(item: T): T {
    this.owned.push(item);
    return item;
  }
}
