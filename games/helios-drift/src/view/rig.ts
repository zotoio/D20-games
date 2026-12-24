import { clamp01, damp } from "@demos/core";
import * as THREE from "three";
import type { Game } from "../game/game.ts";
import type { Stage } from "./stage.ts";

const q = new THREE.Quaternion();
const e = new THREE.Euler();
const v = new THREE.Vector3();
const back = new THREE.Vector3();
const m = new THREE.Matrix4();

/** Poses remembered from the last step, so pictures between steps are smooth. */
interface Pose {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
}
const pose = (): Pose => ({ pos: new THREE.Vector3(), quat: new THREE.Quaternion() });

/** Where the picture is taken from: the pilot's eyes, or behind the ship. */
export class Rig {
  private readonly game: Game;
  private readonly stage: Stage;
  chase = false;
  /** A camera placed by a script, and whether it stands inside the ship. While it is set nothing else moves the picture, and the pilot can be seen. */
  free: { pos: THREE.Vector3; quat: THREE.Quaternion; fov: number; inside: boolean } | null = null;
  /** Circles the ship slowly, for the title page. */
  orbit = false;
  /** Trauma, 0 to 1. It fades by itself. */
  shake = 0;
  private readonly was = { ship: pose(), eye: pose() };
  readonly ship = pose();
  readonly eye = pose();
  private fov = 72;
  private readonly trail = new THREE.Vector3();
  private far = 0;
  private angle = -0.55;
  private readonly now = { ship: pose(), eye: pose() };

  constructor(game: Game, stage: Stage) {
    this.game = game;
    this.stage = stage;
    this.keep();
  }

  /** Call before each step. */
  keep(): void {
    this.was.ship.pos.copy(this.game.ship.pos);
    this.was.ship.quat.copy(this.game.ship.quat);
    this.game.eye(this.was.eye.pos, this.was.eye.quat);
  }

  get outsideView(): boolean {
    return this.orbit || this.free !== null || (this.chase && this.game.crew.mode !== "walk");
  }

  /** Whether the picture is taken from inside the ship. */
  get within(): boolean {
    return this.free ? this.free.inside : this.game.crew.aboard && !this.outsideView;
  }

  update(dt: number, alpha: number): void {
    const { game, stage } = this;
    const { crew, settings, sys } = game;
    const { camera } = stage;
    this.now.ship.pos.copy(game.ship.pos);
    this.now.ship.quat.copy(game.ship.quat);
    game.eye(this.now.eye.pos, this.now.eye.quat);
    const jumped = this.was.eye.pos.distanceToSquared(this.now.eye.pos) > 6400;
    const k = jumped ? 1 : alpha;
    this.ship.pos.lerpVectors(this.was.ship.pos, this.now.ship.pos, k);
    this.ship.quat.slerpQuaternions(this.was.ship.quat, this.now.ship.quat, k);
    this.eye.pos.lerpVectors(this.was.eye.pos, this.now.eye.pos, k);
    this.eye.quat.slerpQuaternions(this.was.eye.quat, this.now.eye.quat, k);
    if (this.free) {
      this.place(this.free);
      return;
    }
    camera.position.copy(this.eye.pos);
    camera.quaternion.copy(this.eye.quat);

    if (this.orbit) this.circle(dt);
    else if (this.outsideView) this.follow(dt);
    else {
      this.far = 0;
      const walk = crew.mode === "walk" || crew.mode === "foot";
      if (walk) {
        // A step sways the head.
        const s = crew.stride * 2.1;
        v.set(Math.cos(s * 0.5) * 0.012, -Math.abs(Math.sin(s * 0.5)) * 0.032, 0).applyQuaternion(camera.quaternion);
        camera.position.add(v);
      }
      if (crew.mode === "seat") {
        // The head lags the ship a little.
        const r = game.ship.rate;
        camera.quaternion.multiply(q.setFromEuler(e.set(-r.x * 0.025, -r.y * 0.03, r.z * 0.02 + r.y * 0.02)));
        if (sys.flight.boosting) this.shake = Math.max(this.shake, 0.12);
      }
    }
    this.shake = Math.max(0, this.shake - dt * 1.3);
    const s = this.shake * this.shake * settings.shake;
    if (s > 0.0005) {
      const t = performance.now() * 0.001;
      const n = (o: number) => Math.sin(t * 37 + o) * 0.6 + Math.sin(t * 61 + o * 2.3) * 0.4;
      camera.quaternion.multiply(q.setFromEuler(e.set(n(1) * 0.05 * s, n(5) * 0.05 * s, n(9) * 0.07 * s)));
    }
    const wide = settings.fov + (crew.mode === "seat" ? (sys.flight.boosting ? 9 : 0) + clamp01(game.ship.vel.length() / 900) * 5 : 0);
    this.fov = damp(this.fov, wide, 4, dt);
    if (Math.abs(camera.fov - this.fov) > 0.01) {
      camera.fov = this.fov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
  }

  private place({ pos, quat, fov }: NonNullable<Rig["free"]>): void {
    const { camera } = this.stage;
    camera.position.copy(pos);
    camera.quaternion.copy(quat);
    this.fov = camera.fov = fov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  private circle(dt: number): void {
    const { camera } = this.stage;
    const r = this.game.ship.def.radius;
    this.angle += dt * 0.045;
    v.set(Math.sin(this.angle) * 3.1, 0.75, Math.cos(this.angle) * 3.1).multiplyScalar(r).applyQuaternion(this.ship.quat);
    camera.position.copy(this.ship.pos).add(v);
    // Looks past the ship, so it sits to one side of the menu.
    back.crossVectors(v, this.game.up).normalize().multiplyScalar(r * 0.95).add(this.ship.pos);
    camera.quaternion.setFromRotationMatrix(m.lookAt(camera.position, back, this.game.up));
  }

  private follow(dt: number): void {
    const { game } = this;
    const { camera } = this.stage;
    const rover = game.crew.mode === "rover";
    const { up } = game;
    const { mode } = game.crew;
    if (mode === "foot" || mode === "eva") {
      // Over the right shoulder, looking where the pilot looks.
      const { pos, quat } = this.eye;
      camera.position.copy(pos).add(v.set(0.62, 0.22, 2.9).applyQuaternion(quat));
      camera.quaternion.setFromRotationMatrix(m.lookAt(camera.position, back.set(0, 0, -40).applyQuaternion(quat).add(pos), v.set(0, 1, 0).applyQuaternion(quat)));
    } else if (rover) {
      const { pos, facing } = game.sys.rover;
      back.copy(facing).applyAxisAngle(up, game.crew.yaw);
      v.copy(pos).addScaledVector(back, -8.5).addScaledVector(up, 3.6);
      camera.position.copy(v);
      camera.quaternion.setFromRotationMatrix(m.lookAt(v, back.copy(pos).addScaledVector(up, 1.8), up));
    } else {
      const r = game.ship.def.radius;
      back.set(0, 0.32, 1).applyQuaternion(this.ship.quat);
      if (this.far === 0) this.trail.copy(back);
      this.trail.lerp(back, 1 - Math.exp(-dt * 5)).normalize();
      this.far = damp(this.far || r * 2.6, r * 2.6, 4, dt);
      camera.position.copy(this.ship.pos).addScaledVector(this.trail, this.far);
      back.set(0, r * 0.25, -r * 3).applyQuaternion(this.ship.quat).add(this.ship.pos);
      camera.quaternion.setFromRotationMatrix(m.lookAt(camera.position, back, v.set(0, 1, 0).applyQuaternion(this.ship.quat)));
    }
    const { planet } = game.place;
    if (!planet) return;
    // Not through the ground.
    const low = (mode === "foot" ? 0.4 : 1.2) - game.place.altitude(camera.position);
    if (low > 0) camera.position.addScaledVector(v.copy(camera.position).normalize(), low);
  }
}
