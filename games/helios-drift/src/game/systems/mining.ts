import { Vector3 } from "three";
import { COMMODITIES, type CommodityId } from "../../content/commodities.ts";
import { cutterPower, shipStats } from "../stats.ts";
import type { Vein } from "./veins.ts";
import type { Game } from "../game.ts";
import type { System } from "./system.ts";

/** Loose cargo adrift or on the ground. */
export interface Drop {
  pos: Vector3;
  vel: Vector3;
  item: CommodityId;
  units: number;
  age: number;
}
export interface Beam {
  from: Vector3;
  to: Vector3;
  color: number;
  /** The tool that made it, for how thick it looks and how loud it is. */
  tool: "hand" | "ship" | "rover" | "tractor";
}

const HAND_REACH = 7.5;
const TRACTOR = 260;
const tmp = new Vector3();

/** Cutting ore by hand, from the rover and from the ship, and picking up what comes loose. */
export class Mining implements System {
  private readonly game: Game;
  readonly beams: Beam[] = [];
  readonly drops: Drop[] = [];
  /** What the tool is on, and how far through the next unit. */
  target: Vein | null = null;
  progress = 0;
  private sparks = 0;

  constructor(game: Game) {
    this.game = game;
  }

  enter(): void {
    this.drops.length = 0;
    this.beams.length = 0;
    this.target = null;
  }

  update(dt: number): void {
    const { crew, ship, state, controls, sys } = this.game;
    this.beams.length = 0;
    const hand = (crew.mode === "foot" || crew.mode === "eva") && crew.tool === "cutter";
    const rover = crew.mode === "rover";
    const guns = crew.mode === "seat" && ship.mode === "mining" && !ship.landed && !state.docked && !sys.transit.moving;
    const parked = crew.mode === "seat" && ship.mode === "mining" && ship.landed;
    if (hand || rover) {
      const { pos, dir } = this.game.eye();
      const reach = rover ? 12 : HAND_REACH;
      if (hand && sys.forage.cut(dt, controls.fire, pos, dir, reach)) {
        this.target = null;
        this.progress = 0;
      } else this.cut(dt, controls.fire, pos, dir, reach, rover ? 0.12 : 0.05, cutterPower(state) * (rover ? 2.2 : 1), rover ? "rover" : "hand");
    } else if (guns || parked) {
      const st = shipStats(state);
      this.cut(dt, controls.fire, ship.pos, ship.forward, ship.def.mining.range, parked ? 0.8 : 0.2, st.laser * 1.7, "ship");
    } else this.target = null;
    this.gather(dt, guns || parked);
  }

  private cut(dt: number, on: boolean, from: Vector3, dir: Vector3, reach: number, slack: number, power: number, tool: "hand" | "ship" | "rover"): void {
    const { sys, ship, bus } = this.game;
    const v = sys.veins.hit(from, dir, reach, slack);
    if (v !== this.target) this.progress = 0;
    this.target = v;
    if (!on) return;
    const at = v ? this.surface(v, from) : from.clone().addScaledVector(dir, reach);
    const starts = tool === "ship" ? ship.def.mining.emitters.map(([x, y, z]) => ship.toWorld({ x, y, z })) : [this.muzzle(tool)];
    for (const s of starts) this.beams.push({ from: s, to: at, color: 0xffb45a, tool });
    if (!v) return;
    this.progress += (dt * power) / (COMMODITIES[v.item].hardness ?? 1);
    this.sparks -= dt;
    if (this.sparks <= 0) {
      this.sparks = 0.07;
      bus.emit("burst", { kind: "spark", pos: at, up: v.up, size: tool === "ship" ? 3 : 0.5, color: COMMODITIES[v.item].color });
    }
    while (this.progress >= 1 && v.left > 0) {
      this.progress -= 1;
      const got = tool === "ship" ? sys.hold.load(v.item, 1) : sys.hold.carry(v.item, 1);
      if (!got) return void (this.progress = 0);
      sys.veins.take(v, 1);
      bus.emit("mined", { item: v.item, units: 1 });
      bus.emit("fact", "mined");
      bus.emit("sound", { name: "chip", gain: 0.6 });
    }
    if (v.left <= 0) this.target = null;
  }

  private surface(v: Vein, from: Vector3): Vector3 {
    return tmp.copy(from).sub(v.pos).setLength(v.kind === "rock" ? v.r * 0.9 : v.size * 0.45).add(v.pos).clone();
  }

  /** Where the beam leaves the tool: low and to the right of the eyes. */
  muzzle(tool: "hand" | "rover"): Vector3 {
    const { pos, quat } = this.game.eye();
    return tmp.set(tool === "rover" ? 0 : 0.2, tool === "rover" ? -0.75 : -0.16, tool === "rover" ? -1.7 : -0.62).applyQuaternion(quat).add(pos).clone();
  }

  drop(pos: Vector3, item: CommodityId, n: number, kick: number): void {
    if (n <= 0) return;
    const vel = new Vector3(this.game.rng.next() - 0.5, this.game.rng.next() - 0.5, this.game.rng.next() - 0.5).multiplyScalar(kick);
    this.drops.push({ pos: pos.clone(), vel, item, units: n, age: 0 });
  }

  private gather(dt: number, tractor: boolean): void {
    const { place, crew, ship, sys, bus } = this.game;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i]!;
      d.age += dt;
      d.vel.multiplyScalar(Math.exp(-dt * 0.8));
      if (place.planet) {
        const gap = place.altitude(d.pos);
        tmp.copy(d.pos).normalize();
        if (gap > 0.5) d.vel.addScaledVector(tmp, -place.biome!.gravity * dt);
        else {
          d.vel.set(0, 0, 0);
          d.pos.addScaledVector(tmp, 0.5 - gap);
        }
      }
      const out = crew.outside;
      const to = out ? crew.pos : ship.pos;
      const gap = d.pos.distanceTo(to);
      // Within a ship's length the tractor works on its own. Further out it has to be asked for.
      const pull = out ? 6 : tractor ? TRACTOR : ship.def.radius + 60;
      const fits = out ? sys.hold.spare > 0 : true;
      if (gap < pull && fits && !this.game.state.docked) {
        tmp.copy(to).sub(d.pos).normalize();
        d.vel.lerp(tmp.multiplyScalar(out ? 7 : 60 + ship.vel.length()), 1 - Math.exp(-dt * 4));
        if (!out) this.beams.push({ from: ship.toWorld({ x: 0, y: -0.4, z: -ship.def.radius * 0.5 }), to: d.pos.clone(), color: 0x6fa8d6, tool: "tractor" });
      }
      d.pos.addScaledVector(d.vel, dt);
      if (gap < (out ? 1.7 : ship.def.radius * 0.8) && fits) {
        const got = out ? sys.hold.carry(d.item, d.units) : sys.hold.load(d.item, d.units);
        d.units -= got;
        if (got) {
          this.game.say(`Picked up ${got} ${COMMODITIES[d.item].name.toLowerCase()}.`, "good");
          bus.emit("sound", { name: "stow" });
        }
      }
      if (d.units <= 0 || d.age > 240) this.drops.splice(i, 1);
    }
  }
}
