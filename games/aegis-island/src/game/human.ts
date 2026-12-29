import * as THREE from "three";
import { clamp, clamp01, damp, lerp } from "@demos/core";
import { BipedGait } from "@demos/render";
import { poseLeg, type Rig } from "../render/models/index.ts";
import type { Stage } from "../render/stage.ts";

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
}

const _headLookQuat = new THREE.Quaternion();
const _headLookEuler = new THREE.Euler(0, 0, 0, "YXZ");
const _chestFlinchQuat = new THREE.Quaternion();
const _xAxis = new THREE.Vector3(1, 0, 0);

/** Procedural spring-driven locomotion & weight transfer for NPCs, bots and other players. */
export class HumanView {
  readonly rig: Rig;
  private readonly gait = new BipedGait(Math.random() * 10);
  private prevYaw: number | null = null;
  private flash = 0;
  private flinch = 0;
  private readonly armed: boolean;
  private readonly stage: Stage;
  headYaw = 0;

  constructor(stage: Stage, rig: Rig, armed: boolean) {
    this.stage = stage;
    this.rig = rig;
    this.armed = armed;
    stage.scene.add(rig.root);
  }

  hit(): void {
    this.flash = 0.08;
    this.flinch = 1;
  }

  update(dt: number, p: HumanPose): void {
    const { root, joints: j, skin } = this.rig;
    this.flash -= dt;
    this.flinch = damp(this.flinch, 0, 11, dt);
    const m = this.stage.models;
    const flashing = this.flash > 0;
    for (const s of skin) s.material = flashing ? m.flash : ((s.userData.baseMat as THREE.Material | undefined) ?? m.cloth);
    root.position.set(p.x, p.y, p.z);
    root.rotation.y = p.yaw;
    // Toggle LOD0 / LOD1 cleanly by camera distance when a LOD1 skeleton is attached.
    if (this.rig.skinned && this.rig.skinnedLod1) {
      const cam = this.stage.camera.position;
      const dx = p.x - cam.x;
      const dz = p.z - cam.z;
      const dLod = this.stage.npcLodDistance;
      const far = dx * dx + dz * dz > dLod * dLod;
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

    // When using a Blender-rigged SkinnedMesh GLB, drive smooth AnimationMixer crossfades
    // + non-accumulating quaternion head look-at (applied after mixer overwrites the bone track).
    if (this.rig.skinned) {
      const speed = Math.hypot(p.vx, p.vz);
      const clip = p.seated
        ? "Seat"
        : speed > 4.2
          ? "Run"
          : speed > 0.35
            ? "Walk"
            : p.talking
              ? "Talk"
              : this.armed && !p.idle
                ? "Aim"
                : "Idle";
      const rate = clip === "Run" ? clamp(speed / 5.2, 0.78, 1.38) : clip === "Walk" ? clamp(speed / 2.2, 0.65, 1.45) : 1;
      const active = this.rig.skinnedLod1?.root.visible ? this.rig.skinnedLod1 : this.rig.skinned;
      active.play(clip, 0.22, rate);
      active.update(dt);
      const headBone = active.bones.get("Head");
      if (headBone) {
        const targetHeadYaw = clamp(this.headYaw + g.idleLookYaw, -0.75, 0.75) * 0.65;
        const targetHeadPitch = clamp(p.pitch * 0.32 + g.idleLookPitch, -0.35, 0.35);
        _headLookEuler.set(targetHeadPitch, targetHeadYaw, 0, "YXZ");
        _headLookQuat.setFromEuler(_headLookEuler);
        // Apply as a bounded delta on top of the freshly keyframed pose (never accumulates).
        headBone.quaternion.multiply(_headLookQuat);
      }
      const chestBone = active.bones.get("Chest");
      if (chestBone && this.flinch > 0.01) {
        _chestFlinchQuat.setFromAxisAngle(_xAxis, -this.flinch * 0.22);
        chestBone.quaternion.multiply(_chestFlinchQuat);
      }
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
      g.torsoPitch + (this.armed ? p.pitch * 0.45 : 0),
      g.torsoYaw,
      g.torsoRoll,
    );
    const targetHeadYaw = clamp(this.headYaw + g.idleLookYaw, -1.1, 1.1);
    j.head!.rotation.y = damp(j.head!.rotation.y, targetHeadYaw, 6, dt);
    j.head!.rotation.x = damp(j.head!.rotation.x, p.pitch * 0.45 + g.crouch * 0.28 + g.run * 0.12 + g.idleLookPitch, 6, dt);
    j.head!.rotation.z = damp(j.head!.rotation.z, -g.torsoRoll * 0.45, 7, dt);

    if (this.armed) {
      const bob = Math.sin(c * 2) * 0.036 * g.moving + g.breath * 0.014;
      j.armR!.rotation.set(0.72 + bob, 0, -0.16);
      j.elbowR!.rotation.set(0.95, 0.35, 0);
      j.armL!.rotation.set(1.18 + bob, 0, 0.36);
      j.elbowL!.rotation.set(0.42, -0.45, 0);
      j.gun!.rotation.x = p.pitch * 0.4 + g.breath * 0.015;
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
    this.rig.skinned?.dispose();
    this.rig.root.removeFromParent();
  }
}

/** Small name tag drawn on a canvas texture. Names are painted, never parsed as markup. */
export function nameTag(text: string, color: string): THREE.Sprite {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 48;
  const g = c.getContext("2d")!;
  g.font = "600 26px 'Barlow Condensed', sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.shadowColor = "rgba(0,0,0,0.9)";
  g.shadowBlur = 6;
  g.fillStyle = color;
  g.fillText(text, 128, 24);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false }));
  s.scale.set(1.5, 0.28, 1);
  s.position.y = 2.15;
  return s;
}

export function disposeTag(s: THREE.Sprite): void {
  s.material.map?.dispose();
  s.material.dispose();
  s.removeFromParent();
}
