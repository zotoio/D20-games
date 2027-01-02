import { clamp01 } from "@demos/core";
import type { DamageKind, StreamShot } from "../../content/weapons.ts";
import { WildfireView } from "../../render/wildfire.ts";
import { FIRE_CAP, FIRE_CELL, FIRE_REACH, FireGrid, cellCentre, groundFuel, type FireCell, type Fuel, type FuelKind } from "../../world/fire.ts";
import { terrainHeight, terrainNormal } from "../../world/sample.ts";
import { SEA_LEVEL, type Placement } from "../../world/types.ts";
import type { P3, Target } from "../combat.ts";
import { Enemy } from "../enemies/enemy.ts";
import type { Game } from "../game.ts";
import { System } from "../system.ts";

interface Drop extends P3 {
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  gravity: number;
  drag: number;
  dmg: number;
  kind: DamageKind;
  drip: number;
}

interface Puddle extends P3 {
  life: number;
  seed: number;
}

interface TreeFire {
  t: Placement;
  h: number;
  r: number;
  cx: number;
  cy: number;
  cz: number;
  age: number;
  char: number;
  fall: number;
  topples: boolean;
  done: boolean;
  /** How far the fire travelled to reach this tree, in grid cells. */
  gen: number;
}

/** Something alight or heating up. */
interface Burn {
  heat: number;
  left: number;
  kind: DamageKind;
}

const TREE_SECONDS = 9;
const PUDDLE_SECONDS = 5;
const STEP = 0.1;
const WOOD: Fuel = { kind: "wood", fuel: 1.4 };
const UP: P3 = { x: 0, y: 1, z: 0 };
const hash = (a: number, b: number) => {
  const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return v - Math.floor(v);
};
const key = (x: number, z: number) => Math.floor(x / FIRE_CELL) * 4096 + Math.floor(z / FIRE_CELL);

/** Flamethrower stream, fuel puddles, burning trees and the bounded grassfire grid. */
export class Wildfire extends System {
  readonly grid: FireGrid;
  readonly view: WildfireView;
  readonly drops: Drop[] = [];
  readonly puddles: Puddle[] = [];
  readonly trees = new Map<Placement, TreeFire>();
  private readonly burningTrees: TreeFire[] = [];
  private readonly byCell = new Map<number, Placement[]>();
  private readonly burns = new Map<Target, Burn>();
  private readonly mobile: boolean;
  private readonly perCell: number;
  private acc = 0;
  private pulse = 0;
  private crackle = 0;
  private roar = 0;
  private near: FireCell[] = [];
  private emitAcc = 0;
  private readonly blamed = new WeakMap<Target, number>();

  constructor(game: Game) {
    super(game);
    const { stage } = game;
    this.mobile = stage.drawn === "mobile" || stage.drawn === "low";
    this.perCell = this.mobile ? 2 : 3;
    this.grid = new FireGrid(stage.world.seed);
    this.view = new WildfireView(stage.fx, this.cap * this.perCell + (this.mobile ? 160 : 340), this.mobile ? 120 : 600, this.mobile ? 1 : 3);
    stage.scene.add(this.view.group);
    for (const t of stage.world.trees) {
      const k = key(t.x, t.z);
      const list = this.byCell.get(k);
      if (list) list.push(t);
      else this.byCell.set(k, [t]);
    }
  }

  get cap(): number {
    return this.mobile ? FIRE_CAP.mobile : FIRE_CAP.desktop;
  }

  /** How much fire is close to the player, 0 to 1. */
  get intensity(): number {
    return clamp01(this.near.length / (this.mobile ? 20 : 50) + this.burningTrees.length * 0.1);
  }

  private get wind(): { x: number; z: number } {
    const w = this.game.stage.climate.now.wind;
    return { x: 0.8 * w, z: 0.45 * w };
  }

  private ground(x: number, z: number): number {
    return terrainHeight(this.game.stage.world.height, x, z);
  }

  private readonly fuelAt = (x: number, z: number): Fuel => {
    const trees = this.byCell.get(key(x, z));
    if (trees?.some((t) => !this.trees.has(t))) return WOOD;
    return groundFuel(this.game.stage.world, x, z);
  };

  /** Throws one burst of burning fuel. Returns where it is headed. */
  spray(shot: StreamShot, from: P3, dir: P3, dmg: number, kind: DamageKind, gap: number): P3 {
    const { stage, player } = this.game;
    const w = this.wind;
    // Converge on the crosshair a little way out.
    const cam = stage.camera.position;
    const aim = { x: cam.x + dir.x * 14 - from.x, y: cam.y + dir.y * 14 - from.y, z: cam.z + dir.z * 14 - from.z };
    const len = Math.hypot(aim.x, aim.y, aim.z) || 1;
    const d = { x: aim.x / len, y: aim.y / len, z: aim.z / len };
    const vel = { x: d.x * shot.speed + w.x * 1.6 + player.vx * 0.6, y: d.y * shot.speed + shot.lift, z: d.z * shot.speed + w.z * 1.6 + player.vz * 0.6 };
    const wall = stage.collision.raycast(from.x, from.y, from.z, d.x, d.y, d.z, 20);
    const reach = wall ? wall.t : 20;
    const seen = wall ? Math.min(shot.life, -Math.log(Math.max(0.05, 1 - (wall.t * shot.drag) / shot.speed)) / shot.drag + 0.05) : shot.life;
    this.view.jet({ x: from.x, y: from.y, z: from.z }, vel, shot.gravity, shot.drag, seen, gap, this.mobile ? 5 : 8);
    if (this.drops.length < 40) this.drops.push({ x: from.x, y: from.y, z: from.z, vx: vel.x, vy: vel.y, vz: vel.z, age: 0, life: shot.life, gravity: shot.gravity, drag: shot.drag, dmg, kind, drip: 0.25 + Math.random() * 0.3 });
    return { x: from.x + d.x * reach, y: from.y + d.y * reach, z: from.z + d.z * reach };
  }

  /** Lights whatever grows here, or `kind` when given. */
  igniteAt(x: number, z: number, kind?: FuelKind, gen = 0): boolean {
    const y = this.ground(x, z);
    if (y <= SEA_LEVEL + 0.3) return false;
    const f = kind ? { kind, fuel: kind === "grass" ? 1 : 1.4 } : this.fuelAt(x, z);
    if (!this.grid.ignite(x, z, f.kind, f.fuel, this.cap, gen)) return false;
    const cell = this.grid.at(x, z)!;
    this.settleCell(cell);
    return true;
  }

  private settleCell(cell: FireCell): void {
    const c = cellCentre(cell.ix, cell.iz);
    cell.y = this.ground(c.x, c.z);
    for (const t of this.byCell.get(key(c.x, c.z)) ?? []) this.lightTree(t, cell.gen);
  }

  override tick(dt: number): void {
    if (this.drops.length) this.stepDrops(dt);
    this.acc += dt;
    if (this.acc >= STEP) {
      this.slow(this.acc);
      this.acc = 0;
    }
    for (const tf of this.burningTrees) if (tf.fall > 0 && tf.fall < 1) this.topple(tf, dt);
  }

  private slow(dt: number): void {
    const { stage, player } = this.game;
    const { rain } = stage.climate.now;
    const w = this.wind;
    for (let i = this.puddles.length - 1; i >= 0; i--) {
      const p = this.puddles[i]!;
      p.life -= dt * (1 + rain * 2.5);
      if (p.life <= 0) this.puddles.splice(i, 1);
    }
    if (this.grid.burning) {
      this.grid.step(dt, {
        windX: w.x, windZ: w.z, rain, wet: stage.climate.wet, cap: this.cap, fuelAt: this.fuelAt,
        burntOut: (cell) => {
          const c = cellCentre(cell.ix, cell.iz);
          stage.burnable.scorchGround(cell.ix, cell.iz, 1);
          this.view.char(c.x, cell.y, c.z, terrainNormal(stage.world.height, c.x, c.z), 3.6);
        },
      });
    }
    this.stepTrees(dt, rain);
    this.pulse -= dt;
    if (this.pulse <= 0) {
      this.pulse = 0.4;
      this.near = [];
      for (const cell of this.grid.live) {
        if (cell.gen > 0 && cell.y === 0) this.settleCell(cell);
        const c = cellCentre(cell.ix, cell.iz);
        if (Math.abs(c.x - player.x) < 70 && Math.abs(c.z - player.z) < 70) this.near.push(cell);
      }
      this.affect(0.4);
      this.flee();
    }
    this.listen(dt);
  }

  private stepDrops(dt: number): void {
    const col = this.game.stage.collision;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i]!;
      const slow = Math.exp(-d.drag * d.age);
      const vx = d.vx * slow;
      const vy = d.vy * slow - d.gravity * d.age;
      const vz = d.vz * slow;
      d.age += dt;
      const speed = Math.hypot(vx, vy, vz) || 1;
      const step = speed * dt;
      const hit = col.raycast(d.x, d.y, d.z, vx / speed, vy / speed, vz / speed, step, true);
      const struck = this.touch(d);
      if (!hit) {
        d.x += vx * dt;
        d.y += vy * dt;
        d.z += vz * dt;
      }
      if (!hit && d.age > d.drip) {
        d.drip = 99;
        const g = col.groundAt(d.x, d.z, d.y, 0.2);
        if (d.y - g < 4 && Math.random() < 0.15) this.land(d.x, g, d.z, 0.5);
      }
      if (hit || struck || d.age >= d.life) {
        this.drops.splice(i, 1);
        if (hit?.kind === "water") {
          if (Math.random() < 0.3) this.view.steam(hit);
          continue;
        }
        const at = hit ? { x: hit.x + hit.nx * 0.3, y: hit.y + hit.ny * 0.1, z: hit.z + hit.nz * 0.3 } : d;
        if (hit || struck) this.view.splash(at, this.mobile ? 1 : 2);
        if (hit && (hit.mat === "wood" || hit.mat === "canvas")) this.lightNear(hit.x, hit.z, 2.5);
        const g = col.groundAt(at.x, at.z, at.y + 0.2, 0.3);
        this.land(at.x, g, at.z, 1);
      }
    }
  }

  /** Sets alight whatever the burst passes through. Returns true when something solid stopped it. */
  private touch(d: Drop): boolean {
    const { combat, player, sys } = this.game;
    const r = 0.5 + d.age * 1.3;
    for (const t of combat.targets) {
      if (!t.alive || t === player || t === sys.garage.riding || t.kind === "pane") continue;
      if (Math.abs(t.x - d.x) > 6 || Math.abs(t.z - d.z) > 6) continue;
      if (Math.hypot(t.x - d.x, t.z - d.z) > t.r + r || d.y < t.y - r || d.y > t.y + t.h + r) continue;
      this.hurt(t, d.dmg, d.kind, d);
      this.catch(t, d.kind, 0.09);
      return true;
    }
    if (d.age > 0.08) this.lightNear(d.x, d.z, 1.3, d.y);
    return false;
  }

  private land(x: number, y: number, z: number, k: number): void {
    if (y <= SEA_LEVEL + 0.1) return;
    const same = this.puddles.find((p) => Math.abs(p.x - x) < 1.1 && Math.abs(p.z - z) < 1.1);
    if (same) same.life = Math.max(same.life, PUDDLE_SECONDS * k);
    else {
      if (this.puddles.length >= (this.mobile ? 8 : 20)) this.puddles.shift();
      this.puddles.push({ x, y, z, life: PUDDLE_SECONDS * k, seed: Math.random() });
    }
    if (y - this.ground(x, z) < 0.6) {
      this.igniteAt(x, z);
      this.lightNear(x, z, 2.2);
    }
  }

  private lightNear(x: number, z: number, r: number, y?: number, gen = 0): void {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const t of this.byCell.get(key(x + i * FIRE_CELL, z + j * FIRE_CELL)) ?? []) {
        if (Math.hypot(t.x - x, t.z - z) > r + 0.4 * t.s) continue;
        if (y !== undefined && y > t.y + this.game.stage.burnable.treeSize(t).h) continue;
        this.lightTree(t, gen);
      }
    }
  }

  private lightTree(t: Placement, gen: number): void {
    const known = this.trees.get(t);
    if (known) known.gen = Math.min(known.gen, gen);
    if (known || this.burningTrees.length >= (this.mobile ? 5 : 14)) return;
    if (this.game.stage.climate.now.rain > 0.5) return;
    const { h, r, cx, cy, cz } = this.game.stage.burnable.treeSize(t);
    // Palms and smaller trees come down; the giants stay standing as charred trunks.
    const tf: TreeFire = { t, h, r: Math.min(r, 6), cx, cy, cz, age: 0, char: 0, fall: 0, topples: h > 4 && h < 16 && hash(t.x, t.z) < 0.7, done: false, gen };
    this.trees.set(t, tf);
    this.burningTrees.push(tf);
  }

  private stepTrees(dt: number, rain: number): void {
    const { burnable } = this.game.stage;
    for (let i = this.burningTrees.length - 1; i >= 0; i--) {
      const tf = this.burningTrees[i]!;
      if (!tf.done) {
        tf.age += dt * (1 + rain * 1.5);
        if (rain < 0.5) tf.char = Math.max(tf.char, clamp01((tf.age - 1.5) / (TREE_SECONDS * 0.75)));
        if (tf.age > 3 && rain < 0.35 && tf.gen < FIRE_REACH && Math.random() < dt * 1.5) {
          const a = Math.random() * Math.PI * 2;
          const d = Math.min(tf.r, 5) + 1;
          this.lightNear(tf.t.x + Math.cos(a) * d, tf.t.z + Math.sin(a) * d, 1.5, undefined, tf.gen + Math.ceil(d / FIRE_CELL));
          this.igniteAt(tf.t.x + Math.cos(a) * 2, tf.t.z + Math.sin(a) * 2, undefined, tf.gen + 1);
        }
        burnable.scorch(tf.t, tf.char, tf.fall);
        if (tf.age >= TREE_SECONDS) {
          tf.done = true;
          if (tf.topples && tf.char > 0.8) tf.fall = 0.01;
        }
      }
      if (tf.done && (tf.fall === 0 || tf.fall >= 1)) this.burningTrees.splice(i, 1);
    }
  }

  private topple(tf: TreeFire, dt: number): void {
    tf.fall = Math.min(1, tf.fall + dt / 1.6);
    this.game.stage.burnable.scorch(tf.t, tf.char, tf.fall);
    if (tf.fall >= 1) {
      this.game.sound("fire-roar", tf.t, 1, 0.6);
      if (this.game.distance(tf.t) < 20) this.game.sys.camera.shake(0.15);
      for (let i = 0; i < 6; i++) this.view.ember(tf.t.x, tf.t.y + 0.5, tf.t.z, 0, 0);
    }
  }

  private hurt(t: Target, dmg: number, kind: DamageKind, at: P3): void {
    const { player, combat, bus } = this.game;
    if (t === player) {
      player.damage(dmg, null, "burn", null);
      return;
    }
    if (kind !== "burn" && t.kind === "bot" && t.team === player.team && this.game.time >= (this.blamed.get(t) ?? 0)) {
      this.blamed.set(t, this.game.time + 1.5);
      bus.emit("allyBurned", { target: t, by: player, kind, damage: dmg });
    }
    combat.scald(t, dmg, player, kind, at);
  }

  private catch(t: Target, kind: DamageKind, k: number): void {
    if (t === this.game.player || t.kind === "remote" || t.kind === "remoteEnemy" || t.kind === "vehicle") return;
    let b = this.burns.get(t);
    if (!b) {
      if (this.burns.size > 24) return;
      b = { heat: 0, left: 0, kind };
      this.burns.set(t, b);
    }
    if (t.kind === "enemy" && t.metal) {
      b.heat += k * 0.6;
      if (b.heat >= 1) {
        b.heat = -0.6;
        b.left = 2.5;
        if (t instanceof Enemy) t.overheat(1.6);
      }
    } else b.left = t.kind === "crate" ? 6 : 3.5;
  }

  private inFire(t: Target): boolean {
    const cell = this.grid.at(t.x, t.z);
    if (cell?.burning && t.y - this.ground(t.x, t.z) < 2.5) return true;
    for (const p of this.puddles) if (Math.hypot(p.x - t.x, p.z - t.z) < 1 + t.r && Math.abs(p.y - t.y) < 1.5) return true;
    return false;
  }

  private affect(dt: number): void {
    const { combat, settings, sys } = this.game;
    const scale = settings.playerDamage;
    if (this.grid.burning || this.puddles.length) {
      for (const t of combat.targets) {
        if (!t.alive || t.kind === "pane" || t.kind === "remote" || t.kind === "remoteEnemy" || t === sys.garage.riding) continue;
        if (!this.inFire(t)) continue;
        if (t === this.game.player) this.hurt(t, 7 * dt, "burn", t);
        else if (t.kind === "vehicle") this.hurt(t, 8 * dt, "burn", t);
        else {
          this.catch(t, "burn", dt * 1.2);
          if (t.metal && t.kind === "enemy") this.hurt(t, 8 * dt * scale, "burn", t);
        }
      }
    }
    const rain = this.game.stage.climate.now.rain;
    for (const [t, b] of this.burns) {
      b.left -= dt * (1 + rain * 2);
      b.heat = b.heat > 0 ? Math.max(0, b.heat - dt * 0.12) : Math.min(0, b.heat + dt * 0.15);
      if (!t.alive || t.y < SEA_LEVEL - 0.6 || (b.left <= 0 && b.heat === 0)) {
        this.burns.delete(t);
        continue;
      }
      if (b.left > 0) this.hurt(t, (t.kind === "crate" ? 14 : t.metal ? 10 : 14) * dt * scale, "burn", { x: t.x, y: t.y + t.h * 0.5, z: t.z });
    }
  }

  /** The closest flames within `r`. */
  private nearest(p: P3, r: number): P3 | null {
    let best: P3 | null = null;
    let bd = r;
    for (const cell of this.grid.live) {
      const x = (cell.ix + 0.5) * FIRE_CELL;
      const z = (cell.iz + 0.5) * FIRE_CELL;
      if (Math.abs(x - p.x) > bd || Math.abs(z - p.z) > bd) continue;
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < bd) {
        bd = d;
        best = { x, y: cell.y, z };
      }
    }
    for (const q of this.puddles) {
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d < bd) {
        bd = d;
        best = q;
      }
    }
    return best;
  }

  private flee(): void {
    if (!this.grid.burning && !this.puddles.length) return;
    const { sys } = this.game;
    for (const c of sys.fauna.wildlife.list) {
      if (!c.alive || c.swims || c.mood === "flee") continue;
      const f = this.nearest(c, 14);
      if (f) c.flee(f, 4);
    }
    for (const b of sys.skirmish.bots) {
      if (!b.alive) continue;
      const f = this.nearest(b, 5);
      if (f) b.flee(f, 1.4);
    }
  }

  private listen(dt: number): void {
    this.crackle -= dt;
    this.roar -= dt;
    const cell = this.near[Math.floor(Math.random() * this.near.length)];
    const tree = this.burningTrees[0]?.t;
    let at: P3 | null = tree && this.game.distance(tree) < 60 ? tree : (this.puddles[0] ?? null);
    if (cell) at = { ...cellCentre(cell.ix, cell.iz), y: cell.y };
    if (!at) return;
    if (this.crackle <= 0) {
      this.crackle = (this.mobile ? 0.5 : 0.25) + Math.random() * 0.4;
      this.game.sound("fire-crackle", at, 0.8, 0.8 + Math.random() * 0.5);
    }
    if (this.roar <= 0 && (this.near.length > 6 || this.burningTrees.length)) {
      this.roar = 0.7;
      this.game.sound("fire-roar", at, 0.4 + this.intensity * 0.6, 0.9 + Math.random() * 0.2);
    }
  }

  override animate(dt: number): void {
    const { view } = this;
    const cam = this.game.stage.camera.position;
    const time = this.game.time;
    view.begin(dt);
    for (const tf of this.burningTrees) {
      if (tf.done) continue;
      const k = clamp01(tf.age / 2) * clamp01((TREE_SECONDS - tf.age) / 2.5);
      const n = this.mobile ? 7 : 12;
      const trunk = Math.min(tf.cy - tf.t.y, 12);
      const stems = this.mobile ? 3 : 4;
      for (let i = 0; i < n; i++) {
        const seed = hash(i, tf.t.z);
        const u = i / n;
        if (u * 2.2 > tf.age + 0.5) continue;
        const grow = 0.4 + k * 0.6;
        if (i < stems) {
          const v = (i / stems) * 0.9;
          const tall = Math.max(1.2, (trunk / stems) * 1.5);
          view.flame(tf.t.x + (tf.cx - tf.t.x) * v, tf.t.y + trunk * v, tf.t.z + (tf.cz - tf.t.z) * v, 1.1 * grow + 0.3, tall * grow, k, seed, 0.7);
        } else {
          const a = i * 2.4 + tf.t.rot;
          const rad = tf.r * (0.1 + hash(i, tf.t.x) * 0.5);
          const size = Math.min(4, 1.4 + tf.r * 0.6) * grow;
          view.flame(tf.cx + Math.cos(a) * rad, tf.cy - size * 0.45 + (seed - 0.5) * size * 0.5, tf.cz + Math.sin(a) * rad, size, size * 1.25, k, seed, Math.min(2.5, tf.r * 0.6));
        }
      }
    }
    for (const [t, b] of this.burns) {
      if (b.left <= 0) continue;
      const s = Math.max(0.6, Math.min(2.2, t.r * 2.2));
      view.flame(t.x, t.y + t.h * 0.15, t.z, s, Math.max(0.8, t.h * 1.1), 0.9, hash(t.r, 1));
      if (!this.mobile) view.flame(t.x + 0.15, t.y + t.h * 0.5, t.z, s * 0.8, s * 1.3, 0.8, 0.7);
    }
    for (const p of this.puddles) {
      const k = clamp01(p.life / 1.5);
      view.flame(p.x, p.y - 0.05, p.z, 1.5, 0.5 + k * 0.9, k, p.seed);
    }
    let sx = 0, sy = 0, sz = 0, sn = 0;
    let closest: FireCell | null = null;
    let cd = 1e9;
    for (const cell of this.grid.live) {
      const cx = (cell.ix + 0.5) * FIRE_CELL;
      const cz = (cell.iz + 0.5) * FIRE_CELL;
      const d = Math.hypot(cx - cam.x, cz - cam.z);
      if (d > 240) continue;
      if (d < cd) {
        cd = d;
        closest = cell;
      }
      if (d < 60) {
        sx += cx; sy += cell.y; sz += cz; sn++;
      }
      const tall = cell.kind === "grass" ? 1 : 1.5;
      for (let i = 0; i < this.perCell; i++) {
        const h1 = hash(cell.ix + i * 7, cell.iz);
        const h2 = hash(cell.iz + i * 3, cell.ix + 11);
        const x = cx + (h1 - 0.5) * 1.8;
        const z = cz + (h2 - 0.5) * 1.8;
        const h = (0.8 + h2 * 1.2) * (0.35 + cell.heat * 0.75) * tall;
        view.flame(x, this.ground(x, z) - 0.05, z, 1.1 + h1 * 0.6, h, cell.heat, h1, 1);
      }
    }
    view.end();

    const flick = 0.85 + Math.sin(time * 13) * 0.08 + Math.sin(time * 23.7) * 0.07;
    const tree = this.burningTrees.find((tf) => !tf.done);
    const puddle = this.puddles[this.puddles.length - 1];
    if (closest && cd < 60) view.light(0, (closest.ix + 0.5) * FIRE_CELL, closest.y + 1.4, (closest.iz + 0.5) * FIRE_CELL, 40 * flick, dt);
    else if (puddle) view.light(0, puddle.x, puddle.y + 1, puddle.z, 22 * flick, dt);
    else view.light(0, 0, 0, 0, 0, dt);
    if (sn > 3) view.light(1, sx / sn, sy / sn + 2.5, sz / sn, Math.min(120, 20 + sn * 3) * flick, dt);
    else view.light(1, 0, 0, 0, 0, dt);
    if (tree) view.light(2, tree.t.x, tree.t.y + Math.min(tree.h, 12) * 0.5, tree.t.z, 70 * flick, dt);
    else view.light(2, 0, 0, 0, 0, dt);

    this.emitAcc += dt;
    if (this.emitAcc < 0.08) return;
    this.emitAcc = 0;
    const w = this.wind;
    const budget = this.mobile ? 0.35 : 1;
    for (const tf of this.burningTrees) {
      if (tf.done || Math.random() > 0.35 * budget) continue;
      view.smoke(tf.cx, tf.cy + 2, tf.cz, 2.2);
      view.ember(tf.cx, tf.cy, tf.cz, w.x, w.z);
    }
    const n = this.near.length;
    const puffs = Math.min(3, n * 0.08) * budget;
    for (let i = 0; i < puffs; i++) {
      if (Math.random() > puffs - i) break;
      const c = this.near[Math.floor(Math.random() * n)]!;
      const x = (c.ix + 0.5) * FIRE_CELL;
      const z = (c.iz + 0.5) * FIRE_CELL;
      view.smoke(x, c.y + 1.4, z, 1.3);
      view.ember(x, c.y + 0.5, z, w.x, w.z);
      if (!this.mobile) view.haze(x, c.y + 2, z, 3);
    }
    if (puddle && Math.random() < 0.3 * budget) view.smoke(puddle.x, puddle.y + 1, puddle.z, 0.8);
    for (const [t, b] of this.burns) if (b.heat > 0.4 && t.metal && Math.random() < 0.5) view.ember(t.x, t.y + t.h * 0.7, t.z, UP.x, UP.z);
  }

  override dispose(): void {
    this.view.dispose();
    this.game.stage.burnable.clearScorch();
  }
}
