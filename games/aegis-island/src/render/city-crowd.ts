import * as THREE from "three";
import type { CityCrowdSpawn, World } from "../world/types.ts";
import type { ModelFactory, Rig } from "./models/index.ts";
import type { Quality } from "./stage.ts";

export const CROWD_BUDGET: Record<Quality, { total: number; rigged: number }> = {
  mobile: { total: 14, rigged: 4 },
  low: { total: 10, rigged: 3 },
  medium: { total: 22, rigged: 6 },
  high: { total: 34, rigged: 10 },
  ultra: { total: 48, rigged: 16 },
};

interface AgentState {
  spawn: CityCrowdSpawn;
  x: number;
  y: number;
  z: number;
  yaw: number;
  wp: number;
  phase: number;
  panic: number;
  fleeDx: number;
  fleeDz: number;
  cower: boolean;
  rig: Rig | null;
}

/**
 * Living civilian crowd inside the Citadel District:
 * - Uses the shared `models.human()` API for up-close articulated rigged characters (never forks it!)
 * - Uses GPU-instanced civilian bodies for mid/far LOD crowds so 48+ people hold 60 fps on Ultra
 * - Supports routines: walking, chats, shopkeepers, seated cafe, crate carriers, kids, fire tenders
 * - Reacts to player proximity (look-at, step aside) and gunfire (flee/cower)
 */
export class CityCrowd {
  readonly group = new THREE.Group();
  readonly count: number;
  readonly riggedCount: number;
  private readonly agents: AgentState[] = [];
  private readonly accentMats: THREE.MeshBasicMaterial[] = [];
  private readonly disposables: { dispose(): void }[] = [];
  // Instanced mid/far LOD parts (1 draw call per body part for the entire background crowd!)
  private readonly instTorso: THREE.InstancedMesh;
  private readonly instHead: THREE.InstancedMesh;
  private readonly instHair: THREE.InstancedMesh;
  private readonly instLegL: THREE.InstancedMesh;
  private readonly instLegR: THREE.InstancedMesh;
  private readonly instArmL: THREE.InstancedMesh;
  private readonly instArmR: THREE.InstancedMesh;
  private readonly instCrate: THREE.InstancedMesh;
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpEuler = new THREE.Euler(0, 0, 0, "YXZ");

  constructor(world: World, models: ModelFactory, quality: Quality) {
    const spawns = world.cityData?.crowd ?? [];
    const budget = CROWD_BUDGET[quality];
    // Prioritize Market Square walkers, tenders, chats & carriers for full sculpted rigged hero models!
    const mc = world.cityData?.marketCenter;
    const ordered = mc
      ? [...spawns].sort((a, b) => {
          const da = a.role === "shopkeeper" ? 999 : Math.hypot(a.x - mc.x, a.z - mc.z);
          const db = b.role === "shopkeeper" ? 999 : Math.hypot(b.x - mc.x, b.z - mc.z);
          return da - db;
        })
      : spawns;
    const active = ordered.slice(0, budget.total);
    this.count = active.length;
    this.riggedCount = Math.min(budget.rigged, active.length);

    // Sculpted anatomical tapered geometries for organic mid/far LOD crowds (no boxy sticks!)
    const torsoGeo = this.track(new THREE.CylinderGeometry(0.19, 0.15, 0.56, 10));
    torsoGeo.scale(1.15, 1.0, 0.72);
    const headGeo = this.track(new THREE.SphereGeometry(0.125, 10, 8));
    const hairGeo = this.track(new THREE.SphereGeometry(0.132, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.58));
    const legGeo = this.track(new THREE.CapsuleGeometry(0.068, 0.62, 4, 8));
    legGeo.translate(0, -0.37, 0);
    const armGeo = this.track(new THREE.CapsuleGeometry(0.052, 0.44, 4, 8));
    armGeo.translate(0, -0.24, 0);
    const crateGeo = this.track(new THREE.BoxGeometry(0.46, 0.34, 0.36));

    const clothMat = this.track(new THREE.MeshStandardMaterial({ roughness: 0.84, metalness: 0.04 }));
    const skinMat = this.track(new THREE.MeshStandardMaterial({ roughness: 0.68, metalness: 0.02 }));
    const hairMat = this.track(new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0.02 }));
    const pantMat = this.track(new THREE.MeshStandardMaterial({ color: 0x353b42, roughness: 0.88 }));
    const crateMat = this.track(new THREE.MeshStandardMaterial({ color: 0x7c5c3e, roughness: 0.82 }));

    const maxInst = Math.max(1, this.count);
    this.instTorso = new THREE.InstancedMesh(torsoGeo, clothMat, maxInst);
    this.instHead = new THREE.InstancedMesh(headGeo, skinMat, maxInst);
    this.instHair = new THREE.InstancedMesh(hairGeo, hairMat, maxInst);
    this.instLegL = new THREE.InstancedMesh(legGeo, pantMat, maxInst);
    this.instLegR = new THREE.InstancedMesh(legGeo, pantMat, maxInst);
    this.instArmL = new THREE.InstancedMesh(armGeo, clothMat, maxInst);
    this.instArmR = new THREE.InstancedMesh(armGeo, clothMat, maxInst);
    this.instCrate = new THREE.InstancedMesh(crateGeo, crateMat, maxInst);
    for (const m of [this.instTorso, this.instHead, this.instHair, this.instLegL, this.instLegR, this.instArmL, this.instArmR, this.instCrate]) {
      m.castShadow = quality === "ultra" || quality === "high";
      m.receiveShadow = true;
      m.frustumCulled = false;
      this.group.add(m);
    }

    const hairPalette = [0x1f1814, 0x3b2c20, 0x5c422c, 0x262422, 0x6e5b48];
    for (let i = 0; i < active.length; i++) {
      const sp = active[i]!;
      let rig: Rig | null = null;
      // Attach the shared rigged human model API for the closest/key hero civilian slots.
      if (i < this.riggedCount) {
        const accent = this.track(new THREE.MeshBasicMaterial({ color: sp.accent }));
        this.accentMats.push(accent);
        rig = models.human(sp.id, sp.suit, sp.armor, accent, {
          bare: sp.skin,
          armed: false,
          coat: sp.role === "shopkeeper" || sp.role === "tender",
          hood: sp.role === "carrier",
        });
        rig.root.position.set(sp.x, sp.y, sp.z);
        rig.root.rotation.y = sp.yaw;
        rig.root.scale.setScalar(sp.scale);
        this.group.add(rig.root);
      }

      const st: AgentState = {
        spawn: sp,
        x: sp.x,
        y: sp.y,
        z: sp.z,
        yaw: sp.yaw,
        wp: 0,
        phase: i * 1.17,
        panic: 0,
        fleeDx: 0,
        fleeDz: 0,
        cower: i % 3 === 0,
        rig,
      };
      this.agents.push(st);
      this.instTorso.setColorAt(i, new THREE.Color(sp.suit));
      this.instHead.setColorAt(i, new THREE.Color(sp.skin));
      this.instHair.setColorAt(i, new THREE.Color(hairPalette[i % hairPalette.length]!));
      this.instArmL.setColorAt(i, new THREE.Color(sp.suit));
      this.instArmR.setColorAt(i, new THREE.Color(sp.suit));
    }
    this.instTorso.instanceColor!.needsUpdate = true;
    this.instHead.instanceColor!.needsUpdate = true;
    this.instHair.instanceColor!.needsUpdate = true;
    this.instArmL.instanceColor!.needsUpdate = true;
    this.instArmR.instanceColor!.needsUpdate = true;
  }

  private track<T extends { dispose(): void }>(x: T): T {
    this.disposables.push(x);
    return x;
  }

  /** Called whenever a weapon fires nearby; civilians flee or cower briefly. */
  notifyGunfire(x: number, z: number): void {
    for (const a of this.agents) {
      const dx = a.x - x;
      const dz = a.z - z;
      const d = Math.hypot(dx, dz);
      if (d > 58) continue;
      a.panic = 6.5;
      const inv = d > 0.01 ? 1 / d : 1;
      a.fleeDx = dx * inv;
      a.fleeDz = dz * inv;
    }
  }

  update(dt: number, cam: THREE.Vector3, time: number): void {
    let instIdx = 0;

    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i]!;
      const sp = a.spawn;
      a.panic = Math.max(0, a.panic - dt);

      let moving = 0;
      const distPlayer = Math.hypot(cam.x - a.x, cam.z - a.z);

      if (a.panic > 0) {
        if (!a.cower) {
          // Flee away from gunfire
          a.x += a.fleeDx * 3.8 * dt;
          a.z += a.fleeDz * 3.8 * dt;
          a.yaw = Math.atan2(a.fleeDx, a.fleeDz);
          moving = 1.4;
        }
      } else if (sp.waypoints.length > 1) {
        // Walk loop between waypoints (walkers, carriers, kids)
        const target = sp.waypoints[a.wp]!;
        const dx = target.x - a.x;
        const dz = target.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.75) {
          a.wp = (a.wp + 1) % sp.waypoints.length;
        } else {
          // Soft step-aside when player passes within 3.8m
          let sx = 0;
          let sz = 0;
          if (distPlayer < 3.8 && distPlayer > 0.2) {
            const away = (3.8 - distPlayer) * 0.45;
            sx = ((a.x - cam.x) / distPlayer) * away;
            sz = ((a.z - cam.z) / distPlayer) * away;
          }
          const dirX = dx / d;
          const dirZ = dz / d;
          a.x += (dirX * sp.speed + sx) * dt;
          a.z += (dirZ * sp.speed + sz) * dt;
          a.yaw = Math.atan2(dirX, dirZ);
          moving = sp.role === "kid" ? 1.35 : 0.9;
        }
      } else if (distPlayer < 5.2 && sp.role !== "cafe") {
        // Look at the player gently when passing close!
        const targetYaw = Math.atan2(cam.x - a.x, cam.z - a.z);
        const diff = Math.atan2(Math.sin(targetYaw - a.yaw), Math.cos(targetYaw - a.yaw));
        a.yaw += diff * Math.min(1, dt * 4.5);
      }

      const stride = Math.sin(time * (moving > 0 ? 7.2 : 1.6) + a.phase);
      const bob = moving > 0 ? Math.abs(stride) * 0.05 : Math.sin(time * 1.9 + a.phase) * 0.015;
      const seated = sp.role === "cafe" && a.panic <= 0;
      const cowering = a.panic > 0 && a.cower;

      if (a.rig) {
        a.rig.root.position.set(a.x, a.y + (seated ? -0.32 : cowering ? -0.38 : 0), a.z);
        a.rig.root.rotation.y = a.yaw;
        // Drive the shared Rig joints cleanly without modifying human.ts
        const j = a.rig.joints;
        if (j.legL) j.legL.rotation.x = seated ? -1.4 : moving * stride * 0.55;
        if (j.legR) j.legR.rotation.x = seated ? -1.4 : -moving * stride * 0.55;
        if (j.armL) {
          j.armL.rotation.x = cowering
            ? -2.2
            : sp.role === "carrier"
              ? -1.1
              : sp.role === "tender"
                ? -0.85 + Math.sin(time * 2.5 + a.phase) * 0.1
                : sp.role === "chat"
                  ? -0.45 + Math.sin(time * 3.1 + a.phase) * 0.25
                  : -moving * stride * 0.45;
        }
        if (j.armR) {
          j.armR.rotation.x = cowering
            ? -2.2
            : sp.role === "carrier"
              ? -1.1
              : sp.role === "tender"
                ? -0.85 + Math.cos(time * 2.4 + a.phase) * 0.1
                : sp.role === "chat"
                  ? -0.5 + Math.cos(time * 2.9 + a.phase) * 0.28
                  : moving * stride * 0.45;
        }
        if (j.head) {
          j.head.rotation.y = distPlayer < 6.5 ? Math.sin(time * 0.8 + a.phase) * 0.1 : Math.sin(time * 0.9 + a.phase) * 0.22;
        }
        continue;
      }

      // GPU-instanced anatomical LOD body rendering (boots cleanly grounded at y = 0!)
      const sc = sp.scale;
      const baseH = seated ? 0.64 : cowering ? 0.58 : 1.02;
      const hipY = seated ? 0.4 : cowering ? 0.42 : 0.76;
      const cy = Math.cos(a.yaw);
      const sy = Math.sin(a.yaw);
      const place = (im: THREE.InstancedMesh, lx: number, ly: number, lz: number, rx: number, rz: number, sx: number, syS: number, sz: number) => {
        this.tmpPos.set(a.x + lx * cy + lz * sy, a.y + ly * sc + (seated ? 0 : bob), a.z - lx * sy + lz * cy);
        this.tmpEuler.set(rx, a.yaw, rz);
        this.tmpQuat.setFromEuler(this.tmpEuler);
        this.tmpScale.set(sx * sc, syS * sc, sz * sc);
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        im.setMatrixAt(instIdx, this.tmpMat);
      };

      place(this.instTorso, 0, baseH, 0, cowering ? 0.45 : 0, 0, 1, 1, 1);
      place(this.instHead, 0, baseH + 0.41, cowering ? 0.14 : 0, 0, 0, 1, 1, 1);
      place(this.instHair, 0, baseH + 0.44, cowering ? 0.13 : -0.01, -0.15, 0, 1, 1, 1);
      place(this.instLegL, -0.095, hipY, 0, seated ? -1.38 : moving * stride * 0.52, 0, 1, 1, 1);
      place(this.instLegR, 0.095, hipY, 0, seated ? -1.38 : -moving * stride * 0.52, 0, 1, 1, 1);
      const armLX = cowering ? -2.2 : sp.role === "carrier" ? -1.1 : sp.role === "tender" ? -0.9 : -moving * stride * 0.42;
      const armRX = cowering ? -2.2 : sp.role === "carrier" ? -1.1 : sp.role === "tender" ? -0.85 : moving * stride * 0.42;
      place(this.instArmL, -0.23, baseH + 0.19, 0, armLX, 0.08, 1, 1, 1);
      place(this.instArmR, 0.23, baseH + 0.19, 0, armRX, -0.08, 1, 1, 1);
      if (sp.role === "carrier") {
        place(this.instCrate, 0, baseH - 0.02, 0.34, 0, 0, 1, 1, 1);
      } else {
        this.tmpMat.makeScale(0, 0, 0);
        this.instCrate.setMatrixAt(instIdx, this.tmpMat);
      }
      instIdx++;
    }

    for (const m of [this.instTorso, this.instHead, this.instHair, this.instLegL, this.instLegR, this.instArmL, this.instArmR, this.instCrate]) {
      m.count = instIdx;
      m.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}
