import { SeededRng } from "@demos/core";
import { Quaternion, Vector3 } from "three";
import type { FaunaDef } from "../../content/biomes/types.ts";
import { HUNT_RULES, HUNTING, type HuntDef } from "../../content/fauna.ts";
import { KEYS } from "../../content/keys.ts";
import { frame } from "../crew.ts";
import type { Game } from "../game.ts";
import type { System } from "./system.ts";

export type FaunaMood = "patrol" | "flee" | "attack" | "dead";

export interface Animal {
  readonly def: FaunaDef;
  readonly hunt: HuntDef;
  readonly pos: Vector3;
  readonly quat: Quaternion;
  readonly anchor: Vector3;
  readonly east: Vector3;
  readonly north: Vector3;
  readonly rx: number;
  readonly rz: number;
  readonly omega: number;
  readonly phase: number;
  readonly alt: number;
  readonly scale: number;
  hp: number;
  mood: FaunaMood;
  /** Seconds left of fleeing, fighting, or the current graze pause. */
  timer: number;
  cool: number;
  /** Counts down between graze pauses while wandering. */
  graze: number;
  deadFor: number;
  speed: number;
  seeded: boolean;
  visible: boolean;
}

const up = new Vector3();
const dir = new Vector3();
const fwd = new Vector3();
const move = new Vector3();
const centre = new Vector3();
const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);

/** First fraction along the segment from p to q that touches a sphere, or null. */
export function segmentHit(p: Vector3, q: Vector3, c: { x: number; y: number; z: number }, r: number): number | null {
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const dz = q.z - p.z;
  const x = p.x - c.x;
  const y = p.y - c.y;
  const z = p.z - c.z;
  const cc = x * x + y * y + z * z - r * r;
  if (cc <= 0) return 0;
  const aa = dx * dx + dy * dy + dz * dz;
  if (aa <= 0) return null;
  const bb = 2 * (x * dx + y * dy + z * dz);
  const disc = bb * bb - 4 * aa * cc;
  if (disc < 0) return null;
  const t = (-bb - Math.sqrt(disc)) / (2 * aa);
  return t >= 0 && t <= 1 ? t : null;
}

/** Planetary wildlife. The view draws these animals; every rule about them lives here. */
export class FaunaSystem implements System {
  private readonly game: Game;
  readonly list: Animal[] = [];
  private rng: SeededRng;
  private time = 0;
  private warned = 0;
  active = false;

  constructor(game: Game) {
    this.game = game;
    this.rng = new SeededRng(game.state.seed);
  }

  enter(): void {
    const { place, state } = this.game;
    this.list.length = 0;
    this.active = false;
    this.time = 0;
    this.warned = 0;
    if (!place.planet) return;
    this.rng = new SeededRng((place.planet.seed ^ Math.round(state.played * 60)) >>> 0);
    for (const def of place.biome?.fauna ?? []) {
      const hunt = HUNTING[def.kind];
      for (let i = 0; i < def.count; i++) {
        const flyer = def.altitude !== undefined;
        const scale = this.rng.range(def.scale[0], def.scale[1]);
        const rx = flyer ? this.rng.range(10, 26) : this.rng.range(4.5, 13.5);
        const rz = flyer ? this.rng.range(8, 22) : this.rng.range(3.5, 11.5);
        this.list.push({
          def,
          hunt,
          pos: new Vector3(),
          quat: new Quaternion(),
          anchor: new Vector3(0, 1, 0),
          east: new Vector3(1, 0, 0),
          north: new Vector3(0, 0, 1),
          rx,
          rz,
          omega: (def.speed / Math.max(3, (rx + rz) / 2)) * (i % 2 === 0 ? 1 : -1),
          phase: this.rng.range(0, Math.PI * 2),
          alt: flyer ? this.rng.range(def.altitude![0], def.altitude![1]) : 0,
          scale,
          hp: hunt.hp,
          mood: "patrol",
          timer: 0,
          cool: 0,
          graze: this.rng.range(2, HUNT_RULES.grazeEvery),
          deadFor: 0,
          speed: 0,
          seeded: false,
          visible: false,
        });
      }
    }
  }

  private get focus(): Vector3 {
    return this.game.crew.outside ? this.game.crew.pos : this.game.ship.pos;
  }

  private basis(c: Animal, at: Vector3): void {
    up.copy(at).normalize();
    const ref = Math.abs(up.y) > 0.9 ? X : Y;
    c.east.crossVectors(ref, up).normalize();
    c.north.crossVectors(up, c.east).normalize();
  }

  private placeNear(c: Animal, focus: Vector3, index: number, far = false): void {
    const planet = this.game.place.planet!;
    this.basis(c, focus);
    const a = (index * 2.39996 + this.rng.range(-0.22, 0.22)) % (Math.PI * 2);
    const flyer = c.def.altitude !== undefined;
    const dist = far ? this.rng.range(35, 45) : index < 4 ? this.rng.range(9.5, 17.5) : this.rng.range(14, flyer ? 34 : 28);
    c.anchor
      .copy(up)
      .multiplyScalar(planet.radius)
      .addScaledVector(c.east, Math.cos(a) * dist)
      .addScaledVector(c.north, Math.sin(a) * dist)
      .normalize();
    this.basis(c, c.anchor);
    c.seeded = true;
  }

  /** Resume the patrol ellipse from where the animal is now. */
  private resume(c: Animal): void {
    const planet = this.game.place.planet!;
    const ang = c.phase + this.time * c.omega;
    this.basis(c, c.pos);
    c.anchor
      .copy(c.pos)
      .normalize()
      .multiplyScalar(planet.radius)
      .addScaledVector(c.east, -Math.cos(ang) * c.rx)
      .addScaledVector(c.north, -Math.sin(ang) * c.rz)
      .normalize();
    c.mood = "patrol";
    c.timer = 0;
  }

  private ground(d: Vector3): number {
    const { place } = this.game;
    return Math.max(place.planet!.height(d), (place.biome?.sea?.level ?? -1e6) + 0.5);
  }

  /** Aboard the ship, at a station, or docked: wildlife does not attack here. */
  private safe(): boolean {
    const { crew, place, state } = this.game;
    if (!crew.outside || state.docked || this.game.sys.damage.lost) return true;
    return place.ports.some((p) => p.surface && (crew.pos.distanceTo(p.pos) < p.r || crew.pos.distanceTo(p.core) < p.r));
  }

  update(dt: number): void {
    const { place, sys } = this.game;
    const planet = place.planet;
    this.active = false;
    if (!planet || this.list.length === 0 || sys.transit.moving) return;
    const focus = this.focus;
    if (focus.lengthSq() < 1 || place.altitude(focus) >= HUNT_RULES.altitude) return;
    this.active = true;
    this.time += dt;
    const sea = place.biome?.sea?.level ?? -1e6;

    for (let i = 0; i < this.list.length; i++) {
      const c = this.list[i]!;
      const flyer = c.def.altitude !== undefined;
      if (c.mood === "dead") {
        c.deadFor += dt;
        c.speed = 0;
        if (c.deadFor >= HUNT_RULES.respawn) {
          c.hp = c.hunt.hp;
          c.mood = "patrol";
          c.deadFor = 0;
          c.timer = 0;
          c.cool = 0;
          c.graze = this.rng.range(2, HUNT_RULES.grazeEvery);
          this.placeNear(c, focus, i, true);
        } else {
          dir.copy(c.pos).normalize();
          const bottom = planet.radius + this.ground(dir);
          const length = c.pos.length();
          if (length > bottom) c.pos.setLength(Math.max(bottom, length - 12 * dt));
          c.visible = c.deadFor < HUNT_RULES.corpse;
          continue;
        }
      }

      if (!c.seeded) this.placeNear(c, focus, i);
      else {
        up.copy(focus).normalize().multiplyScalar(planet.radius);
        dir.copy(c.pos).normalize().multiplyScalar(planet.radius);
        if (up.distanceToSquared(dir) > 64 * 64) {
          this.placeNear(c, focus, i);
          c.mood = "patrol";
          c.timer = 0;
        }
      }

      this.think(c, dt);
      move.copy(c.pos);

      if (c.mood === "patrol") {
        const grazing = !flyer && c.hunt.graze > 0 && c.timer > 0;
        if (grazing) {
          // Hold still while feeding so the idle pace reads as grazing, not a continuous march.
          dir.copy(c.pos).normalize();
          fwd.copy(c.east);
          frame(fwd, dir, c.quat);
          c.speed = 0;
        } else {
          const ang = c.phase + this.time * c.omega;
          dir
            .copy(c.anchor)
            .multiplyScalar(planet.radius)
            .addScaledVector(c.east, Math.cos(ang) * c.rx)
            .addScaledVector(c.north, Math.sin(ang) * c.rz)
            .normalize();
          const bob = flyer ? Math.sin(this.time * 1.4 + c.phase) * 0.85 : 0;
          c.pos.copy(dir).multiplyScalar(planet.radius + this.ground(dir) + c.alt + bob);
          fwd.copy(c.east).multiplyScalar(-Math.sin(ang) * c.rx * c.omega).addScaledVector(c.north, Math.cos(ang) * c.rz * c.omega);
          fwd.addScaledVector(dir, -fwd.dot(dir)).normalize();
          frame(fwd, dir, c.quat);
          c.speed = Math.hypot(Math.sin(ang) * c.rx * c.omega, Math.cos(ang) * c.rz * c.omega);
        }
      } else {
        const target = this.focus;
        dir.copy(c.pos).normalize();
        fwd.copy(target).sub(c.pos);
        fwd.addScaledVector(dir, -fwd.dot(dir));
        if (fwd.lengthSq() < 1e-8) fwd.copy(c.east);
        fwd.normalize();
        if (c.mood === "flee") fwd.negate();
        const gap = target.distanceTo(c.pos);
        const attack = c.hunt.attack;
        const stop = c.mood === "attack" && attack !== null && gap <= attack.reach * 0.8;
        const speed = stop ? 0 : c.def.speed * c.hunt.rush;
        centre.copy(c.pos).addScaledVector(fwd, speed * dt).normalize();
        const onPad = place.ports.some((p) => p.surface && centre.distanceToSquared(up.copy(p.pos).normalize()) * planet.radius ** 2 < 30 * 30);
        if (flyer || (!onPad && planet.height(centre) >= sea + 0.8)) {
          const bob = flyer ? Math.sin(this.time * 1.4 + c.phase) * 0.85 : 0;
          c.pos.copy(centre).multiplyScalar(planet.radius + this.ground(centre) + c.alt + bob);
        }
        dir.copy(c.pos).normalize();
        frame(fwd, dir, c.quat);
        c.speed = Math.min(speed, move.distanceTo(c.pos) / Math.max(dt, 1e-6));
      }

      dir.copy(c.pos).normalize();
      let onPad = false;
      for (const port of place.ports) {
        if (port.surface && c.pos.distanceToSquared(port.pos) < 30 * 30) {
          onPad = true;
          break;
        }
      }
      c.visible = flyer || (!onPad && planet.height(dir) >= sea + 0.8);
    }
  }

  private think(c: Animal, dt: number): void {
    const { crew, sys } = this.game;
    c.cool = Math.max(0, c.cool - dt);
    c.timer = Math.max(0, c.timer - dt);
    const safe = this.safe();
    const gap = safe ? Infinity : c.pos.distanceTo(crew.pos);
    const attack = c.hunt.attack;

    if (attack && !safe && c.visible) {
      const notice = attack.notice * (crew.crouch > 0.5 ? 0.6 : 1);
      if (c.mood !== "attack" && gap < notice) {
        c.mood = "attack";
        c.timer = 8;
        c.cool = Math.max(c.cool, 0.7);
        if (this.time >= this.warned) {
          this.warned = this.time + 5;
          this.game.say(`${c.hunt.name} attacking! Press ${KEYS.mode.show} for pulse, or get back to your ship.`, "warn");
        }
      }
      if (c.mood === "attack") {
        if (gap > 30 || c.timer <= 0) {
          this.resume(c);
          return;
        }
        if (gap <= attack.reach + 0.3 * c.scale && c.cool <= 0) {
          c.cool = attack.every;
          sys.damage.pilot(attack.damage, `a ${c.hunt.name.toLowerCase()}`);
        }
        return;
      }
    } else if (c.mood === "attack") {
      this.resume(c);
      return;
    }

    if (!safe && c.visible && c.hunt.shy > 0 && gap < c.hunt.shy * (crew.crouch > 0.5 ? 0.5 : 1)) {
      c.mood = "flee";
      c.timer = Math.max(c.timer, 2);
    }
    if (c.mood === "flee" && c.timer <= 0) this.resume(c);
    if (c.mood === "patrol" && c.hunt.graze > 0) {
      if (c.timer <= 0) {
        c.graze = Math.max(0, c.graze - dt);
        if (c.graze <= 0) {
          c.timer = c.hunt.graze;
          c.graze = HUNT_RULES.grazeEvery * (0.7 + this.rng.range(0, 0.6));
        }
      }
    }
  }

  /** Short label for the glass HUD. */
  status(c: Animal): string {
    if (c.mood === "attack") return "attacking";
    if (c.mood === "flee") return "fleeing";
    if (c.mood === "dead") return "down";
    if (c.mood === "patrol" && c.hunt.graze > 0 && c.timer > 0) return "grazing";
    return c.hunt.behavior;
  }

  /** The first living animal along a segment. */
  trace(from: Vector3, to: Vector3): { animal: Animal; t: number } | null {
    if (!this.active) return null;
    let best: { animal: Animal; t: number } | null = null;
    for (const c of this.list) {
      if (!c.visible || c.mood === "dead") continue;
      for (const [x, y, z, r] of c.hunt.hits) {
        centre.set(x, y, z).multiplyScalar(c.scale).applyQuaternion(c.quat).add(c.pos);
        const t = segmentHit(from, to, centre, r * c.scale);
        if (t !== null && (!best || t < best.t)) best = { animal: c, t };
      }
    }
    return best;
  }

  /** Middle of the body, for the HUD. */
  heart(c: Animal, out = new Vector3()): Vector3 {
    const [x, y, z] = c.hunt.hits[0]!;
    return out.set(x, y, z).multiplyScalar(c.scale).applyQuaternion(c.quat).add(c.pos);
  }

  hurt(c: Animal, amount: number, at: Vector3): void {
    if (c.mood === "dead" || amount <= 0) return;
    const { bus, sys, place } = this.game;
    c.hp -= amount;
    bus.emit("burst", { kind: "dust", pos: at.clone(), size: 0.5, color: c.def.accent });
    bus.emit("sound", { name: "hit", pos: at.clone(), gain: 0.5 });
    if (c.hp > 0) {
      if (c.hunt.attack) {
        c.mood = "attack";
        c.timer = 8;
        c.cool = Math.max(c.cool, 0.5);
      } else {
        c.mood = "flee";
        c.timer = c.hunt.flee;
      }
      return;
    }
    c.hp = 0;
    c.mood = "dead";
    c.deadFor = 0;
    c.speed = 0;
    const drop = c.pos.clone();
    if (place.planet) {
      dir.copy(drop).normalize();
      drop.copy(dir).multiplyScalar(place.planet.radius + this.ground(dir) + 0.5);
    }
    for (const d of c.hunt.drops) sys.mining.drop(drop, d.item, d.units, 0.6);
    bus.emit("fact", "hunted");
    this.game.say(`${c.hunt.name} killed. Collect the resources and provisions it dropped.`, "good");
  }
}
