import { Quaternion, Vector3 } from "three";
import type { EnemyId } from "../../content/enemies.ts";
import { WEAPONS } from "../../content/weapons.ts";
import { guardSpot } from "../../world/sites.ts";
import { frame } from "../crew.ts";
import { BRAINS } from "../enemies/brains/index.ts";
import { Foe, type Senses } from "../enemies/foe.ts";
import type { Game } from "../game.ts";
import type { System } from "./system.ts";

const tmp = new Vector3();
const goal = new Quaternion();
const aim = new Vector3();

/** Everyone who shoots back: who is here, what they are thinking, and what they leave behind. */
export class Enemies implements System {
  private readonly game: Game;
  readonly list: Foe[] = [];
  private readonly posted = new Set<string>();
  private wait = 0;

  constructor(game: Game) {
    this.game = game;
  }

  enter(): void {
    this.list.length = 0;
    this.posted.clear();
  }

  spawn(kind: EnemyId, pos: Vector3, grave: string | null = null, awake = false): Foe {
    const f = new Foe(kind, pos, this.game.rng, grave);
    f.awake = awake;
    this.game.place.up(pos, f.up);
    tmp.copy(this.game.ship.pos).sub(pos);
    if (tmp.lengthSq() > 1) frame(tmp.normalize(), f.up, f.quat);
    this.list.push(f);
    return f;
  }

  /** Foes that have noticed the player. */
  get hunting(): number {
    return this.list.reduce((n, f) => n + (f.awake && f.pos.distanceTo(this.target) < f.def.sight * 1.5 ? 1 : 0), 0);
  }

  get target(): Vector3 {
    return this.game.crew.outside ? this.game.crew.pos : this.game.ship.pos;
  }

  update(dt: number): void {
    const { state, sys } = this.game;
    if (state.docked || sys.transit.moving) return;
    if ((this.wait -= dt) <= 0) {
      this.wait = 0.7;
      this.post();
    }
    for (const f of this.list) this.think(f, dt);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const f = this.list[i]!;
      const far = f.pos.distanceTo(this.target);
      if (f.dead || (f.def.realm === "ground" ? far > 2600 : far > 16_000)) {
        if (!f.dead && f.grave) this.posted.delete(f.grave);
        this.list.splice(i, 1);
      }
    }
  }

  /** Sets out the guards of any site the player comes near. */
  private post(): void {
    const { place, state, sys } = this.game;
    const p = place.planet;
    if (!p || (this.game.crew.aboard && sys.flight.altitude > 1600)) return;
    const at = this.target;
    for (const s of p.sites) {
      if (!s.guards.length || Math.hypot(s.dir.x * p.radius - at.x, s.dir.y * p.radius - at.y, s.dir.z * p.radius - at.z) > 1900) continue;
      s.guards.forEach((kind, i) => {
        const grave = `${p.id}/${s.id}/${i}`;
        if (this.posted.has(grave) || state.dead.includes(grave)) return;
        this.posted.add(grave);
        const d = guardSpot(s, i, p.radius);
        this.spawn(kind, tmp.set(d.x, d.y, d.z).multiplyScalar(p.radius + p.height(d)).clone(), grave);
      });
    }
  }

  private think(f: Foe, dt: number): void {
    const { ship, crew, place, sys, bus } = this.game;
    f.age += dt;
    f.calm += dt;
    f.cool -= dt;
    if (f.calm > 4) f.shield = Math.min(f.def.shield, f.shield + f.def.regen * dt);
    const ground = f.def.realm === "ground";
    const outside = crew.outside;
    const target = tmp.copy(this.target).addScaledVector(f.up, outside && crew.mode !== "eva" ? 1 : 0).clone();
    const distance = target.distanceTo(f.pos);
    if (!f.awake) {
      if (distance < f.def.sight * (crew.crouch > 0.5 ? 0.6 : 1) || f.calm < 1) {
        f.awake = true;
        bus.emit("sound", { name: ground ? "sentry-wake" : "contact", pos: f.pos });
      }
      if (!ground) f.pos.addScaledVector(f.up, Math.sin(f.age * 0.6) * dt * 0.8);
      return;
    }
    if (ground && distance > f.def.sight * 1.7) f.awake = false;
    const weapon = WEAPONS[f.def.weapon];
    const targetVel = outside ? crew.vel : ship.vel;
    // Leads the target, badly enough to be dodged.
    aim.copy(target).addScaledVector(targetVel, (distance / weapon.speed) * 0.85).addScaledVector(f.vel, -(distance / weapon.speed) * (ground ? 0 : 0.85));
    const eye = this.muzzle(f, 0);
    aim.sub(eye).normalize();
    const facing = f.forward;
    const senses: Senses = {
      dt,
      target,
      targetVel,
      distance,
      aim: aim.clone(),
      sights: distance < f.def.range && facing.dot(aim) > (ground ? 0.985 : 0.97),
      face: (dir) => {
        frame(dir.clone().normalize(), f.up, goal);
        f.quat.rotateTowards(goal, f.def.turn * dt);
      },
      go: (v) => {
        const gap = v.clone().sub(f.vel);
        const l = gap.length();
        if (l > 1e-4) f.vel.addScaledVector(gap, Math.min(1, (f.def.accel * dt) / l));
      },
      shoot: () => {
        if (f.cool > 0) return;
        if (f.burst <= 0) f.burst = f.def.burst[0];
        f.burst--;
        f.cool = f.burst > 0 ? weapon.every : f.def.burst[1] * (0.8 + this.game.rng.next() * 0.5);
        sys.combat.fire(f.def.weapon, this.muzzle(f, f.muzzle++), aim.clone(), ground ? null : f.vel, true, 1, f);
        bus.emit("shot", { hostile: true });
      },
    };
    BRAINS[f.def.brain](f, senses);
    if (!ground) f.pos.addScaledVector(f.vel, dt);
    else if (f.def.speed > 0) this.tread(f, dt);
    for (const g of this.list) {
      if (g === f || g.def.realm !== f.def.realm) continue;
      const gap = f.pos.distanceTo(g.pos);
      const least = (f.def.radius + g.def.radius) * 1.3;
      if (gap < least && gap > 0.01) f.pos.addScaledVector(tmp.copy(f.pos).sub(g.pos).normalize(), (least - gap) * 0.5);
    }
    if (place.planet && !ground) {
      const low = place.altitude(f.pos);
      if (low < 60) f.pos.addScaledVector(f.up, (60 - low) * Math.min(1, dt * 3));
    }
    for (const r of place.rocks) {
      if (ground) break;
      const gap = Math.hypot(r.pos.x - f.pos.x, r.pos.y - f.pos.y, r.pos.z - f.pos.z);
      if (gap < r.r + f.def.radius + 12) f.pos.addScaledVector(tmp.set(f.pos.x - r.pos.x, f.pos.y - r.pos.y, f.pos.z - r.pos.z).normalize(), (r.r + f.def.radius + 12 - gap) * Math.min(1, dt * 4));
    }
  }

  private tread(f: Foe, dt: number): void {
    const p = this.game.place.planet!;
    f.vel.addScaledVector(f.up, -f.vel.dot(f.up));
    f.pos.addScaledVector(f.vel, dt);
    f.stride += f.vel.length() * dt;
    f.up.copy(f.pos).normalize();
    const d = { x: f.up.x, y: f.up.y, z: f.up.z };
    f.pos.copy(f.up).multiplyScalar(p.radius + p.height(d));
  }

  muzzle(f: Foe, i: number): Vector3 {
    const m = f.def.muzzles[i % f.def.muzzles.length]!;
    // Ground machines aim with a head on an upright body.
    if (f.def.realm === "ground") return new Vector3(m[0], 0, m[2]).applyQuaternion(f.quat).addScaledVector(f.up, m[1]).add(f.pos);
    return new Vector3(...m).applyQuaternion(f.quat).add(f.pos);
  }

  /** Middle of the body, for hits. */
  heart(f: Foe): Vector3 {
    return f.def.realm === "ground" ? f.pos.clone().addScaledVector(f.up, 1.2) : f.pos;
  }

  hurt(f: Foe, amount: number, at: Vector3): void {
    const { bus } = this.game;
    f.calm = 0;
    f.awake = true;
    const soaked = Math.min(f.shield, amount);
    f.shield -= soaked;
    f.hull -= amount - soaked;
    bus.emit("burst", { kind: soaked > 0 ? "shield" : "spark", pos: at, size: soaked > 0 ? f.def.radius : f.def.radius * 0.4 });
    bus.emit("sound", { name: soaked > 0 ? "shield-hit" : "hit", pos: at, gain: 0.5 });
    if (f.hull <= 0 && !f.dead) this.die(f);
  }

  private die(f: Foe): void {
    const { bus, state, sys } = this.game;
    f.dead = true;
    if (f.grave) state.dead.push(f.grave);
    state.log.kills++;
    state.credits += f.def.bounty;
    const at = this.heart(f).clone();
    bus.emit("burst", { kind: "explosion", pos: at, up: f.up, size: f.def.radius * 2.2 });
    bus.emit("sound", { name: "explosion", pos: at });
    for (const d of f.def.drops) sys.mining.drop(at, d.item, d.units[0] + Math.floor(this.game.rng.next() * (d.units[1] - d.units[0] + 1)), f.def.realm === "ground" ? 3 : 14);
    this.game.say(`${f.def.name} destroyed. Bounty ${f.def.bounty}.`, "good");
    bus.emit("killed", { enemy: f.kind, pos: at });
  }
}
