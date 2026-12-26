import * as THREE from "three";
import { clamp, clamp01, damp, lerp } from "@demos/core";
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
}

/** Procedural animation for any person: conversation partners, bots and other players. */
export class HumanView {
  readonly rig: Rig;
  private stride = 0;
  private crouch = 0;
  private time = Math.random() * 10;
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
    this.time += dt;
    this.flash -= dt;
    this.flinch = damp(this.flinch, 0, 11, dt);
    const m = this.stage.models;
    const flashing = this.flash > 0;
    for (const s of skin) s.material = flashing ? m.flash : ((s.userData.baseMat as THREE.Material | undefined) ?? m.cloth);
    root.position.set(p.x, p.y, p.z);
    root.rotation.y = p.yaw;
    const sin = Math.sin(p.yaw);
    const cos = Math.cos(p.yaw);
    const fwd = -(p.vx * sin + p.vz * cos);
    const side = p.vx * cos - p.vz * sin;
    const speed = Math.hypot(fwd, side);
    const moving = clamp01(speed / 2.4);
    this.crouch = damp(this.crouch, p.crouch ? 1 : 0, 10, dt);
    this.stride += (speed * dt) / lerp(1.5, 2.5, clamp01((speed - 4) / 4));
    const run = clamp01((speed - 4.5) / 3.5);
    const amp = lerp(0.3, 0.52, run) * moving;
    const c = this.stride * Math.PI;
    const breathe = Math.sin(this.time * 1.7) * 0.006;
    const hipY = p.seated ? 0.62 : 0.93 - this.crouch * 0.3 - Math.abs(Math.sin(c)) * 0.035 * moving + breathe * 0.4;
    j.hips!.position.y = hipY;
    j.hips!.rotation.x = p.seated ? 0 : -run * 0.12 - this.crouch * 0.25;
    j.hips!.rotation.z = p.idle ? Math.sin(this.time * 0.42) * 0.025 : 0;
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
      const z = p.air ? (ph ? 0.12 : -0.28) : -Math.sin(a) * amp * dir + (this.crouch > 0.5 ? (ph ? 0.18 : -0.18) : 0);
      const lift = p.air ? 0.28 : Math.max(0, Math.cos(a)) * lerp(0.14, 0.3, run) * moving;
      poseLeg(hip, knee, 0.43, 0.46, -(hipY - 0.1) + lift, z, 1);
      hip.rotation.z = clamp(-side * 0.02, -0.12, 0.12);
    }
    const t = j.torso!;
    t.rotation.y = Math.sin(c) * 0.095 * moving + this.flinch * 0.16;
    t.rotation.x = -this.crouch * 0.18 + (this.armed ? p.pitch * 0.45 : 0) + breathe - this.flinch * 0.24;
    t.rotation.z = clamp(-side * 0.022, -0.1, 0.1);
    j.head!.rotation.y = damp(j.head!.rotation.y, clamp(this.headYaw, -1.1, 1.1), 5, dt);
    j.head!.rotation.x = p.pitch * 0.45 + this.crouch * 0.3 + run * 0.1;
    if (this.armed) {
      const bob = Math.sin(c * 2) * 0.03 * moving;
      j.armR!.rotation.set(0.72 + bob, 0, -0.16);
      j.elbowR!.rotation.set(0.95, 0.35, 0);
      j.armL!.rotation.set(1.18 + bob, 0, 0.36);
      j.elbowL!.rotation.set(0.42, -0.45, 0);
      j.gun!.rotation.x = p.pitch * 0.4;
    } else {
      for (const [n, s] of [["L", 1], ["R", -1]] as const) {
        j[`arm${n}`]!.rotation.set(Math.sin(c) * -s * 0.55 * moving + breathe * 2, 0, s * -0.09);
        j[`elbow${n}`]!.rotation.x = 0.22 + run * 0.9;
      }
      if (p.idle) {
        // A slow conversational gesture with one hand.
        const g = clamp01(Math.sin(this.time * 0.6) * 2 - 0.9);
        j.armR!.rotation.x += g * 0.55;
        j.elbowR!.rotation.x += g * (1.1 + Math.sin(this.time * 4) * 0.12);
      }
    }
  }

  dispose(): void {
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
