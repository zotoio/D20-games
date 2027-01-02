import * as THREE from "three";
import { clamp, clamp01, damp, lerp } from "@demos/core";
import { BipedGait, type SkinnedInstance } from "@demos/render";
import { poseLeg, type Rig } from "../render/models/index.ts";
import type { Stage } from "../render/stage.ts";
import { RUN_CYCLE_M, SPRINT_CYCLE_M, WALK_CYCLE_M, smoothstep } from "./gait.ts";

export interface HumanPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  vx: number;
  vz: number;
  crouch: boolean;
  air: boolean;
  seated: boolean;
  /** Idle people breathe, shift weight and look around. */
  idle: boolean;
  /** True while conversing with the player; plays the Talk gesture clip. */
  talking?: boolean;
  /** First friendly-fire warning: face the shooter with an open, angry stance. */
  warn?: boolean;
  /** Last warning or hunt: rifle up, aimed at the player. */
  threat?: boolean;
}

const _headLookQuat = new THREE.Quaternion();
const _headLookEuler = new THREE.Euler(0, 0, 0, "YXZ");
const _chestFlinchQuat = new THREE.Quaternion();
const _xAxis = new THREE.Vector3(1, 0, 0);
const _yAxis = new THREE.Vector3(0, 1, 0);
const _zAxis = new THREE.Vector3(0, 0, 1);
const _ikA = new THREE.Vector3();
const _ikB = new THREE.Vector3();
const _ikC = new THREE.Vector3();
const _ikTarget = new THREE.Vector3();
const _ikPole = new THREE.Vector3();
const _ikDir = new THREE.Vector3();
const _ikAxis = new THREE.Vector3();
const _ikBend = new THREE.Vector3();
const _ikElbow = new THREE.Vector3();
const _ikFrom = new THREE.Vector3();
const _ikTo = new THREE.Vector3();
const _ikOrigin = new THREE.Vector3();
const _ikParentQ = new THREE.Quaternion();
const _ikWorldQ = new THREE.Quaternion();
const _ikDelta = new THREE.Quaternion();
const _gunWorldQ = new THREE.Quaternion();
const _handWorldQ = new THREE.Quaternion();

/** Procedural spring-driven locomotion & weight transfer for NPCs, bots and other players. */
export class HumanView {
  readonly rig: Rig;
  private readonly gait = new BipedGait(Math.random() * 10);
  private prevYaw: number | null = null;
  private flash = 0;
  private flinch = 0;
  private flinchSide = 0;
  private rim: THREE.Mesh | null = null;
  private readonly hitFlash = new THREE.MeshStandardMaterial({
    color: 0xb7aea4,
    emissive: 0xc45a3a,
    emissiveIntensity: 0.22,
    roughness: 0.72,
    metalness: 0.08,
  });
  private gaitPhase = 0;
  private aimHold = 0;
  private gripsReady = false;
  private readonly gripLocalL = new THREE.Vector3();
  private readonly gripLocalR = new THREE.Vector3();
  private readonly handRelL = new THREE.Quaternion();
  private readonly handRelR = new THREE.Quaternion();
  private readonly armed: boolean;
  private readonly stage: Stage;
  headYaw = 0;

  constructor(stage: Stage, rig: Rig, armed: boolean) {
    this.stage = stage;
    this.rig = rig;
    this.armed = armed;
    stage.scene.add(rig.root);
  }

  /** Sample hand grips from the Aim pose so later IK can keep both hands on the rifle. */
  private captureGrips(active: SkinnedInstance): void {
    const gun = this.rig.joints.gun;
    const left = active.bones.get("Hand.L");
    const right = active.bones.get("Hand.R");
    if (!gun || !left || !right) return;
    gun.updateWorldMatrix(true, false);
    left.updateWorldMatrix(true, false);
    right.updateWorldMatrix(true, false);
    left.updateWorldMatrix(true, false);
    right.updateWorldMatrix(true, false);
    gun.updateWorldMatrix(true, false);
    left.getWorldPosition(this.gripLocalL);
    right.getWorldPosition(this.gripLocalR);
    gun.worldToLocal(this.gripLocalL);
    gun.worldToLocal(this.gripLocalR);
    gun.getWorldQuaternion(_gunWorldQ).invert();
    left.getWorldQuaternion(this.handRelL).premultiply(_gunWorldQ);
    right.getWorldQuaternion(this.handRelR).premultiply(_gunWorldQ);
    this.gripsReady = true;
  }

  /** Bots can start a run before they ever stand in Aim, so sample the rifle pose once. */
  private ensureGrips(active: SkinnedInstance): void {
    if (!this.armed || this.gripsReady || active !== this.rig.skinned) return;
    active.play("Aim", 0, 1);
    active.update(0);
    this.socketGun(active);
    this.captureGrips(active);
  }

  hit(side = 0): void {
    this.flash = 0.07;
    this.flinch = 1;
    this.flinchSide = clamp(side, -1, 1);
  }

  /** Red distance rim so a betrayed ally stays readable while hunting. */
  setBetrayedRim(on: boolean): void {
    if (on && !this.rim) {
      this.rim = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.34, 1.12, 4, 12),
        new THREE.MeshBasicMaterial({
          color: 0xff2a1c,
          side: THREE.BackSide,
          transparent: true,
          opacity: 0.72,
          depthTest: true,
          depthWrite: false,
        }),
      );
      this.rim.scale.setScalar(1.07);
      this.rim.position.y = 0.98;
      this.rig.root.add(this.rim);
    }
    if (this.rim) this.rim.visible = on;
  }

  update(dt: number, p: HumanPose): void {
    const { root, joints: j, skin } = this.rig;
    this.flash -= dt;
    this.flinch = damp(this.flinch, 0, 11, dt);
    const flashing = this.flash > 0;
    for (const s of skin) s.material = flashing ? this.hitFlash : ((s.userData.baseMat as THREE.Material | undefined) ?? this.stage.models.cloth);
    root.position.set(p.x, p.y, p.z);
    root.rotation.y = p.yaw;
    // Toggle LOD0 / LOD1 cleanly by camera distance when a LOD1 skeleton is attached.
    if (this.rig.skinned && this.rig.skinnedLod1) {
      const cam = this.stage.camera.position;
      const dx = p.x - cam.x;
      const dz = p.z - cam.z;
      const far = dx * dx + dz * dz > 28 * 28;
      this.rig.skinned.root.visible = !far;
      this.rig.skinnedLod1.root.visible = far;
    }
    const sin = Math.sin(p.yaw);
    const cos = Math.cos(p.yaw);
    const fwd = -(p.vx * sin + p.vz * cos);
    const side = p.vx * cos - p.vz * sin;
    let turnRate = 0;
    if (this.prevYaw !== null && dt > 1e-4) {
      let dy = p.yaw - this.prevYaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      turnRate = clamp(dy / dt, -6, 6);
    }
    this.prevYaw = p.yaw;

    const g = this.gait.update({
      dt,
      fwd,
      side,
      turnRate,
      crouch: p.crouch,
      air: p.air,
      seated: p.seated,
      idle: p.idle,
      flinch: this.flinch,
    });

    // When using a Blender-rigged SkinnedMesh GLB, drive speed-matched locomotion
    // + non-accumulating quaternion head look-at (applied after mixer overwrites the bone track).
    if (this.rig.skinned) {
      const speed = Math.hypot(p.vx, p.vz);
      const moving = !(p.seated || p.air || speed <= 0.35);
      const sprintW = moving ? smoothstep(6.5, 7.7, speed) : 0;
      const runW = moving ? smoothstep(2.1, 3.3, speed) * (1 - sprintW) : 0;
      const walkW = moving ? (1 - runW - sprintW) * clamp01((speed - 0.25) / 0.45) : 0;
      const idleW = Math.max(0, 1 - walkW - runW - sprintW);
      if (moving) {
        const runShare = runW + sprintW > 1e-4 ? runW / (runW + sprintW) : 0;
        const cycleM = lerp(lerp(WALK_CYCLE_M, RUN_CYCLE_M, runShare), SPRINT_CYCLE_M, sprintW);
        this.gaitPhase = (this.gaitPhase + (speed * dt) / Math.max(0.45, cycleM)) % 1;
      }
      const poseOne = (active: SkinnedInstance): void => {
        this.ensureGrips(active);
        if (!moving) {
          const clip = p.seated ? "Seat" : p.talking || p.warn ? "Talk" : this.armed && (!p.idle || p.threat) ? "Aim" : "Idle";
          active.play(clip, 0.18, 1);
          active.update(dt);
          // Capture the rifle carry after Aim has posed the arms, not from the bind pose.
          if (this.armed && clip === "Aim") {
            this.aimHold += dt;
            if (this.aimHold > 0.2 && active === this.rig.skinned) {
              this.socketGun(active);
              this.captureGrips(active);
            }
          } else this.aimHold = 0;
        } else {
          this.aimHold = 0;
          active.locomote({ idle: idleW, walk: walkW, run: runW, sprint: sprintW }, this.gaitPhase);
          active.update(dt);
          this.leanIntoMotion(active, g, speed);
          if (this.armed) this.poseRifleUpper(active, speed);
        }
        if (!moving || !this.armed) this.restoreSpine(active);
        const headBone = active.bones.get("Head");
        if (headBone) {
          const targetHeadYaw = clamp(this.headYaw + g.idleLookYaw, -0.75, 0.75) * 0.65;
          const targetHeadPitch = clamp(p.pitch * 0.32 + g.idleLookPitch, -0.35, 0.35);
          _headLookEuler.set(targetHeadPitch, targetHeadYaw, 0, "YXZ");
          _headLookQuat.setFromEuler(_headLookEuler);
          headBone.quaternion.multiply(_headLookQuat);
        }
        const chestBone = active.bones.get("Chest");
        if (chestBone && this.flinch > 0.01) {
          _chestFlinchQuat.setFromAxisAngle(_xAxis, -this.flinch * 0.28);
          chestBone.quaternion.multiply(_chestFlinchQuat);
          _chestFlinchQuat.setFromAxisAngle(_zAxis, this.flinch * this.flinchSide * 0.34);
          chestBone.quaternion.multiply(_chestFlinchQuat);
        }
        if (p.warn) {
          const spine = active.bones.get("Spine") ?? chestBone;
          if (spine) {
            _chestFlinchQuat.setFromAxisAngle(_xAxis, -0.12);
            spine.quaternion.multiply(_chestFlinchQuat);
          }
        }
      };
      poseOne(this.rig.skinned);
      if (this.rig.skinnedLod1) poseOne(this.rig.skinnedLod1);
      const shown = this.rig.skinnedLod1 && !this.rig.skinned.root.visible ? this.rig.skinnedLod1 : this.rig.skinned;
      this.socketGun(shown);
      if (this.armed && moving) this.finishRifle(shown, speed);
      return;
    }

    const c = g.phase;
    const amp = lerp(0.32, 0.56, g.run) * g.moving;
    const hipY = p.seated ? 0.62 : 0.93 - g.crouch * 0.3 + g.hipBob;
    j.hips!.position.set(g.hipShiftX, hipY, 0);
    j.hips!.rotation.set(g.hipPitch, g.hipYaw, g.hipRoll);

    for (const [n, ph] of [["L", 0], ["R", 1]] as const) {
      const hip = j[`hip${n}`]!;
      const knee = j[`knee${n}`]!;
      if (p.seated) {
        hip.rotation.x = 1.35;
        knee.rotation.x = -1.2;
        continue;
      }
      const a = c + ph * Math.PI;
      const dir = fwd < -0.3 ? -1 : 1;
      const z = p.air ? (ph ? 0.14 : -0.3) : -Math.sin(a) * amp * dir + (g.crouch > 0.5 ? (ph ? 0.18 : -0.18) : 0);
      const lift = p.air ? 0.28 : Math.max(0, Math.cos(a)) * lerp(0.15, 0.33, g.run) * g.moving;
      poseLeg(hip, knee, 0.43, 0.46, -(hipY - 0.1) + lift, z, 1);
      hip.rotation.z = clamp(-side * 0.022 - g.hipRoll * 0.55, -0.14, 0.14);
    }

    const t = j.torso!;
    t.rotation.set(
      g.torsoPitch + (this.armed ? p.pitch * 0.45 : 0) - this.flinch * 0.28 - (p.warn ? 0.1 : 0),
      g.torsoYaw,
      g.torsoRoll + this.flinch * this.flinchSide * 0.32,
    );
    const targetHeadYaw = clamp(this.headYaw + g.idleLookYaw, -1.1, 1.1);
    j.head!.rotation.y = damp(j.head!.rotation.y, targetHeadYaw, 6, dt);
    j.head!.rotation.x = damp(j.head!.rotation.x, p.pitch * 0.45 + g.crouch * 0.28 + g.run * 0.12 + g.idleLookPitch, 6, dt);
    j.head!.rotation.z = damp(j.head!.rotation.z, -g.torsoRoll * 0.45, 7, dt);

    if (this.armed) {
      const bob = Math.sin(c * 2) * 0.036 * g.moving + g.breath * 0.014;
      if (p.warn && !p.threat) {
        j.armR!.rotation.set(0.18 + bob, 0.2, -0.55);
        j.elbowR!.rotation.set(0.55, 0.2, 0);
        j.armL!.rotation.set(0.42 + bob, -0.15, 0.7);
        j.elbowL!.rotation.set(0.7, -0.2, 0);
        j.gun!.rotation.x = 0.55;
      } else {
        j.armR!.rotation.set(0.72 + bob, 0, -0.16);
        j.elbowR!.rotation.set(0.95, 0.35, 0);
        j.armL!.rotation.set(1.18 + bob, 0, 0.36);
        j.elbowL!.rotation.set(0.42, -0.45, 0);
        j.gun!.rotation.x = p.pitch * 0.4 + g.breath * 0.015;
      }
    } else {
      for (const [n, s] of [["L", 1], ["R", -1]] as const) {
        const swing = Math.sin(c) * -s * lerp(0.52, 0.78, g.run) * g.moving;
        j[`arm${n}`]!.rotation.set(swing + g.breath * 0.03, 0, s * (-0.09 - g.run * 0.04));
        j[`elbow${n}`]!.rotation.x = 0.22 + Math.max(0, swing) * 0.42 + g.run * 0.85;
      }
      if (p.idle) {
        // Natural conversational hand gesture with wrist-like follow-through.
        const gest = clamp01(Math.sin(this.gait.time * 0.55) * 2 - 0.85);
        j.armR!.rotation.x += gest * 0.52;
        j.elbowR!.rotation.x += gest * (1.05 + Math.sin(this.gait.time * 3.8) * 0.14);
        j.armL!.rotation.x += gest * 0.14;
      }
    }
  }

  dispose(): void {
    this.hitFlash.dispose();
    if (this.rim) {
      this.rim.geometry.dispose();
      (this.rim.material as THREE.Material).dispose();
    }
    this.rig.skinned?.dispose();
    this.rig.skinnedLod1?.dispose();
    this.rig.root.removeFromParent();
  }

  /** Keep the carried rifle on the chest so lean and bob do not leave the hands behind. */
  private socketGun(active: SkinnedInstance): void {
    const gun = this.rig.joints.gun;
    const chest = active.bones.get("Chest");
    if (!gun || !chest || gun.parent === chest) return;
    chest.attach(gun);
    gun.userData.carry = gun.position.clone();
    gun.userData.carryRoll = gun.rotation.z;
  }

  private leanIntoMotion(active: SkinnedInstance, g: { torsoPitch: number; torsoRoll: number }, speed: number): void {
    const hips = active.bones.get("Hips");
    const chest = active.bones.get("Chest");
    // Local -Z is forward. Negative X pitch tips the chest that way.
    // Run clip sits near 12°. Sprint clip dives past 25°, so ease the chest back up.
    const extra = -smoothstep(6.3, 7.8, speed) * 0.2;
    if (hips) {
      _chestFlinchQuat.setFromAxisAngle(_xAxis, -extra * 0.25);
      hips.quaternion.multiply(_chestFlinchQuat);
    }
    if (chest) {
      _headLookEuler.set(g.torsoPitch * 0.2 - extra, 0, g.torsoRoll * 0.4, "YXZ");
      _headLookQuat.setFromEuler(_headLookEuler);
      chest.quaternion.multiply(_headLookQuat);
    }
  }

  /**
   * Spine and shoulders counter the pelvis. Hands stay IK-locked to the rifle,
   * and the rifle lags the torso instead of riding it as one block.
   */
  private poseRifleUpper(active: SkinnedInstance, speed: number): void {
    const pace = clamp01((speed - 1.2) / 6.2);
    const sprint = smoothstep(6.3, 7.8, speed);
    const phase = this.gaitPhase * Math.PI * 2;
    const swing = Math.sin(phase);
    const plant = 0.5 + 0.5 * Math.cos(phase * 2);

    const hips = active.bones.get("Hips");
    const spine = active.bones.get("Spine");
    const chest = active.bones.get("Chest");
    // The retargeted hips barely yaw, so the stride itself is the pelvis beat.
    // Spine carries about 8° at a run, opposite that beat. The chest adds a
    // little more, and the clavicles twist the other way so the shoulders
    // do not ride the torso as one block.
    const pelvisYaw = hips ? yawOf(hips.quaternion) : 0;
    const counter = clamp(-pelvisYaw * 0.5 - swing * lerp(0.16, 0.22, Math.max(pace, sprint)), -0.24, 0.24);
    if (spine) {
      // Walk and sprint hold the spine rotation still. Three.js then skips the
      // mixer write, so a multiply would stack every frame and fold the torso.
      holdClipPose(spine);
      _headLookEuler.set(plant * 0.06 * pace, counter * 0.8, swing * 0.04 * pace, "YXZ");
      _headLookQuat.setFromEuler(_headLookEuler);
      spine.quaternion.multiply(_headLookQuat);
      rememberProceduralPose(spine);
      spine.userData.gaitYaw = counter * 0.8;
      // The run clips leave spine translation alone, so the plant dip has to be absolute.
      const baseY = (spine.userData.gaitBaseY ??= spine.position.y) as number;
      spine.position.y = baseY - plant * 0.022 * pace;
    }
    if (chest) {
      holdClipPose(chest);
      _headLookEuler.set(plant * 0.07 * pace, counter * 0.22, -swing * 0.035 * pace, "YXZ");
      _headLookQuat.setFromEuler(_headLookEuler);
      chest.quaternion.multiply(_headLookQuat);
      rememberProceduralPose(chest);
      chest.userData.gaitYaw = counter * 0.22;
    }

    for (const [name, side] of [["Shoulder.L", 1], ["Shoulder.R", -1]] as const) {
      const shoulder = active.bones.get(name);
      if (!shoulder) continue;
      holdClipPose(shoulder);
      // Clavicles twist against the chest so the shoulders do not ride it as one block.
      _headLookEuler.set(plant * 0.03 * pace, -counter * 0.85, side * (0.04 + plant * 0.05) * pace, "YXZ");
      _headLookQuat.setFromEuler(_headLookEuler);
      shoulder.quaternion.multiply(_headLookQuat);
      rememberProceduralPose(shoulder);
      shoulder.userData.gaitYaw = -counter * 0.85;
    }
  }

  private restoreSpine(active: SkinnedInstance): void {
    const spine = active.bones.get("Spine");
    if (spine) {
      const baseY = spine.userData.gaitBaseY;
      if (typeof baseY === "number") spine.position.y = baseY;
    }
    for (const name of ["Spine", "Chest", "Shoulder.L", "Shoulder.R"]) {
      const bone = active.bones.get(name);
      if (!bone) continue;
      const clip = bone.userData.gaitClipQ as THREE.Quaternion | undefined;
      const out = bone.userData.gaitOutQ as THREE.Quaternion | undefined;
      // Idle usually rewrites these bones. If a track is still, put the clip pose back.
      if (clip && out && bone.quaternion.angleTo(out) < 1e-4) bone.quaternion.copy(clip);
      bone.userData.gaitOutQ = undefined;
    }
  }

  /** Rifle lags the torso. Both skeletons then IK their hands onto the same grips. */
  private finishRifle(shown: SkinnedInstance, speed: number): void {
    const gun = this.rig.joints.gun;
    if (!gun) return;
    const pace = clamp01((speed - 1.2) / 6.2);
    const lagPhase = (this.gaitPhase - 0.18 + 1) % 1;
    const lag = lagPhase * Math.PI * 2;
    const lagPlant = 0.5 + 0.5 * Math.cos(lag * 2);
    const plant = 0.5 + 0.5 * Math.cos(this.gaitPhase * Math.PI * 4);
    const base = (gun.userData.carry ??= gun.position.clone()) as THREE.Vector3;
    gun.position.set(base.x, base.y - lagPlant * 0.046 * pace, base.z + Math.sin(lag) * 0.02 * pace);
    const roll = (gun.userData.carryRoll ??= gun.rotation.z) as number;
    gun.rotation.z = roll + Math.sin(lag) * 0.12 * pace;
    gun.userData.lagY = gun.position.y - base.y;
    gun.userData.lagRoll = gun.rotation.z - roll;
    if (!this.gripsReady) return;
    for (let i = 0; i < 3; i++) this.pullRifleIntoReach(shown, gun);
    this.keepElbowsBent(shown, gun);
    gun.updateWorldMatrix(true, false);
    this.lockHand(shown, "L", gun, this.gripLocalL, this.handRelL, plant, pace);
    this.lockHand(shown, "R", gun, this.gripLocalR, this.handRelR, plant, pace);
    const other = shown === this.rig.skinned ? this.rig.skinnedLod1 : this.rig.skinned;
    if (other) {
      this.lockHand(other, "L", gun, this.gripLocalL, this.handRelL, plant, pace);
      this.lockHand(other, "R", gun, this.gripLocalR, this.handRelR, plant, pace);
    }
  }

  /** Keep a bend in each elbow so the plant can flex the arm instead of locking it straight. */
  private keepElbowsBent(active: SkinnedInstance, gun: THREE.Object3D): void {
    const chest = active.bones.get("Chest");
    if (!chest) return;
    chest.updateWorldMatrix(true, false);
    chest.getWorldPosition(_ikOrigin);
    for (let i = 0; i < 4; i++) {
      let pulled = false;
      for (const side of ["R", "L"] as const) {
        const shoulder = active.bones.get(`UpperArm.${side}`);
        const fore = active.bones.get(`ForeArm.${side}`);
        const hand = active.bones.get(`Hand.${side}`);
        if (!shoulder || !fore || !hand) continue;
        gun.updateWorldMatrix(true, false);
        shoulder.getWorldPosition(_ikA);
        fore.getWorldPosition(_ikC);
        hand.getWorldPosition(_ikTarget);
        const reach = _ikA.distanceTo(_ikC) + _ikC.distanceTo(_ikTarget);
        _ikTarget.copy(side === "R" ? this.gripLocalR : this.gripLocalL);
        gun.localToWorld(_ikTarget);
        const need = _ikA.distanceTo(_ikTarget);
        if (need < reach * 0.92) continue;
        gun.getWorldPosition(_ikB);
        _ikDir.copy(_ikOrigin).sub(_ikB);
        if (_ikDir.lengthSq() < 1e-8) continue;
        _ikDir.normalize();
        _ikB.addScaledVector(_ikDir, Math.min(0.03, need - reach * 0.9));
        gun.parent?.worldToLocal(_ikB);
        gun.position.copy(_ikB);
        pulled = true;
      }
      if (!pulled) break;
    }
  }

  /** Slide the rifle back toward the chest if a grip has moved past arm reach. */
  private pullRifleIntoReach(active: SkinnedInstance, gun: THREE.Object3D): void {
    for (const side of ["R", "L"] as const) {
      const shoulder = active.bones.get(`UpperArm.${side}`);
      const fore = active.bones.get(`ForeArm.${side}`);
      const hand = active.bones.get(`Hand.${side}`);
      if (!shoulder || !fore || !hand) continue;
      gun.updateWorldMatrix(true, false);
      shoulder.getWorldPosition(_ikA);
      fore.getWorldPosition(_ikB);
      hand.getWorldPosition(_ikC);
      const reach = _ikA.distanceTo(_ikB) + _ikB.distanceTo(_ikC) - 0.015;
      _ikTarget.copy(side === "R" ? this.gripLocalR : this.gripLocalL);
      gun.localToWorld(_ikTarget);
      const need = _ikA.distanceTo(_ikTarget);
      if (need <= reach) continue;
      _ikDir.copy(_ikA).sub(_ikTarget).normalize();
      gun.getWorldPosition(_ikOrigin);
      _ikOrigin.addScaledVector(_ikDir, need - reach);
      gun.parent?.worldToLocal(_ikOrigin);
      gun.position.copy(_ikOrigin);
    }
  }

  private lockHand(
    active: SkinnedInstance,
    side: "L" | "R",
    gun: THREE.Object3D,
    grip: THREE.Vector3,
    handRel: THREE.Quaternion,
    plant: number,
    pace: number,
  ): void {
    const upper = active.bones.get(`UpperArm.${side}`);
    const fore = active.bones.get(`ForeArm.${side}`);
    const hand = active.bones.get(`Hand.${side}`);
    if (!upper || !fore || !hand) return;
    _ikTarget.copy(grip);
    gun.updateWorldMatrix(true, false);
    gun.localToWorld(_ikTarget);
    fore.getWorldPosition(_ikPole);
    // Elbow give: the pole drops a little at plant so the arm absorbs the stride.
    _ikPole.y -= 0.08 + plant * 0.11 * pace;
    solveTwoBone(upper, fore, hand, _ikTarget, _ikPole);
    gun.getWorldQuaternion(_gunWorldQ);
    _handWorldQ.copy(_gunWorldQ).multiply(handRel);
    hand.parent?.getWorldQuaternion(_ikParentQ);
    hand.quaternion.copy(_ikParentQ.invert().multiply(_handWorldQ));
  }
}

/**
 * Three.js writes a bone only when the clip sample changes. A constant track
 * leaves last frame's procedural offset in place, so start from the clip pose.
 */
function holdClipPose(bone: THREE.Bone): void {
  const clip = bone.userData.gaitClipQ as THREE.Quaternion | undefined;
  const out = bone.userData.gaitOutQ as THREE.Quaternion | undefined;
  if (!clip || !out) {
    bone.userData.gaitClipQ = bone.quaternion.clone();
    return;
  }
  if (bone.quaternion.angleTo(out) < 1e-4) bone.quaternion.copy(clip);
  else (bone.userData.gaitClipQ as THREE.Quaternion).copy(bone.quaternion);
}

function rememberProceduralPose(bone: THREE.Bone): void {
  const out = (bone.userData.gaitOutQ ??= new THREE.Quaternion()) as THREE.Quaternion;
  out.copy(bone.quaternion);
}

function yawOf(q: THREE.Quaternion): number {
  return Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.z * q.z));
}

function rotateBoneToward(bone: THREE.Bone, fromWorld: THREE.Vector3, toWorld: THREE.Vector3): void {
  bone.getWorldPosition(_ikOrigin);
  _ikFrom.copy(fromWorld).sub(_ikOrigin);
  _ikTo.copy(toWorld).sub(_ikOrigin);
  if (_ikFrom.lengthSq() < 1e-10 || _ikTo.lengthSq() < 1e-10) return;
  _ikFrom.normalize();
  _ikTo.normalize();
  _ikDelta.setFromUnitVectors(_ikFrom, _ikTo);
  bone.getWorldQuaternion(_ikWorldQ);
  _ikWorldQ.premultiply(_ikDelta);
  bone.parent?.getWorldQuaternion(_ikParentQ);
  bone.quaternion.copy(_ikParentQ.invert().multiply(_ikWorldQ));
  bone.updateWorldMatrix(false, true);
}

/** Two-bone IK. The pole keeps the elbow on the same side as the current bend. */
function solveTwoBone(upper: THREE.Bone, fore: THREE.Bone, hand: THREE.Bone, target: THREE.Vector3, pole: THREE.Vector3): void {
  upper.updateWorldMatrix(true, true);
  upper.getWorldPosition(_ikA);
  fore.getWorldPosition(_ikB);
  hand.getWorldPosition(_ikC);
  const lab = _ikA.distanceTo(_ikB);
  const lcb = _ikC.distanceTo(_ikB);
  let lat = _ikA.distanceTo(target);
  const maxReach = (lab + lcb) * 0.995;
  const minReach = Math.abs(lab - lcb) + 1e-4;
  lat = clamp(lat, minReach, maxReach);
  _ikDir.copy(target).sub(_ikA);
  if (_ikDir.lengthSq() < 1e-10) return;
  _ikDir.normalize();
  _ikAxis.copy(pole).sub(_ikA).cross(_ikDir);
  if (_ikAxis.lengthSq() < 1e-8) _ikAxis.crossVectors(_ikDir, _yAxis);
  if (_ikAxis.lengthSq() < 1e-8) _ikAxis.crossVectors(_ikDir, _zAxis);
  _ikAxis.normalize();
  _ikBend.copy(_ikAxis).cross(_ikDir).normalize();
  const cosA = clamp((lab * lab + lat * lat - lcb * lcb) / (2 * lab * lat), -1, 1);
  const angA = Math.acos(cosA);
  _ikElbow.copy(_ikA).addScaledVector(_ikDir, Math.cos(angA) * lab).addScaledVector(_ikBend, Math.sin(angA) * lab);
  rotateBoneToward(upper, _ikB, _ikElbow);
  fore.getWorldPosition(_ikB);
  hand.getWorldPosition(_ikC);
  rotateBoneToward(fore, _ikC, target);
  // A few reach passes close the last centimetres after the analytic bend.
  for (let i = 0; i < 4; i++) {
    fore.getWorldPosition(_ikB);
    hand.getWorldPosition(_ikC);
    rotateBoneToward(fore, _ikC, target);
    upper.getWorldPosition(_ikA);
    hand.getWorldPosition(_ikC);
    rotateBoneToward(upper, _ikC, target);
  }
}

/** Small name tag drawn on a canvas texture. Names are painted, never parsed as markup. */
export function nameTag(text: string, color: string): THREE.Sprite {
  const c = document.createElement("canvas");
  c.width = 320;
  c.height = 48;
  const g = c.getContext("2d")!;
  g.font = "600 26px 'Barlow Condensed', sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.shadowColor = "rgba(0,0,0,0.9)";
  g.shadowBlur = 6;
  g.fillStyle = color;
  g.fillText(text, 160, 24);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false, sizeAttenuation: true }));
  s.scale.set(text.length > 12 ? 2.15 : 1.5, 0.28, 1);
  s.position.y = 1.82;
  s.userData.wide = text.length > 12 ? 2.15 : 1.5;
  return s;
}

const _tagAt = new THREE.Vector3();

/** Places a name tag just above the head bone and scales it with view distance. */
export function placeNameTag(tag: THREE.Sprite, head: THREE.Object3D, root: THREE.Object3D, distance: number): void {
  head.updateWorldMatrix(true, false);
  _tagAt.setFromMatrixPosition(head.matrixWorld);
  _tagAt.y += 0.38;
  root.worldToLocal(_tagAt);
  tag.position.copy(_tagAt);
  const k = Math.min(1.28, Math.max(0.78, distance / 7.5));
  const wide = (tag.userData.wide as number | undefined) ?? 1.5;
  tag.scale.set(wide * k, 0.28 * k, 1);
}

export function disposeTag(s: THREE.Sprite): void {
  s.material.map?.dispose();
  s.material.dispose();
  s.removeFromParent();
}
