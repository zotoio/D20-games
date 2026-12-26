import RAPIER from "@dimforge/rapier3d-compat";
import { BODY, HOVER } from "../content/tuning.ts";
import type { Track } from "../world/track.ts";
import type { Craft } from "./craft.ts";

const WALL = 1;
const CRAFT = 2;
const SHARD = 4;
const FLOOR = 8;
const GLASS = 16;
const group = (is: number, meets: number): number => (is << 16) | meets;

let ready: Promise<void> | null = null;
/** Loads the physics engine once. */
export const loadPhysics = (): Promise<void> => (ready ??= RAPIER.init());

export type Touch = { kind: "wall" } | { kind: "craft"; other: Craft } | { kind: "crystal"; index: number };

/**
 * The Rapier world. It is laid out in the chart, not in the world: x is metres right of the middle,
 * y is height over the deck, and -z is metres along the lap. The deck is flat there, so a corkscrew
 * is as steady as a straight, and gravity always pulls towards the road.
 */
export class Chart {
  readonly world: RAPIER.World;
  private readonly queue = new RAPIER.EventQueue(true);
  private readonly crafts = new Map<number, Craft>();
  private readonly crystals = new Map<number, number>();

  constructor(track: Track) {
    this.world = new RAPIER.World({ x: 0, y: -HOVER.gravity, z: 0 });
    const slab = RAPIER.ColliderDesc.cuboid(90, 1, track.length / 2 + 200).setTranslation(0, -1, -track.length / 2);
    this.world.createCollider(slab.setCollisionGroups(group(FLOOR, SHARD)).setFriction(0.7).setRestitution(0.35));
    for (const { s0, x0, s1, x1 } of track.walls()) {
      const [dx, dz] = [x1 - x0, s0 - s1];
      const turn = Math.atan2(dx, dz) / 2;
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.25, 14, Math.hypot(dx, dz) / 2 + 0.1)
          .setTranslation((x0 + x1) / 2, 11, -(s0 + s1) / 2)
          .setRotation({ x: 0, y: Math.sin(turn), z: 0, w: Math.cos(turn) })
          .setCollisionGroups(group(WALL, CRAFT | SHARD))
          .setFriction(0)
          .setRestitution(0.25),
      );
    }
  }

  addCraft(c: Craft, s: number, x: number): void {
    c.body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, HOVER.height, -s).lockRotations().setCcdEnabled(true).setCanSleep(false));
    const desc = RAPIER.ColliderDesc.capsule(BODY.z - BODY.x * 0.8, BODY.x * 0.8)
      .setRotation({ x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 })
      .setMass(c.def.mass / 900)
      .setFriction(0)
      .setRestitution(0.3)
      .setCollisionGroups(group(CRAFT, WALL | CRAFT | GLASS))
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
    c.collider = this.world.createCollider(desc, c.body);
    this.crafts.set(c.collider.handle, c);
  }

  /** Says what a craft may run into. */
  meet(c: Craft, what: Craft["meets"]): void {
    if (c.meets === what) return;
    c.meets = what;
    c.collider.setCollisionGroups(group(CRAFT, what === "all" ? WALL | CRAFT | GLASS : what === "craft" ? CRAFT : 0));
  }

  /** An intact crystal only notices what goes through it. */
  addCrystal(index: number, s: number, x: number, size: number): RAPIER.Collider {
    const c = this.world.createCollider(RAPIER.ColliderDesc.ball(size * 0.95).setTranslation(x, 1.2, -s).setSensor(true).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS).setCollisionGroups(group(GLASS, CRAFT)));
    this.crystals.set(c.handle, index);
    return c;
  }

  /** An intact barrier is solid. */
  addBarrier(s: number, x: number, half: number): RAPIER.Collider {
    return this.world.createCollider(RAPIER.ColliderDesc.cuboid(half, 3, 0.3).setTranslation(x, 3, -s).setRestitution(0.5).setFriction(0).setCollisionGroups(group(GLASS, CRAFT)));
  }

  addShard(size: { x: number; y: number; z: number }, at: { x: number; y: number; z: number }): RAPIER.RigidBody {
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(at.x, at.y, at.z).setAngularDamping(0.4));
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(size.x, size.y, size.z).setDensity(0.4).setFriction(0.5).setRestitution(0.5).setCollisionGroups(group(SHARD, FLOOR | WALL)), body);
    return body;
  }

  remove(collider: RAPIER.Collider): void {
    this.crystals.delete(collider.handle);
    this.world.removeCollider(collider, false);
  }

  /** One fixed step. Reports what each craft ran into. */
  step(dt: number, touch: (craft: Craft, what: Touch) => void): void {
    this.world.timestep = dt;
    this.world.step(this.queue);
    this.queue.drainCollisionEvents((h1, h2, started) => {
      if (!started) return;
      const [a, b] = [this.crafts.get(h1), this.crafts.get(h2)];
      if (a && b) return touch(a, { kind: "craft", other: b });
      const craft = a ?? b;
      if (!craft) return;
      const index = this.crystals.get(a ? h2 : h1);
      touch(craft, index === undefined ? { kind: "wall" } : { kind: "crystal", index });
    });
  }

  dispose(): void {
    this.queue.free();
    this.world.free();
  }
}
