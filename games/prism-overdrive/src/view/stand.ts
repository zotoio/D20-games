import { lerp } from "@demos/core";
import { Matrix4, Quaternion, Vector3 } from "three";
import type { Craft } from "../game/craft.ts";
import type { Place, Surface } from "../world/track.ts";

const [yaw, rest, basis] = [new Quaternion(), new Quaternion(), new Matrix4()];
const [X, Y, Z] = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
const [r, u, t] = [new Vector3(), new Vector3(), new Vector3()];

/** Where a craft is in the world, taken from the chart and smoothed between two steps of the rules. */
export class Standing {
  readonly pos = new Vector3();
  readonly quat = new Quaternion();
  readonly right = new Vector3();
  readonly up = new Vector3();
  readonly ahead = new Vector3();
  /** The place on the road, before the craft turned and rolled. */
  s = 0;
  x = 0;
  y = 0;

  update(track: Surface, craft: Craft, k: number): void {
    const { pose: b, last: a } = craft;
    this.set(track, lerp(a.run, b.run, k), lerp(a.x, b.x, k), lerp(a.y, b.y, k), lerp(a.yaw + a.slew, b.yaw + b.slew, k), lerp(a.pitch, b.pitch, k), lerp(a.roll, b.roll, k));
  }

  set(track: Surface, run: number, x: number, y: number, turn: number, pitch: number, roll: number): void {
    this.s = track.wrap(run);
    this.x = x;
    this.y = y;
    const at = track.place(this.s, x, y);
    this.pos.set(...at.p);
    face(at, this.quat);
    this.quat.multiply(yaw.setFromAxisAngle(Y, -turn)).multiply(rest.setFromAxisAngle(X, pitch)).multiply(rest.setFromAxisAngle(Z, -roll));
    this.right.copy(X).applyQuaternion(this.quat);
    this.up.set(...at.u);
    this.ahead.copy(Z).negate().applyQuaternion(this.quat);
  }
}

/** The way something faces when it stands on the road and looks along it. */
export function face(at: Place, out: Quaternion): Quaternion {
  return out.setFromRotationMatrix(basis.makeBasis(r.set(...at.r), u.set(...at.u), t.set(...at.t).negate()));
}
