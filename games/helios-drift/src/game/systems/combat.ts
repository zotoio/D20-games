import { clamp01 } from "@demos/core";
import { Quaternion, Vector3 } from "three";
import { WEAPONS, type WeaponDef, type WeaponId } from "../../content/weapons.ts";
import type { Foe } from "../enemies/foe.ts";
import { boost, shipStats } from "../stats.ts";
import type { Game } from "../game.ts";
import { segmentHit } from "./fauna.ts";
import type { System } from "./system.ts";

export interface Bolt {
  weapon: WeaponDef;
  pos: Vector3;
  vel: Vector3;
  life: number;
  damage: number;
  hostile: boolean;
  from: Foe | null;
}

const a = new Vector3();
const b = new Vector3();
const spin = new Quaternion();
const impact = new Vector3();
const probe = new Vector3();
/** Guns turn this far off the nose by themselves. */
const GIMBAL = 0.1;

/** Bolts in flight, and the triggers that make them. */
export class Combat implements System {
  private readonly game: Game;
  readonly bolts: Bolt[] = [];
  /** Weapon capacitor, 0 to 100. */
  charge = 100;
  /** What the guns are helping with, and where to point to hit it. */
  lock: Foe | null = null;
  readonly lead = new Vector3();
  private cool = 0;
  private muzzle = 0;

  constructor(game: Game) {
    this.game = game;
  }

  enter(): void {
    this.bolts.length = 0;
    this.lock = null;
  }

  fire(id: WeaponId, from: Vector3, dir: Vector3, carrier: Vector3 | null, hostile: boolean, power: number, who: Foe | null): void {
    const w = WEAPONS[id];
    const s = w.spread * (this.game.rng.next() + this.game.rng.next() - 1);
    a.set(this.game.rng.next() - 0.5, this.game.rng.next() - 0.5, this.game.rng.next() - 0.5).cross(dir).normalize();
    const vel = dir.clone().applyQuaternion(spin.setFromAxisAngle(a, s)).multiplyScalar(w.speed);
    if (carrier) vel.add(carrier);
    this.bolts.push({ weapon: w, pos: from, vel, life: w.life, damage: w.damage * power, hostile, from: who });
    this.game.bus.emit("sound", { name: w.sound, pos: from, gain: hostile ? 0.7 : 1 });
  }

  update(dt: number): void {
    const { state, sys } = this.game;
    this.cool -= dt;
    if (state.docked || sys.transit.moving) return;
    const st = shipStats(state);
    this.charge = Math.min(100, this.charge + st.refill * dt);
    this.aim(st.def.weapon);
    this.trigger(st);
    this.fly(dt);
  }

  /** Finds the foe nearest the nose and works out where it will be. */
  private aim(weapon: WeaponId): void {
    const { crew, ship, sys } = this.game;
    this.lock = null;
    if (crew.mode !== "seat") return;
    let best = 0.86;
    const fwd = ship.forward;
    for (const f of sys.enemies.list) {
      if (!f.awake) continue;
      a.copy(f.pos).sub(ship.pos);
      const d = a.length();
      const c = a.dot(fwd) / d;
      if (d > 2600 || c < best) continue;
      best = c;
      this.lock = f;
    }
    if (!this.lock) return;
    const speed = WEAPONS[weapon].speed;
    let t = this.lock.pos.distanceTo(ship.pos) / speed;
    for (let i = 0; i < 2; i++) {
      this.lead.copy(sys.enemies.heart(this.lock)).addScaledVector(this.lock.vel, t).addScaledVector(ship.vel, -t);
      t = this.lead.distanceTo(ship.pos) / speed;
    }
  }

  private trigger(st: ReturnType<typeof shipStats>): void {
    const { crew, controls, ship, state, bus, sys } = this.game;
    if (controls.take("mode")) {
      if (crew.mode === "seat") {
        ship.mode = ship.mode === "guns" ? "mining" : "guns";
        this.game.say(ship.mode === "guns" ? `${WEAPONS[st.def.weapon].name} armed.` : "Mining laser and tractor ready.");
        bus.emit("sound", { name: "switch" });
      } else if (crew.mode === "foot" || crew.mode === "eva") {
        crew.tool = crew.tool === "cutter" ? "pulse" : "cutter";
        this.game.say(crew.tool === "cutter" ? "Cutter set to beam." : "Cutter set to pulse. It will hurt things now.");
        bus.emit("sound", { name: "switch" });
        if (crew.tool === "pulse" && this.game.place.planet) bus.emit("fact", "hunted");
      }
    }
    if (!controls.fire || this.cool > 0) return;
    if (crew.mode === "seat" && ship.mode === "guns" && !ship.landed) {
      const w = WEAPONS[st.def.weapon];
      if (this.charge < w.energy) return;
      this.charge -= w.energy;
      this.cool = w.every / st.rate;
      const m = ship.def.muzzles[this.muzzle++ % ship.def.muzzles.length]!;
      const from = ship.toWorld({ x: m[0], y: m[1], z: m[2] });
      const dir = ship.forward;
      if (this.lock) {
        b.copy(this.lead).sub(ship.pos).normalize();
        if (Math.acos(Math.min(1, b.dot(dir))) < GIMBAL) dir.copy(this.lead).sub(from).normalize();
      }
      let power = st.damage;
      if (state.ship.charged > 0) {
        state.ship.charged--;
        power *= 1.6;
      }
      this.fire(st.def.weapon, from, dir, ship.vel, false, power, null);
      bus.emit("shot", { hostile: false });
      bus.emit("shake", 0.05);
    } else if ((crew.mode === "foot" || crew.mode === "eva") && crew.tool === "pulse") {
      const w = WEAPONS.cutterbolt;
      this.cool = w.every;
      const from = sys.mining.muzzle("hand");
      const eye = this.game.eye();
      b.copy(eye.pos).addScaledVector(eye.dir, 60).sub(from).normalize();
      this.fire("cutterbolt", from, b.clone(), crew.mode === "eva" ? crew.vel : null, false, boost(state, "cutter"), null);
      bus.emit("shot", { hostile: false });
    }
  }

  private fly(dt: number): void {
    const { sys, ship, crew, place, bus, up } = this.game;
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const o = this.bolts[i]!;
      o.life -= dt;
      a.copy(o.pos);
      o.pos.addScaledVector(o.vel, dt);
      let done = o.life <= 0;
      if (o.hostile && !done) {
        if (crew.outside) {
          b.copy(crew.pos).addScaledVector(up, crew.mode === "eva" ? 0 : 0.95 - crew.crouch * 0.3);
          if (near(a, o.pos, b) < (crew.mode === "rover" ? 1.7 : 0.55)) {
            sys.damage.pilot(o.damage, `a ${o.from?.def.name.toLowerCase() ?? "stray shot"}`);
            done = true;
          }
        }
        if (!done && near(a, o.pos, ship.pos) < ship.def.radius * 0.6) {
          bus.emit("burst", { kind: this.game.state.ship.shield > 0 ? "shield" : "spark", pos: o.pos.clone(), size: this.game.state.ship.shield > 0 ? ship.def.radius : 2 });
          sys.damage.ship(o.damage, `a ${o.from?.def.name.toLowerCase() ?? "stray shot"}`, true);
          done = true;
        }
      } else if (!done) {
        const wild = sys.fauna.trace(a, o.pos);
        let blocked = false;
        if (wild) {
          for (const f of sys.enemies.list) {
            if (f.dead) continue;
            const t = segmentHit(a, o.pos, sys.enemies.heart(f), f.def.radius);
            if (t !== null && t < wild.t) blocked = true;
          }
          for (const r of place.rocks) {
            const t = segmentHit(a, o.pos, r.pos, r.r * 0.92);
            if (t !== null && t < wild.t) blocked = true;
          }
          impact.lerpVectors(a, o.pos, wild.t);
          if (place.planet && !blocked) {
            // Check the path up to the animal so a bolt cannot pass through a rise in the ground.
            const steps = Math.max(1, Math.ceil(a.distanceTo(impact) / 2));
            for (let s = 1; s <= steps; s++) {
              probe.lerpVectors(a, impact, s / steps);
              if (place.altitude(probe) < 0) {
                blocked = true;
                break;
              }
            }
          }
          if (!blocked) {
            sys.fauna.hurt(wild.animal, o.damage, impact.clone());
            done = true;
          }
        }
        if (!done) {
          for (const f of sys.enemies.list) {
            if (f.dead || near(a, o.pos, sys.enemies.heart(f)) > f.def.radius) continue;
            sys.enemies.hurt(f, o.damage, o.pos.clone());
            done = true;
            break;
          }
        }
      }
      if (!done && place.planet && place.altitude(o.pos) < 0) {
        bus.emit("burst", { kind: "dust", pos: o.pos.clone(), up: o.pos.clone().normalize(), size: clamp01(o.weapon.size[1] * 4) * 2 });
        done = true;
      }
      for (const r of place.rocks) {
        if (done) break;
        if (near(a, o.pos, r.pos) < r.r * 0.92) {
          bus.emit("burst", { kind: "dust", pos: o.pos.clone(), size: 3 });
          done = true;
        }
      }
      if (done) this.bolts.splice(i, 1);
    }
  }
}

/** Distance from a point to the path a bolt took this step. */
function near(p: Vector3, q: Vector3, c: { x: number; y: number; z: number }): number {
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const dz = q.z - p.z;
  const l = dx * dx + dy * dy + dz * dz;
  const t = l > 0 ? clamp01(((c.x - p.x) * dx + (c.y - p.y) * dy + (c.z - p.z) * dz) / l) : 0;
  return Math.hypot(p.x + dx * t - c.x, p.y + dy * t - c.y, p.z + dz * t - c.z);
}
