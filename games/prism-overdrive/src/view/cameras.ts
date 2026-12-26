import { clamp, damp, lerp } from "@demos/core";
import { Matrix4, type PerspectiveCamera, Quaternion, type Vector2, Vector3 } from "three";
import { COMFORT, type ComfortId, type EffectLevels } from "../content/effects.ts";
import type { Craft } from "../game/craft.ts";
import type { Surface } from "../world/track.ts";
import type { Standing } from "./stand.ts";

export const CAMERAS = ["chase", "hood", "orbit"] as const;
export type CameraId = (typeof CAMERAS)[number];
export const CAMERA_NAMES: Record<CameraId, string> = { chase: "Chase", hood: "Hood", orbit: "Cinematic" };

const [eye, look, up, m, q] = [new Vector3(), new Vector3(), new Vector3(), new Matrix4(), new Quaternion()];

/** Three ways to follow the player. All of them move along the chart, so none can end up inside a wall or under the road. */
export class Rig {
  id: CameraId = "chase";
  private x = 0;
  private y = 0;
  private wound = 0;
  private back = 9;
  private swing = 0;
  private fov = 72;
  private orbit = 0.6;
  private shake = 0;
  private clock = 0;
  private fresh = true;

  next(): CameraId {
    this.id = CAMERAS[(CAMERAS.indexOf(this.id) + 1) % CAMERAS.length]!;
    this.fresh = true;
    return this.id;
  }

  /** A knock, 0 to 1. */
  knock(hard: number): void {
    this.shake = Math.min(1, this.shake + hard);
  }

  /** Cuts to where the camera wants to be. */
  cut(): void {
    this.fresh = true;
  }

  update(camera: PerspectiveCamera, centre: Vector2, track: Surface, craft: Craft, at: Standing, levels: EffectLevels, comfort: ComfortId, dt: number): void {
    const { fresh } = this;
    this.fresh = false;
    if (craft.wound !== this.wound) {
      this.x += craft.wound - this.wound;
      this.wound = craft.wound;
    }
    const ease = (from: number, to: number, rate: number) => (fresh ? to : damp(from, to, rate, dt));
    const fast = clamp(craft.ahead / 120, 0, 1.2);
    const push = craft.boost.time > 0 || craft.overdrive > 0 ? 1 : 0;
    this.clock += dt;

    if (this.id === "chase") {
      this.x = ease(this.x, at.x, 7);
      this.y = ease(this.y, at.y, 5);
      this.back = ease(this.back, 7.4 + fast * 1.3 + push * 0.9 - (craft.drift.on ? 0.5 : 0), 3);
      this.swing = ease(this.swing, craft.drift.on ? craft.drift.dir * 1.9 : craft.controls.steer * 0.5, 3.2);
      const from = track.place(at.s - this.back, lerp(this.x, at.x, 0.25) - this.swing * 0.9, this.y + 2.35);
      const to = track.place(at.s + 15, this.x * 0.94 + this.swing * 1.4, this.y * 0.8 + 0.75);
      eye.set(...from.p);
      look.set(...to.p);
      up.set(...from.u).add(at.up).normalize();
    } else if (this.id === "hood") {
      eye.copy(at.pos).addScaledVector(at.up, 0.88).addScaledVector(at.ahead, 0.15);
      look.copy(at.pos).addScaledVector(at.ahead, 24).addScaledVector(at.up, 0.6);
      const to = track.place(at.s + 26, at.x, at.y + 0.6);
      look.lerp(eye.clone().add(new Vector3(...to.p).sub(eye).setLength(24)), 0.45);
      up.copy(at.up).addScaledVector(at.right, craft.airborne ? 0 : Math.sin(craft.pose.roll) * 0.35).normalize();
    } else {
      this.orbit += dt * 0.16;
      const a = this.orbit;
      const far = 7.5 + 2.5 * Math.sin(this.clock * 0.13);
      const x = clamp(at.x + Math.sin(a) * far, -track.half - 3, track.half + 3);
      const from = track.place(at.s - Math.cos(a) * far, track.parted(at.s) ? at.x + Math.sin(a) * 4 : x, at.y + 1.6 + 1.3 * Math.sin(this.clock * 0.21));
      eye.set(...from.p);
      look.copy(at.pos).addScaledVector(at.up, 0.35);
      up.set(...from.u);
    }

    const most = COMFORT[comfort].shake;
    this.shake = damp(this.shake, 0, 5, dt);
    const tremble = (this.shake * 0.35 + Math.max(0, fast - 0.75) * 0.05 + (craft.overdrive > 0 ? 0.03 : 0)) * most;
    const c = this.clock * 34;
    camera.position.copy(eye).addScaledVector(up, Math.sin(c * 1.13) * tremble * 0.5);
    q.setFromRotationMatrix(m.lookAt(camera.position, look, up));
    camera.quaternion.copy(q);
    camera.rotateZ(Math.sin(c) * tremble * 0.03 - (this.id === "chase" ? this.swing * 0.022 : 0));

    this.fov = ease(this.fov, levels.fov + levels.fovKick * (fast ** 2 * 11 + push * 7 + (craft.warp > 0 ? 6 : 0)) - (this.id === "orbit" ? 18 : 0), 4);
    camera.fov = clamp(this.fov, 35, 118);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    const far = track.place(at.s + 55, at.x * 0.6, at.y + 2);
    look.set(...far.p).project(camera);
    const seen = look.z < 1 && this.id !== "orbit";
    centre.set(ease(centre.x, seen ? clamp(look.x * 0.5 + 0.5, 0.36, 0.64) : 0.5, 6), ease(centre.y, seen ? clamp(look.y * 0.5 + 0.5, 0.4, 0.64) : 0.5, 6));
  }
}
