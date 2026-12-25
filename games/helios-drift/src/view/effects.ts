import { clamp01, SeededRng } from "@demos/core";
import * as THREE from "three";
import { SIGNAL } from "../content/palette.ts";
import { QUALITY } from "../content/settings.ts";
import type { BurstKind, GameEvents } from "../game/events.ts";
import type { Game } from "../game/game.ts";
import { Particles, SPRITE } from "../render/fx/particles.ts";
import { Streaks } from "../render/fx/streaks.ts";
import type { Rig } from "./rig.ts";
import type { Stage } from "./stage.ts";

type Burst = GameEvents["burst"];

const c = new THREE.Color();
const smoke = new THREE.Color();
const v = new THREE.Vector3();
const up = new THREE.Vector3();
const e1 = new THREE.Vector3();
const e2 = new THREE.Vector3();
const p = new THREE.Vector3();
const from = new THREE.Vector3();

/** How hard each kind of light hits. Glow is a multiple of the colour, and 1 is where bloom starts. */
const BOLT_GLOW = 2.6;
const BEAM = {
  hand: { width: 0.014, glow: 2, spot: 0.22 },
  rover: { width: 0.026, glow: 2, spot: 0.4 },
  ship: { width: 0.13, glow: 1.8, spot: 2.6 },
  tractor: { width: 0.4, glow: 0.5, spot: 0 },
} as const;
const SPOT_GLOW = 1.1;
/** Candela, metres and fade per second, for a burst one metre across. */
const LIT = {
  spark: { power: 0.9, reach: 5, fade: 12 },
  explosion: { power: 40, reach: 16, fade: 7 },
} as const;
const LIGHTNING = 9000;

const r = (lo: number, hi: number) => lo + Math.random() * (hi - lo);

interface Strike {
  points: THREE.Vector3[];
  forks: THREE.Vector3[][];
  age: number;
}

/** Sparks, dust, fire, bolts, beams and lightning. */
export class Effects {
  private readonly game: Game;
  private readonly stage: Stage;
  private readonly rig: Rig;
  private particles: Particles;
  private readonly streaks = new Streaks();
  private quality: string;
  private readonly strikes: Strike[] = [];
  /** 0 to 1. How brightly lightning is lighting the sky. */
  flash = 0;
  private puff = 0;
  private readonly offs: (() => void)[] = [];
  /** Where the held tool's beam should seem to start. */
  muzzle: THREE.Vector3 | null = null;

  constructor(game: Game, stage: Stage, rig: Rig) {
    this.game = game;
    this.stage = stage;
    this.rig = rig;
    this.quality = game.settings.quality;
    this.particles = new Particles(QUALITY[game.settings.quality].particles, stage.lib.atlas);
    stage.scene.add(this.particles.points, this.streaks.mesh);
    this.offs.push(
      game.bus.on("burst", (b) => this.burst(b)),
      game.bus.on("shake", (n) => void (rig.shake = Math.max(rig.shake, n))),
      game.bus.on("flash", (n) => void (this.flash = Math.max(this.flash, n))),
      game.bus.on("arrived", () => this.particles.clear()),
      game.bus.on("departed", () => this.particles.clear()),
    );
  }

  private dirt(): THREE.Color {
    const { biome } = this.game.place;
    return smoke.set(biome?.ground.mid ?? 0x6d675c).lerp(new THREE.Color(0.6, 0.58, 0.54), 0.35).multiplyScalar(0.22 + this.stage.day * 0.6);
  }

  /** A direction near `up`, spread by `wide` (0 a jet, 1 a hemisphere). */
  private spray(wide: number, speed: number): THREE.Vector3 {
    e1.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    return v.copy(up).multiplyScalar(1 - wide * 0.7).addScaledVector(e1, wide).normalize().multiplyScalar(speed);
  }

  private readonly kinds: Readonly<Record<BurstKind, (b: Burst) => void>> = {
    spark: (b) => {
      c.set(b.color ?? 0xffb060).lerp(new THREE.Color(1, 0.75, 0.4), 0.5).multiplyScalar(1.7);
      for (let i = 0; i < 4; i++) this.particles.add({ pos: b.pos, vel: this.spray(0.9, r(2, 9) * Math.sqrt(b.size)), size: b.size * 0.14, grow: 0, life: r(0.2, 0.55), color: c, drag: 1.2, fall: this.weight() });
      if (Math.random() < 0.4) this.particles.add({ pos: b.pos, vel: this.spray(0.6, b.size), size: b.size * 0.5, grow: b.size * 2, life: r(0.5, 1), color: this.dirt(), solid: 1, alpha: 0.35, sprite: SPRITE.smoke, drag: 1 });
      this.light(b, 0xffa850, LIT.spark);
    },
    ore: (b) => {
      c.set(b.color ?? 0x999999);
      const n = Math.min(26, 8 + b.size * 1.4);
      for (let i = 0; i < n; i++) this.particles.add({ pos: this.near(b, 0.3), vel: this.spray(1, r(1, 5) * Math.sqrt(b.size)), size: b.size * r(0.05, 0.16), grow: b.size * 0.04, life: r(0.8, 1.9), color: c, solid: 1, sprite: SPRITE.shard, drag: 0.4, fall: this.weight() });
      for (let i = 0; i < 6; i++) this.particles.add({ pos: this.near(b, 0.4), vel: this.spray(1, b.size * 0.5), size: b.size * 0.5, grow: b.size * 1.7, life: r(1.2, 2.6), color: this.dirt(), solid: 1, alpha: 0.4, sprite: SPRITE.smoke, drag: 1.4 });
    },
    dust: (b) => {
      const n = Math.min(34, 10 + b.size * 1.6);
      this.basis();
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.28;
        v.copy(e1).multiplyScalar(Math.cos(a)).addScaledVector(e2, Math.sin(a));
        from.copy(v).multiplyScalar(b.size * r(0.15, 0.7)).add(b.pos as THREE.Vector3);
        v.multiplyScalar(r(4, 14)).addScaledVector(up, r(0.4, 3));
        this.particles.add({ pos: from, vel: v, size: b.size * 0.22, grow: b.size * r(0.7, 1.2), life: r(1.4, 3.4), color: this.dirt(), solid: 1, alpha: 0.42, sprite: SPRITE.smoke, drag: 1.2 });
      }
    },
    explosion: (b) => {
      const s = b.size;
      c.setRGB(2.4, 1.4, 0.65);
      this.particles.add({ pos: b.pos, size: s * 0.8, grow: s * 3, life: 0.28, color: c });
      for (let i = 0; i < 14; i++) this.particles.add({ pos: this.near(b, 0.3), vel: this.spray(1, r(0.4, 2.2) * s), size: s * 0.5, grow: s * r(1.2, 2.2), life: r(0.4, 1), color: c.setRGB(1.1, 0.42 + Math.random() * 0.25, 0.12), sprite: SPRITE.smoke, drag: 2 });
      for (let i = 0; i < 12; i++) this.particles.add({ pos: this.near(b, 0.4), vel: this.spray(1, r(0.3, 1.6) * s), size: s * 0.6, grow: s * r(2, 3.4), life: r(1.6, 3.6), color: smoke.setScalar(0.07), solid: 1, alpha: 0.6, sprite: SPRITE.smoke, drag: 1.6 });
      for (let i = 0; i < 26; i++) this.particles.add({ pos: b.pos, vel: this.spray(1, r(2, 9) * s), size: s * 0.09, grow: 0, life: r(0.5, 1.8), color: c.setRGB(3.6, 1.8, 0.6), drag: 0.5, fall: this.weight() });
      for (let i = 0; i < 12; i++) this.particles.add({ pos: b.pos, vel: this.spray(1, r(1, 5) * s), size: s * r(0.1, 0.25), life: r(1.2, 3), color: smoke.setScalar(0.12), solid: 1, sprite: SPRITE.shard, drag: 0.2, fall: this.weight() });
      this.light(b, 0xffa050, LIT.explosion);
    },
    shield: (b) => {
      c.set(SIGNAL.friendly).multiplyScalar(1.3);
      this.particles.add({ pos: b.pos, size: b.size * 0.4, grow: b.size * 1.5, life: 0.22, color: c });
      for (let i = 0; i < 6; i++) this.particles.add({ pos: b.pos, vel: this.spray(1, b.size * 4), size: b.size * 0.1, grow: 0, life: r(0.2, 0.5), color: c });
    },
    splash: (b) => {
      smoke.set(0xd5e4ea).multiplyScalar(0.3 + this.stage.day * 0.6);
      for (let i = 0; i < 16; i++) this.particles.add({ pos: this.near(b, 0.4), vel: this.spray(0.6, r(3, 9)), size: b.size * 0.3, grow: b.size, life: r(0.6, 1.4), color: smoke, solid: 1, alpha: 0.5, sprite: SPRITE.smoke, fall: this.weight() });
    },
    steam: (b) => {
      const lava = this.game.place.biome?.sea?.kind === "lava";
      if (lava) c.setRGB(3.6, 1, 0.2);
      else c.set(0xdfe9ee).multiplyScalar(0.25 + this.stage.day * 0.65);
      const n = b.size > 3 ? 4 : 1;
      for (let i = 0; i < n; i++) this.particles.add({ pos: this.near(b, 0.12), vel: this.spray(b.size > 3 ? 0.16 : 0.5, b.size * r(2, 4)), size: b.size * 0.2, grow: b.size * r(0.6, 1), life: r(0.8, 1.7), color: c, solid: lava ? 0 : 1, alpha: 0.55, sprite: SPRITE.smoke, drag: 0.9, fall: b.size > 3 ? this.weight() * 0.4 : 0 });
    },
    lightning: (b) => {
      const rng = new SeededRng(Math.floor(Math.random() * 1e6));
      this.basis();
      const path = (start: THREE.Vector3, h0: number, h1: number, wide: number): THREE.Vector3[] => {
        const n = Math.max(4, Math.round(Math.abs(h1 - h0) / 26));
        const w = new THREE.Vector2();
        return Array.from({ length: n + 1 }, (_, i) => {
          if (i) w.x += rng.range(-wide, wide);
          if (i) w.y += rng.range(-wide, wide);
          return start.clone().addScaledVector(up, ((h1 - h0) * i) / n).addScaledVector(e1, w.x).addScaledVector(e2, w.y);
        });
      };
      const base = new THREE.Vector3(b.pos.x, b.pos.y, b.pos.z);
      const points = path(base, 0, b.size, 17);
      const forks = [0.35, 0.55, 0.7].map((k) => path(points[Math.floor(points.length * k)]!, 0, -b.size * 0.24, 26));
      this.strikes.push({ points, forks, age: 0 });
      this.stage.flash(b.pos, 0xc4d2ff, this.game.settings.flashes ? LIGHTNING : LIGHTNING * 0.15, 420, 7);
      for (let i = 0; i < 12; i++) this.particles.add({ pos: b.pos, vel: this.spray(0.9, r(5, 18)), size: 0.3, grow: 0, life: r(0.3, 0.9), color: c.setRGB(3, 3.4, 5), fall: this.weight() });
    },
    crack: (b) => {
      this.basis();
      smoke.set(0xdcebf2).multiplyScalar(0.3 + this.stage.day * 0.6);
      for (let i = 0; i < 16; i++) {
        const a = Math.random() * 6.28;
        from.copy(e1).multiplyScalar(Math.cos(a) * b.size * r(0.2, 0.9)).addScaledVector(e2, Math.sin(a) * b.size * r(0.2, 0.9)).add(b.pos as THREE.Vector3);
        this.particles.add({ pos: from, vel: this.spray(0.6, r(2, 8)), size: r(0.15, 0.5), life: r(0.6, 1.5), color: smoke, solid: 1, sprite: i % 3 ? SPRITE.shard : SPRITE.smoke, fall: this.weight() });
      }
    },
  };

  /** Lights what is round a burst. The light stands off the surface, which it would otherwise burn white. */
  private light(b: Burst, color: number, { power, reach, fade }: { power: number; reach: number; fade: number }): void {
    this.stage.flash(from.copy(b.pos as THREE.Vector3).addScaledVector(up, b.size * 0.5), color, power * b.size, reach * b.size, fade);
  }

  private weight(): number {
    return this.game.place.biome && this.game.place.planet ? this.game.place.biome.gravity : 0;
  }
  private near(b: Burst, k: number): THREE.Vector3 {
    return from.set(b.pos.x + (Math.random() - 0.5) * b.size * k * 2, b.pos.y + (Math.random() - 0.5) * b.size * k * 2, b.pos.z + (Math.random() - 0.5) * b.size * k * 2);
  }
  private basis(): void {
    e1.crossVectors(up, Math.abs(up.y) > 0.9 ? p.set(1, 0, 0) : p.set(0, 1, 0)).normalize();
    e2.crossVectors(up, e1);
  }

  private burst(b: Burst): void {
    if (b.up) up.set(b.up.x, b.up.y, b.up.z).normalize();
    else up.copy(this.game.up);
    this.kinds[b.kind](b);
  }

  update(dt: number): void {
    const { game, stage, streaks } = this;
    const { camera } = stage;
    if (this.quality !== game.settings.quality) {
      this.quality = game.settings.quality;
      stage.scene.remove(this.particles.points);
      this.particles.dispose();
      this.particles = new Particles(QUALITY[game.settings.quality].particles, stage.lib.atlas);
      stage.scene.add(this.particles.points);
    }
    this.flash = Math.max(0, this.flash - dt * 3.2);
    this.particles.down.copy(game.up).negate();
    streaks.begin(camera.position);
    for (const b of game.sys.combat.bolts) {
      const [length, width] = b.weapon.size;
      c.set(b.weapon.color);
      p.copy(b.vel).normalize().multiplyScalar(-length).add(b.pos);
      streaks.add(p, b.pos, width, c, BOLT_GLOW, true);
    }
    const flick = 0.85 + Math.random() * 0.3;
    for (const b of game.sys.mining.beams) {
      c.set(b.color);
      const { width, glow, spot } = BEAM[b.tool];
      streaks.add(b.tool === "hand" && this.muzzle ? this.muzzle : b.from, b.to, width * flick, c, glow);
      // One is added every frame and they overlap, so on a fast screen each is fainter.
      if (spot) this.particles.add({ pos: b.to, size: spot, grow: 0, life: 0.09, alpha: Math.min(1, dt * 60), color: c.multiplyScalar(SPOT_GLOW) });
    }
    for (let i = this.strikes.length - 1; i >= 0; i--) {
      const s = this.strikes[i]!;
      s.age += dt;
      if (s.age > 0.34) {
        this.strikes.splice(i, 1);
        continue;
      }
      const k = (Math.sin(s.age * 90) * 0.4 + 0.7) * (1 - s.age / 0.34);
      c.setRGB(0.75, 0.82, 1);
      for (const [n, line] of [s.points, ...s.forks].entries()) for (let j = 1; j < line.length; j++) streaks.add(line[j - 1]!, line[j]!, n ? 0.5 : 1.2, c, (n ? 5 : 14) * k);
    }
    streaks.end();
    this.wash(dt);
    this.wounds(dt);
    this.particles.update(dt, stage.pixels, camera.position);
  }

  /** Dust thrown about by the drives close to the ground. */
  private wash(dt: number): void {
    const { ship, sys, place } = this.game;
    const h = sys.flight.altitude;
    if (!place.planet || ship.landed || this.game.state.docked || h > 45 || ship.burn < 0.05) return;
    this.puff -= dt * (1.2 - h / 45) * 40;
    up.copy(this.game.up);
    this.basis();
    while (this.puff < 0) {
      this.puff++;
      const a = Math.random() * 6.28;
      v.copy(e1).multiplyScalar(Math.cos(a)).addScaledVector(e2, Math.sin(a));
      from.copy(this.rig.ship.pos).addScaledVector(up, -h - ship.def.gear + 0.5).addScaledVector(v, r(2, ship.def.radius));
      v.multiplyScalar(r(10, 26)).addScaledVector(up, r(0.5, 3));
      this.particles.add({ pos: from, vel: v, size: 2, grow: r(6, 13), life: r(0.9, 2.2), color: this.dirt(), solid: 1, alpha: 0.4 * clamp01(1.2 - h / 45), sprite: SPRITE.smoke, drag: 1 });
    }
  }

  /** Badly hurt machines trail smoke. */
  private wounds(dt: number): void {
    for (const f of this.game.sys.enemies.list) {
      if (f.hull > f.def.hull * 0.5 || Math.random() > dt * 22) continue;
      this.particles.add({ pos: this.game.sys.enemies.heart(f), vel: { x: f.vel.x * 0.5, y: f.vel.y * 0.5, z: f.vel.z * 0.5 }, size: f.def.radius * 0.3, grow: f.def.radius * 1.4, life: r(0.8, 1.6), color: smoke.setScalar(0.06), solid: 1, alpha: 0.6, sprite: SPRITE.smoke });
    }
  }

  dispose(): void {
    for (const off of this.offs) off();
    this.particles.dispose();
    this.streaks.dispose();
  }
}
