import { clamp01 } from "@demos/core";
import { WEAPONS } from "../../content/weapons.ts";
import { FIRE_CAP, FireGrid, cellCentre, type FuelKind } from "../../world/fire.ts";
import { SEA_LEVEL, type World } from "../../world/types.ts";
import { WildfireView } from "../../render/wildfire.ts";
import type { Target } from "../combat.ts";
import type { Game } from "../game.ts";
import { System } from "../system.ts";

interface Drop {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

interface Puddle {
  x: number;
  y: number;
  z: number;
  life: number;
}

/** Flamethrower stream, puddles, and the bounded grassfire grid. */
export class Wildfire extends System {
  readonly grid = new FireGrid();
  readonly view: WildfireView;
  private readonly drops: Drop[] = [];
  private readonly puddles: Puddle[] = [];
  private crackle = 0;
  private roar = 0;
  private readonly trees = new Map<number, { burn: number; char: number }>();
  private readonly mobile: boolean;

  constructor(game: Game) {
    super(game);
    this.mobile = game.stage.drawn === "mobile" || game.stage.drawn === "low";
    this.view = new WildfireView(this.mobile ? FIRE_CAP.mobile : FIRE_CAP.desktop, this.mobile ? 2 : 5);
    game.stage.scene.add(this.view.group);
    this.seedFuel(game.stage.world);
  }

  get cap(): number {
    return this.mobile ? FIRE_CAP.mobile : FIRE_CAP.desktop;
  }

  get intensity(): number {
    return clamp01(this.grid.burning / (this.mobile ? 18 : 40));
  }

  spray(from: { x: number; y: number; z: number }, dir: { x: number; y: number; z: number }, windX: number, windZ: number): void {
    const shot = WEAPONS.flame.shot;
    const speed = shot.kind === "stream" ? shot.speed : 22;
    const life = shot.kind === "stream" ? shot.life : 0.85;
    const n = this.mobile ? 4 : 8;
    const cap = this.mobile ? 36 : 96;
    while (this.drops.length + n > cap) this.drops.shift();
    for (let i = 0; i < n; i++) {
      const t = i * 0.038;
      this.drops.push({
        x: from.x + dir.x * speed * t,
        y: from.y + dir.y * speed * t,
        z: from.z + dir.z * speed * t,
        vx: dir.x * speed + windX * 1.4,
        vy: dir.y * speed + 1.2 - i * 0.35,
        vz: dir.z * speed + windZ * 1.4,
        life: Math.max(0.2, life - t),
      });
    }
  }

  igniteAt(x: number, z: number, kind: FuelKind = "grass"): void {
    if (this.game.stage.collision.groundAt(x, z, 1e4, 0) <= SEA_LEVEL + 0.15) return;
    this.grid.ignite(x, z, kind, 1, this.cap);
  }

  override tick(dt: number): void {
    const { stage, player, sys, combat } = this.game;
    const climate = stage.climate;
    const wind = climate.now.wind;
    const windX = Math.sin(stage.sky.time * 6.2) * wind * 0.35;
    const windZ = Math.cos(stage.sky.time * 6.2) * wind * 0.35;
    this.stepDrops(dt, windX, windZ);
    this.stepPuddles(dt);
    if (player.y < SEA_LEVEL + 0.2) this.grid.extinguish(player.x, player.z);
    this.grid.step(dt, { windX, windZ, rain: climate.now.rain, wet: climate.wet, cap: this.cap });
    this.hurtStanding(dt);
    this.burnTrees(dt);
    this.flee(dt);
    this.crackle -= dt;
    this.roar -= dt;
    if (this.grid.burning > 0 && this.crackle <= 0) {
      this.crackle = this.mobile ? 0.45 : 0.22;
      const cell = [...this.grid.cells.values()].find((c) => c.burning);
      if (cell) {
        const c = cellCentre(cell.ix, cell.iz);
        this.game.sound("fire-crackle", { x: c.x, y: stage.collision.groundAt(c.x, c.z, 1e4, 0), z: c.z }, 0.55);
      }
    }
    if ((this.drops.length > 0 || this.grid.burning > 8) && this.roar <= 0) {
      this.roar = 0.28;
      this.game.sound(this.drops.length > 0 ? "fire-flame" : "fire-roar", player, 0.7);
    }
    void combat;
    void sys;
  }

  override animate(): void {
    const ground = (x: number, z: number) => this.game.stage.collision.groundAt(x, z, 1e4, 0);
    this.view.sync(this.grid, this.game.time, ground, this.drops, this.puddles);
  }

  override dispose(): void {
    this.view.dispose();
  }

  private seedFuel(world: World): void {
    for (const t of world.trees) {
      const kind: FuelKind = t.kind === 3 ? "grass" : "wood";
      const cell = this.grid.cell(Math.floor(t.x / 2), Math.floor(t.z / 2));
      if (!cell) this.grid.cells.set(`${Math.floor(t.x / 2)},${Math.floor(t.z / 2)}`, { ix: Math.floor(t.x / 2), iz: Math.floor(t.z / 2), fuel: 0.9, heat: 0, burning: false, burnt: false, kind });
    }
  }

  private stepDrops(dt: number, windX: number, windZ: number): void {
    const ground = this.game.stage.collision;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i]!;
      const shot = WEAPONS.flame.shot;
      d.vy -= (shot.kind === "stream" ? shot.gravity : 9.5) * dt;
      d.vx += windX * dt * 2;
      d.vz += windZ * dt * 2;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      d.life -= dt;
      const floor = ground.groundAt(d.x, d.z, d.y + 2, 0);
      if (d.life <= 0 || d.y <= floor + 0.08) {
        this.land(d.x, floor, d.z);
        this.drops.splice(i, 1);
      }
    }
  }

  private land(x: number, y: number, z: number): void {
    if (y <= SEA_LEVEL + 0.12) return;
    if (this.puddles.length > (this.mobile ? 10 : 28)) this.puddles.shift();
    this.puddles.push({ x, y, z, life: 4.5 });
    this.igniteAt(x, z, "grass");
    this.splashTargets(x, y, z);
  }

  private stepPuddles(dt: number): void {
    for (let i = this.puddles.length - 1; i >= 0; i--) {
      const p = this.puddles[i]!;
      p.life -= dt;
      if (p.life <= 0) this.puddles.splice(i, 1);
      else this.igniteAt(p.x, p.z, "grass");
    }
  }

  private splashTargets(x: number, y: number, z: number): void {
    const dmg = 9 * this.game.settings.playerDamage;
    for (const t of this.game.combat.targets) {
      if (!t.alive || t === (this.game.player as Target)) continue;
      if (Math.hypot(t.x - x, t.z - z) > 2.2 || Math.abs(t.y - y) > 3) continue;
      t.hit(dmg, this.game.player, "flame", { x, y, z });
      if (t.kind === "bot" && t.team === this.game.player.team) this.game.bus.emit("allyBurned", { target: t, by: this.game.player, kind: "flame" });
    }
  }

  private hurtStanding(dt: number): void {
    const burn = (t: Target) => {
      if (!t.alive) return;
      const cell = this.grid.at(t.x, t.z);
      if (!cell?.burning) return;
      const kind = t.metal ? "burn" : "flame";
      t.hit((t.metal ? 6 : 11) * dt, this.game.player, kind, t);
      if (t.kind === "bot" && t.team === this.game.player.team) this.game.bus.emit("allyBurned", { target: t, by: this.game.player, kind: "flame" });
    };
    burn(this.game.player);
    for (const t of this.game.combat.targets) burn(t);
  }

  private burnTrees(dt: number): void {
    const trees = this.game.stage.world.trees;
    for (let i = 0; i < trees.length; i++) {
      const t = trees[i]!;
      const cell = this.grid.at(t.x, t.z);
      if (!cell?.burning && !cell?.burnt) continue;
      const state = this.trees.get(i) ?? { burn: 0, char: 0 };
      if (cell.burning) {
        state.burn += dt;
        this.grid.ignite(t.x, t.z, "wood", 1, this.cap);
      }
      if (state.burn > 0.7) state.char = Math.min(1, state.char + dt * 0.55);
      this.trees.set(i, state);
      this.game.stage.scorch(t.x, t.z, Math.max(state.char, state.burn > 0.35 ? 0.4 : 0), state.char > 0.82);
    }
  }

  private flee(dt: number): void {
    void dt;
    const cells = [...this.grid.cells.values()].filter((c) => c.burning);
    if (!cells.length) return;
    for (const c of cells.slice(0, 8)) {
      const p = cellCentre(c.ix, c.iz);
      this.game.sys.fauna.wildlife.startle({ x: p.x, y: 0, z: p.z }, 16);
    }
    for (const bot of this.game.sys.skirmish.bots) {
      if (!bot.alive) continue;
      const cell = this.grid.at(bot.x, bot.z);
      if (!cell?.burning) continue;
      bot.x += (bot.x - cellCentre(cell.ix, cell.iz).x) * 0.08;
      bot.z += (bot.z - cellCentre(cell.ix, cell.iz).z) * 0.08;
    }
  }
}
