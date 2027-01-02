import * as THREE from "three";
import { lerp } from "@demos/core";
import { UNDERGROUND, type BiomeId } from "../../content/biomes.ts";
import type { Settings } from "../../content/settings/index.ts";
import { speciesOf, type Species } from "../../content/species/index.ts";
import type { Stage } from "../../render/stage.ts";
import { activity, breed, type Genome } from "../../world/breeding.ts";
import { biomeAt, caveSample, terrainHeight, terrainNormal } from "../../world/sample.ts";
import { HALF, LAVA_LEVEL, SEA_LEVEL } from "../../world/types.ts";
import { visibility } from "../../world/weather.ts";
import type { Combat, P3, Target } from "../combat.ts";
import type { Player } from "../player.ts";
import { Creature } from "./creature.ts";
import { rand } from "./random.ts";

export interface WildEvents {
  sound(name: string, p: P3, gain?: number, rate?: number, lockRate?: boolean): void;
  killed(c: Creature, by: Target | null): void;
}

const BASE_POPULATION = 22;
const MOST = 56;
const FAR = 135;
const DIR = new THREE.Vector3();
const CAVE = { sd: 0, floor: 0, ceil: 0 };

/** Keeps the country around the player populated, and runs every animal in it. */
export class Wildlife {
  readonly list: Creature[] = [];
  readonly stage: Stage;
  readonly player: Player;
  readonly combat: Combat;
  readonly ev: WildEvents;
  settings: Settings;
  riding = false;
  time = 0;
  /** Share of normal sight left by the weather. */
  sight = 1;
  stormy = false;
  private readonly breeds = new Map<string, Genome>();
  private spawnClock = 0;
  private spawnPending = 0;
  private spawnMoved = false;
  private serial = 0;
  private herds = 0;
  private last = { x: 1e9, z: 1e9 };
  private voices = 0;
  private voiceClock = 0;

  constructor(stage: Stage, player: Player, combat: Combat, settings: Settings, ev: WildEvents) {
    this.stage = stage;
    this.player = player;
    this.combat = combat;
    this.settings = settings;
    this.ev = ev;
  }

  genome(s: Species, variant: number): Genome {
    const m = this.settings.mutation;
    const key = `${s.id}-${variant}-${m}`;
    let g = this.breeds.get(key);
    if (!g) this.breeds.set(key, (g = breed(this.stage.world.seed, s, variant, m)));
    return g;
  }

  temperOf(c: Creature): Species["temper"] | "tame" {
    const t = this.settings.temper;
    if (t === "tame") return "tame";
    if (t === "savage" && c.species.bite > 0) return "hunter";
    if (t === "defensive" && c.species.temper === "hunter") return c.angry > 0 ? "hunter" : "defensive";
    return c.species.temper;
  }

  canFight(t: Target): boolean {
    if (this.settings.temper === "tame" || !t.alive) return false;
    return t === (this.player as Target) ? !this.riding && this.player.invulnerable <= 0 : t.kind === "creature" || t.kind === "bot";
  }

  bite(c: Creature, t: Target): void {
    const toPlayer = t === (this.player as Target);
    const dmg = c.species.bite * Math.sqrt(c.genome.scale) * (toPlayer ? this.settings.creatureDamage : 1.6);
    this.ev.sound(c.species.bite > 12 ? "pounce" : "slash", c, 0.6, c.genome.pitch);
    if (dmg > 0) t.hit(dmg, c, "melee", { x: c.x, y: c.y + c.h * 0.6, z: c.z });
    if (!toPlayer && !t.alive) {
      c.prey = null;
      c.mood = "feed";
      c.left = 12;
    }
  }

  /** Spreads fright or anger through a herd. */
  alarm(c: Creature, by: Target | null, from: P3): void {
    for (const o of this.list) if (o.alive && (o === c || (o.herd === c.herd && Math.hypot(o.x - c.x, o.z - c.z) < 45))) o.provoke(by, from);
  }

  /** Nearby herd members answer pain or death. */
  herdCall(c: Creature, event: "herd" | "distress" | "death"): void {
    let n = 0;
    for (const o of this.list) {
      if (!o.alive || o === c || o.herd !== c.herd) continue;
      if (Math.hypot(o.x - c.x, o.z - c.z) > 28) continue;
      o.vocal(event === "death" ? "herd" : "herd", 0.7);
      if (++n >= 3) break;
    }
  }

  /** Mobile keeps a small wildlife voice budget. Pain and death always get through. */
  takeVoice(priority = false): boolean {
    const cap = this.settings.quality === "mobile" ? 4 : 12;
    if (!priority && this.voices >= cap) return false;
    this.voices++;
    return true;
  }

  /** Thunder, explosions and anything else that frightens everyone. */
  startle(p: P3, r: number): void {
    for (const c of this.list) if (c.alive && c.angry <= 0 && c.species.temper !== "hunter" && Math.hypot(c.x - p.x, c.z - p.z) < r) c.flee(p, rand(2, 5));
  }

  heard(c: Creature): P3 | null {
    for (const n of this.combat.noises) {
      if (Math.hypot(n.x - c.x, n.z - c.z) < n.r * 0.5 * this.settings.wariness) return { x: n.x, y: c.y, z: n.z };
    }
    return null;
  }

  preyFor(c: Creature): Creature | null {
    let best: Creature | null = null;
    let near = c.species.sight;
    for (const o of this.list) {
      if (!o.alive || o === c || o.airborne || o.swims || o.species.temper === "hunter" || o.bulk > c.bulk * 1.2) continue;
      const d = Math.hypot(o.x - c.x, o.z - c.z);
      if (d < near) {
        near = d;
        best = o;
      }
    }
    return best;
  }

  hunterNear(c: Creature): Creature | null {
    return this.list.find((o) => o.alive && o.species.temper === "hunter" && o.mood !== "feed" && Math.hypot(o.x - c.x, o.z - c.z) < 9 && Math.abs(o.y - c.y) < 4) ?? null;
  }

  // ---- Places ----------------------------------------------------------------

  private lava(x: number, z: number): boolean {
    const v = this.stage.world.volcano;
    return this.player.lavaAt(x, z) > 0.25 || (Math.hypot(x - v.x, z - v.z) < v.rim && terrainHeight(this.stage.world.height, x, z) < LAVA_LEVEL + 3);
  }

  /** Whether walking into a spot is a bad idea for this animal. */
  blocked(c: Creature, x: number, z: number): boolean {
    if (Math.abs(x) > HALF - 30 || Math.abs(z) > HALF - 30) return true;
    const w = this.stage.world;
    if (c.species.habitat === "cave") {
      const s = caveSample(w, x, z, CAVE);
      return s.sd > -0.5 - Math.min(0.8, c.r);
    }
    const h = terrainHeight(w.height, x, z);
    if (h < (c.species.habitat === "shore" ? SEA_LEVEL - 0.3 : SEA_LEVEL + 0.25)) return true;
    if (Math.abs(this.stage.collision.groundAt(x, z, c.y, 0.7) - c.y) > 1.6) return true;
    return this.lava(x, z) || (terrainNormal(w.height, x, z).y < 0.66 && h > c.y);
  }

  airBlocked(c: Creature, x: number, y: number, z: number): boolean {
    if (Math.abs(x) > HALF - 30 || Math.abs(z) > HALF - 30) return true;
    if (c.species.habitat === "caveAir") {
      const s = caveSample(this.stage.world, x, z, CAVE);
      return s.sd > -0.7;
    }
    return this.stage.collision.groundAt(x, z, y + 1.4, 0) > y + 0.3;
  }

  wanderPoint(c: Creature): P3 | null {
    const range = c.flies ? 45 : c.swims ? 16 : 14;
    for (let i = 0; i < 6; i++) {
      const a = c.yaw + rand(-1.5, 1.5) + (i > 3 ? Math.PI : 0);
      const d = rand(0.35, 1) * range;
      const x = c.x - Math.sin(a) * d;
      const z = c.z - Math.cos(a) * d;
      if (c.swims) {
        if (terrainHeight(this.stage.world.height, x, z) < SEA_LEVEL - 1.1) return { x, y: SEA_LEVEL - 0.8, z };
      } else if (c.flies || c.floats) {
        if (c.species.habitat !== "caveAir" || caveSample(this.stage.world, x, z, CAVE).sd < -1.4) return { x, y: c.y, z };
      } else if (c.species.habitat === "cave") {
        if (caveSample(this.stage.world, x, z, CAVE).sd < -1.4) return { x, y: c.y, z };
      } else {
        const h = terrainHeight(this.stage.world.height, x, z);
        if (h > SEA_LEVEL + 0.3 && !this.lava(x, z) && (c.species.habitat !== "shore" || h < 6)) return { x, y: h, z };
      }
    }
    return null;
  }

  /** A clear patch of ground for a bird to come down on. */
  perch(c: Creature): P3 | null {
    for (let i = 0; i < 6; i++) {
      const x = c.x + rand(-26, 26);
      const z = c.z + rand(-26, 26);
      const y = terrainHeight(this.stage.world.height, x, z);
      if (y < SEA_LEVEL + 0.4 || this.lava(x, z) || terrainNormal(this.stage.world.height, x, z).y < 0.85) continue;
      if (this.stage.collision.groundAt(x, z, y + 60, 0) > y + 0.6) continue;
      return { x, y, z };
    }
    return null;
  }

  private hidden(x: number, y: number, z: number, d: number): boolean {
    const cam = this.stage.camera;
    const f = cam.getWorldDirection(DIR);
    const [dx, dy, dz] = [x - cam.position.x, y - cam.position.y, z - cam.position.z];
    if ((dx * f.x + dy * f.y + dz * f.z) / Math.max(1, d) < 0.45) return true;
    return !this.stage.collision.lineOfSight(cam.position.x, cam.position.y, cam.position.z, x, y + 0.8, z);
  }

  private site(first: boolean): { p: P3; biome: BiomeId; cave: boolean } | null {
    const w = this.stage.world;
    const p = this.player;
    if (this.stage.under > 0.25 || (this.stage.biome === UNDERGROUND && Math.random() < 0.3)) {
      const rooms = w.caveNodes.filter((n) => n.r > 0 && Math.hypot(n.x - p.x, n.z - p.z) < 95);
      if (rooms.length) {
        const n = rooms[Math.floor(Math.random() * rooms.length)]!;
        const a = rand(0, 6.28);
        const r = Math.sqrt(Math.random()) * n.r * 0.82;
        return { p: { x: n.x + Math.cos(a) * r, y: n.floor, z: n.z + Math.sin(a) * r }, biome: UNDERGROUND, cave: true };
      }
    }
    if (this.stage.under > 0.6) return null;
    const a = rand(0, 6.28);
    const d = rand(first ? 15 : 32, first ? 70 : 92);
    const x = p.x + Math.cos(a) * d;
    const z = p.z + Math.sin(a) * d;
    if (Math.abs(x) > HALF - 40 || Math.abs(z) > HALF - 40) return null;
    return { p: { x, y: terrainHeight(w.height, x, z), z }, biome: biomeAt(w, x, z), cave: false };
  }

  private fits(s: Species, at: P3, cave: boolean): boolean {
    if (s.habitat === "cave" || s.habitat === "caveAir") return cave;
    if (cave) return false;
    if (s.habitat === "water") return at.y < SEA_LEVEL - 1.6;
    if (s.habitat === "air") return at.y > SEA_LEVEL - 4;
    if (at.y < SEA_LEVEL + 0.4 || this.lava(at.x, at.z) || terrainNormal(this.stage.world.height, at.x, at.z).y < 0.8) return false;
    if (this.stage.collision.groundAt(at.x, at.z, at.y + 40, 0) > at.y + 0.6) return false;
    return s.habitat !== "shore" || at.y < 5;
  }

  /** Puts one group down. Returns how many animals arrived. */
  private settle(first: boolean): number {
    const site = this.site(first);
    if (!site) return 0;
    const { p, biome, cave } = site;
    const d = Math.hypot(p.x - this.player.x, p.z - this.player.z);
    if (!first && d < 75 && !this.hidden(p.x, p.y, p.z, d)) return 0;
    const night = this.stage.sky.night;
    const rain = this.stage.climate.now.rain;
    const options = speciesOf(biome).filter((s) => this.fits(s, p, cave));
    const herds = (s: Species) => new Set(this.list.filter((c) => c.species === s && c.alive).map((c) => c.herd)).size;
    // Birds fit anywhere, so without a limit they would crowd out everything that needs a particular place.
    const room = (s: Species) => (herds(s) < (s.group[1] > 6 || s.habitat === "air" ? 1 : 3) * Math.max(1, this.settings.creatures) ? 1 : 0);
    const weights = options.map((s) => (room(s) * s.common * activity(s, night, rain, this.settings.bodyClock)) / (1 + herds(s) * 2));
    let r = Math.random() * weights.reduce((a, b) => a + b, 0);
    const s = options.find((_, i) => (r -= weights[i]!) < 0);
    return s ? this.introduce(s, p) : 0;
  }

  /** Spawns a group of one species around a point. Also used by the test hooks. */
  introduce(s: Species, p: P3, count?: number, variant?: number): number {
    const lo = s.group[0];
    const n = count ?? Math.max(1, Math.round(rand(lo, s.group[1]) * Math.min(1.4, 0.5 + this.settings.creatures * 0.5)));
    const herd = ++this.herds;
    const main = variant ?? Math.floor(Math.random() * this.settings.variants);
    let leader: Creature | null = null;
    let made = 0;
    for (let i = 0; i < n && this.list.length < MOST + 12; i++) {
      const spreadOut = i ? 1.2 + Math.sqrt(i) * (s.body.len + 0.8) : 0;
      const a = i * 2.4;
      const at = { x: p.x + Math.cos(a) * spreadOut, y: p.y, z: p.z + Math.sin(a) * spreadOut };
      if (s.habitat === "water") at.y = SEA_LEVEL - 0.9;
      else if (s.habitat !== "cave" && s.habitat !== "caveAir") at.y = Math.max(SEA_LEVEL - 0.3, terrainHeight(this.stage.world.height, at.x, at.z));
      if (i && !this.fits(s, { ...at, y: s.habitat === "water" ? terrainHeight(this.stage.world.height, at.x, at.z) : at.y }, s.habitat === "cave" || s.habitat === "caveAir")) continue;
      const g = this.genome(s, variant ?? (Math.random() < 0.8 ? main : Math.floor(Math.random() * this.settings.variants)));
      const c = new Creature({ id: `w-${this.serial++}`, genome: g, at, herd, size: this.settings.creatureSize, hpScale: this.settings.creatureHealth }, this);
      if (leader) c.leader = leader;
      else leader = c;
      this.list.push(c);
      made++;
    }
    return made;
  }

  // ---- Loop --------------------------------------------------------------------

  step(dt: number): void {
    this.time += dt;
    this.voiceClock += dt;
    if (this.voiceClock > 1) {
      this.voiceClock = 0;
      this.voices = 0;
    }
    const p = this.player;
    const w = this.stage.climate.now;
    const outside = 1 - this.stage.under;
    this.sight = this.settings.weatherPlay ? lerp(1, visibility(w), outside) : 1;
    this.stormy = w.bolt > 0.3 || w.rain > 0.7;
    this.spawnClock -= dt;
    if (this.spawnClock <= 0) {
      this.spawnClock = 0.4;
      this.populate();
    }
    // Time-slice large spawn bursts (e.g. >150 m travel) across ticks so frame times stay flat.
    if (this.spawnPending > 0) {
      const want = Math.min(MOST, Math.round(BASE_POPULATION * this.settings.creatures));
      let have = this.list.reduce((n, c) => n + (c.alive ? 1 : 0), 0);
      const budget = Math.min(this.spawnPending, 4);
      for (let i = 0; i < budget && have < want; i++) {
        this.spawnPending--;
        have += this.settle(this.spawnMoved);
      }
      if (have >= want || this.spawnPending <= 0) {
        this.spawnPending = 0;
        this.spawnMoved = false;
      }
    }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const c = this.list[i]!;
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      c.step(dt, d);
      if (d > FAR || c.deadFor > 18) this.list.splice(i, 1);
      if (c.leader && !c.leader.alive) c.leader = this.list.find((o) => o.alive && o !== c && o.herd === c.herd && !o.leader) ?? null;
    }
  }

  private populate(): void {
    const p = this.player;
    const moved = Math.hypot(p.x - this.last.x, p.z - this.last.z) > 150;
    this.last = { x: p.x, z: p.z };
    const want = Math.min(MOST, Math.round(BASE_POPULATION * this.settings.creatures));
    let have = this.list.filter((c) => c.alive).length;
    if (have < want) {
      if (moved) {
        this.spawnPending = Math.max(this.spawnPending, 140);
        this.spawnMoved = true;
      } else {
        this.spawnPending = Math.max(this.spawnPending, 4);
      }
    }
    // Species whose hour has passed slip away once nobody is watching.
    const night = this.stage.sky.night;
    const rain = this.stage.climate.now.rain;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const c = this.list[i]!;
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      const cave = c.species.habitat === "cave" || c.species.habitat === "caveAir";
      const over = have > want + 10 || (d > 38 && activity(c.species, night, rain, this.settings.bodyClock) < 0.12) || (cave && this.stage.under < 0.1 && d > 70);
      if (!over || (d < 90 && !this.hidden(c.x, c.y, c.z, d))) continue;
      this.list.splice(i, 1);
      have--;
    }
  }

  draw(dt: number): void {
    const m = this.stage.creatures;
    m.shine = this.settings.creatureGlow;
    m.begin();
    this.stage.wildlifeHeroes.quality = this.stage.drawn;
    this.stage.wildlifeHeroes.begin();
    for (const c of this.list) c.draw(this.stage, dt);
    m.end(dt);
    this.stage.wildlifeHeroes.end();
  }

  /** The animal nearest the middle of the view, if one is close enough to make out. */
  inView(range: number): Creature | null {
    const cam = this.stage.camera;
    const f = cam.getWorldDirection(new THREE.Vector3());
    let best: Creature | null = null;
    let score = 0;
    for (const c of this.list) {
      if (!c.alive) continue;
      const [dx, dy, dz] = [c.x - cam.position.x, c.y + c.h * 0.5 - cam.position.y, c.z - cam.position.z];
      const d = Math.hypot(dx, dy, dz);
      if (d > range) continue;
      const dot = (dx * f.x + dy * f.y + dz * f.z) / Math.max(0.1, d);
      const off = Math.acos(Math.min(1, dot)) - c.r / Math.max(1, d);
      if (off > 0.11 || 1 - off <= score) continue;
      if (!this.stage.collision.lineOfSight(cam.position.x, cam.position.y, cam.position.z, c.x, c.y + c.h * 0.6, c.z)) continue;
      score = 1 - off;
      best = c;
    }
    return best;
  }

  clear(): void {
    this.list.length = 0;
    this.spawnPending = 0;
    this.spawnMoved = false;
    this.last = { x: 1e9, z: 1e9 };
    this.breeds.clear();
  }
}
