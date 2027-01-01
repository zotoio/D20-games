import { clamp, clamp01, damp, lerp } from "@demos/core";
import * as THREE from "three";
import type { Game } from "../game.ts";
import { CAMERA_BOB_PITCH_MAX, CAMERA_BOB_ROLL_MAX, cameraBobTarget } from "../gait.ts";
import { motionGain } from "../settings.ts";
import { type Frame, System } from "../system.ts";
import type { Vehicle } from "../vehicles/vehicle.ts";

const PITCH_DOWN = -1.1;
const PITCH_UP = 0.45;

/** Turns the player or their vehicle into a view: eyes, chase camera, recoil and shake. */
export class Camera extends System {
  private trauma = 0;
  /** Distance behind the vehicle. Snaps in when blocked, eases back out. */
  private distance = 7;
  private recoilDebt = 0;
  /** Neck-filtered gait. The camera follows this, not the raw footfalls. */
  private bobY = 0;
  private bobLat = 0;
  private bobPitch = 0;
  private bobRoll = 0;

  constructor(game: Game) {
    super(game);
    game.bus.on("boarded", () => {
      this.distance = 3;
    });
    game.bus.on("explosion", ({ at, radius }) => {
      const c = game.stage.camera.position;
      this.shake(clamp01(1 - Math.hypot(at.x - c.x, at.y - c.y, at.z - c.z) / (radius * 6)) * 0.8);
    });
  }

  /** Adds shake from 0 to 1. */
  shake(k: number): void {
    if (this.game.settings.cameraShake > 0) this.trauma = Math.min(1, this.trauma + k);
  }

  /** A resumed run starts already pulled back. */
  override load(): void {
    this.distance = 7;
  }

  /** Recoil kicks the aim, then gives most of it back. */
  override animate(dt: number): void {
    const { weapons } = this.game.sys.arsenal;
    const p = this.game.player;
    p.pitch = clamp(p.pitch + weapons.recoilPitch, -1.5, 1.5);
    p.yaw += weapons.recoilYaw;
    this.recoilDebt += weapons.recoilPitch * 0.7;
    weapons.recoilPitch = weapons.recoilYaw = 0;
    const back = this.recoilDebt * (1 - Math.exp(-dt * 9.2));
    this.recoilDebt -= back;
    p.pitch -= back;
  }

  override frame(f: Frame): void {
    const { stage, player: p, settings, sys, time } = this.game;
    const { riding: v, cockpit } = sys.garage;
    const dt = f.paused ? 0 : f.dt;
    const cam = stage.camera;
    const pAngles = f.paused ? { yaw: p.yaw, pitch: p.pitch, roll: 0 } : sys.motion.easeAngles(p, f.alpha);
    const vAngles = v ? (f.paused ? { yaw: v.yaw, pitch: v.pitch, roll: v.roll } : sys.motion.easeAngles(v, f.alpha)) : null;
    const { fov, roll } = !v ? this.eyes(f.alpha, pAngles.yaw, dt) : cockpit ? this.seat(v, vAngles!) : this.chase(v, dt, pAngles);

    this.trauma = Math.max(0, this.trauma - dt * 1.7);
    const s = this.trauma * this.trauma * settings.cameraShake;
    const n = (k: number) => Math.sin(time * 31 * k) * 0.6 + Math.sin(time * 31 * k * 2.3 + 1) * 0.4;
    const pitch = v && !cockpit ? clamp(pAngles.pitch, PITCH_DOWN, PITCH_UP) : pAngles.pitch;
    const gaitPitch = !v ? clamp(this.bobPitch, -CAMERA_BOB_PITCH_MAX, CAMERA_BOB_PITCH_MAX) : 0;
    const gaitRoll = !v ? clamp(roll, -CAMERA_BOB_ROLL_MAX, CAMERA_BOB_ROLL_MAX) : roll;
    cam.rotation.set(pitch + gaitPitch + s * 0.035 * n(1.1) + (v && cockpit ? vAngles!.pitch * 0.55 : 0), pAngles.yaw + s * 0.03 * n(0.9), gaitRoll + s * 0.05 * n(1.4), "YXZ");
    cam.position.y += s * 0.05 * n(1.7);
    const next = damp(cam.fov, clamp(fov, 12, 128), 14, dt || 1);
    if (Math.abs(next - cam.fov) > 0.01) {
      cam.fov = next;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
  }

  private rush(v: Vehicle): number {
    return clamp01(v.speed / v.def.boostTop);
  }

  private rideFov(v: Vehicle): number {
    return this.game.settings.fov + (this.rush(v) * 13 + (v.boosting ? 9.5 : 0)) * this.game.settings.fovKick;
  }

  private seat(v: Vehicle, vAngles: { yaw: number; pitch: number; roll: number }): { fov: number; roll: number } {
    const eyes = new THREE.Vector3(...v.def.eyes).applyQuaternion(v.quat);
    this.game.stage.camera.position.copy(eyes.add(v.rig.root.position));
    return { fov: this.rideFov(v), roll: this.game.settings.cameraRoll ? vAngles.roll * 0.8 : 0 };
  }

  private chase(v: Vehicle, dt: number, pAngles: { yaw: number; pitch: number }): { fov: number; roll: number } {
    const { stage, settings } = this.game;
    const cam = stage.camera;
    const base = v.rig.root.position;
    const rush = this.rush(v);
    // Slight chase-cam dip on hard landings mirrors suspension squash.
    const pivot = new THREE.Vector3(base.x, base.y + v.def.chase.up - v.landDip * 0.95 - v.squat * 0.38, base.z);
    const pitch = clamp(pAngles.pitch, PITCH_DOWN, PITCH_UP);
    const back = new THREE.Vector3(Math.sin(pAngles.yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(pAngles.yaw) * Math.cos(pitch));
    const want = v.def.chase.back * settings.chaseDistance + rush * 1.6 + (v.boosting ? 0.85 : 0);
    const hit = stage.collision.raycast(pivot.x, pivot.y, pivot.z, back.x, back.y, back.z, want + 0.5);
    const room = hit ? Math.max(1.6, hit.t - 0.45) : want;
    this.distance = room < this.distance ? room : damp(this.distance, room, 4, dt);
    cam.position.copy(pivot).addScaledVector(back, this.distance);
    cam.position.y = Math.max(cam.position.y, stage.collision.groundAt(cam.position.x, cam.position.z, cam.position.y, 0.3) + 0.35);
    return { fov: this.rideFov(v), roll: settings.cameraRoll ? clamp(-v.yawRate * rush * 0.045, -0.06, 0.06) : 0 };
  }

  private eyes(alpha: number, yaw: number, dt: number): { fov: number; roll: number } {
    const { stage, player: p, settings, sys } = this.game;
    const { weapons } = sys.arsenal;
    const at = sys.motion.ease(p, stage.camera.position, alpha);
    if (!p.alive) {
      const k = clamp01((sys.life.respawnTotal - sys.life.respawnIn) * 1.6);
      at.y += lerp(p.eye, 0.3, k * k);
      this.bobY = this.bobLat = this.bobPitch = this.bobRoll = 0;
      return { fov: settings.fov, roll: 0.7 * k * k };
    }
    const gain = p.grounded ? (1 - weapons.aim * 0.8) * motionGain(settings.headBob) : 0;
    const raw = cameraBobTarget(p.stride, p.speed, p.sprinting);
    // Heavy neck filter: the horizon stays nearly level while the weapon carries the stride.
    const follow = dt > 0 ? dt : 1 / 60;
    this.bobY = damp(this.bobY, raw.y * gain, 16, follow);
    this.bobLat = damp(this.bobLat, raw.lateral * gain, 16, follow);
    this.bobPitch = damp(this.bobPitch, clamp(raw.pitch * gain, -CAMERA_BOB_PITCH_MAX, CAMERA_BOB_PITCH_MAX), 4.5, follow);
    this.bobRoll = damp(this.bobRoll, clamp(raw.roll * gain, -CAMERA_BOB_ROLL_MAX, CAMERA_BOB_ROLL_MAX), 4.5, follow);
    at.y += p.eye + p.stepOffset - p.land * 0.16 + this.bobY;
    at.x += Math.cos(yaw) * this.bobLat;
    at.z -= Math.sin(yaw) * this.bobLat;
    return { fov: (settings.fov + (p.sprinting ? 5 * settings.fovKick : 0)) / weapons.zoom + weapons.fovPunch, roll: this.bobRoll };
  }
}
