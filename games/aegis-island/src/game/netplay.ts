import * as THREE from "three";
import { damp, dampAngle } from "@demos/core";
import { CREWS, type BotTeam } from "../content/bots.ts";
import { ENEMY_KINDS } from "../content/enemies.ts";
import type { RelayId } from "../content/relays.ts";
import { WEAPONS, WEAPON_IDS, type DamageKind, type WeaponId } from "../content/weapons.ts";
import type { Card, NetClient, ServerMessage, Welcome } from "../net/client.ts";
import { Bot } from "./bots.ts";
import type { P3, Target } from "./combat.ts";
import { AI_STATES } from "./enemies/brain.ts";
import { Enemy } from "./enemies/enemy.ts";
import type { Game } from "./game.ts";
import { HumanView, disposeTag, nameTag } from "./human.ts";
import type { Vehicle } from "./vehicles/vehicle.ts";
import { lob } from "./weapons.ts";

const v3 = (p: P3): [number, number, number] => [round(p.x), round(p.y), round(p.z)];
const round = (n: number) => Math.round(n * 100) / 100;
const angle = (a: number) => round(Math.atan2(Math.sin(a), Math.cos(a)));
const SUITS = [0x4f5a45, 0x3c4a5a, 0x5a4a3c, 0x55454f];

/** Damage the hub accepts from a player. It knows a limit for each. */
const REPORTED: ReadonlySet<DamageKind> = new Set<DamageKind>([...WEAPON_IDS, "turret", "ram", "emp"]);
/** Second-hand blasts count against the launcher's limit. */
const BLAST: WeaponId = "arc";
/** Kinds travel as numbers: machines by their place in the enemy table, then one for each crew. */
const CREW_IDS = Object.keys(CREWS) as BotTeam[];
const crewKind = (team: BotTeam): number => ENEMY_KINDS.length + CREW_IDS.indexOf(team);

/** Another human on the island. */
export class Remote implements Target {
  readonly id: string;
  readonly name: string;
  readonly kind = "remote";
  team: "resistance" | "corsair";
  readonly metal = false;
  readonly headY = 1.45;
  readonly r = 0.42;
  h = 1.8;
  alive = false;
  x = 0;
  y = 0;
  z = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  yaw = 0;
  pitch = 0;
  hp = 100;
  flags = 0;
  vehicle: Vehicle | null = null;
  seenAt = 0;
  private readonly to = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  private readonly view: HumanView;
  private readonly tag: THREE.Sprite;
  private readonly report: (r: Remote, dmg: number, by: Target | null, kind: DamageKind) => void;

  constructor(card: Card, i: number, pvp: boolean, game: Game, report: Remote["report"]) {
    this.id = card.id;
    this.name = card.name;
    this.team = pvp ? "corsair" : "resistance";
    this.report = report;
    const m = game.stage.models;
    this.view = new HumanView(game.stage, m.human(`remote-${i % 4}-${pvp}`, SUITS[i % 4]!, pvp ? 0x8a5236 : 0x2c6f6a, pvp ? m.glow.loot : m.glow.human, { armed: true, pack: i % 2 === 0 }), true);
    this.view.rig.root.visible = false;
    this.tag = nameTag(card.name, pvp ? "#f0c35a" : "#7fe6da");
    this.view.rig.root.add(this.tag);
  }

  hit(dmg: number, by: Target | null, kind: DamageKind): void {
    this.view.hit();
    this.report(this, dmg, by, kind);
  }

  follow(x: number, y: number, z: number, yaw: number, pitch: number, flags: number, hp: number): void {
    if (!this.alive || Math.hypot(x - this.x, z - this.z) > 25) Object.assign(this, { x, y, z, yaw });
    Object.assign(this.to, { x, y, z, yaw, pitch });
    this.flags = flags;
    this.hp = hp;
    this.h = flags & 1 ? 1.25 : 1.8;
    this.alive = hp > 0;
    this.seenAt = performance.now();
  }

  step(dt: number): void {
    const x = damp(this.x, this.to.x, 12, dt);
    const z = damp(this.z, this.to.z, 12, dt);
    this.vx = (x - this.x) / dt;
    this.vz = (z - this.z) / dt;
    this.x = x;
    this.z = z;
    this.y = damp(this.y, this.to.y, 14, dt);
    this.yaw = dampAngle(this.yaw, this.to.yaw, 14, dt);
    this.pitch = damp(this.pitch, this.to.pitch, 14, dt);
    this.view.rig.root.visible = this.alive;
    if (this.alive) this.view.update(dt, { x: this.x, y: this.vehicle ? this.y - 0.1 : this.y, z: this.z, yaw: this.yaw, pitch: this.pitch, vx: this.vx, vz: this.vz, crouch: !!(this.flags & 1), air: !!(this.flags & 4), seated: !!this.vehicle, idle: false });
  }

  dispose(): void {
    if (this.vehicle) this.vehicle.remote = false;
    disposeTag(this.tag);
    this.view.dispose();
  }
}

interface Mirror {
  owner: string;
  unit: Enemy | Bot;
  at: number;
}

/**
 * Shares one island between browsers. The server owns health, scores, relays and vehicle seats;
 * each player simulates the machines they woke up and streams them to everyone else.
 */
export class Netplay {
  readonly remotes = new Map<string, Remote>();
  readonly mirrors = new Map<string, Mirror>();
  readonly client: NetClient;
  score: Card[] = [];
  pvp: boolean;
  room: string;
  /** Join order. The first player in the room runs the Chaos Bots. */
  private order: string[];
  private stateClock = 0;
  private aiClock = 0;
  private healClock = 0;
  private fxBudget = 0;
  private sent = { hp: 100, sh: 50 };
  private deaths: { row: unknown[]; until: number }[] = [];
  private readonly vehTargets = new Map<string, { p: number[]; v: number }>();
  private readonly game: Game;

  constructor(game: Game, client: NetClient, welcome: Welcome) {
    this.game = game;
    this.client = client;
    this.pvp = welcome.pvp;
    this.room = welcome.room;
    this.order = [];
    this.adopt(welcome);
    client.onMessage = (m) => this.receive(m);
  }

  get online(): boolean {
    return this.client.state === "online";
  }

  get host(): boolean {
    return !this.online || this.order[0] === this.client.id;
  }

  get active(): number {
    return this.remotes.size;
  }

  private adopt(w: Welcome): void {
    this.order = w.players.map((p) => p.id);
    this.score = w.players;
    for (const p of w.players) if (p.id !== w.id && !this.remotes.has(p.id)) this.add(p);
    for (const id of [...this.remotes.keys()]) if (!this.order.includes(id)) this.drop(id);
    for (const r of w.relays) this.game.relayCut(r, null);
    for (const r of this.game.story.relays) if (!w.relays.includes(r)) this.client.send({ t: "relay", id: r });
    for (const v of w.vehicles) this.vehicle(v.id, v.driver, v.p);
  }

  private add(c: Card): void {
    this.remotes.set(c.id, new Remote(c, this.remotes.size, this.pvp, this.game, (r, dmg, by, kind) => this.report(r, dmg, by, kind)));
  }

  private drop(id: string): void {
    this.remotes.get(id)?.dispose();
    this.remotes.delete(id);
    for (const [k, m] of this.mirrors) {
      if (m.owner !== id) continue;
      this.unmirror(k, m);
    }
  }

  private unmirror(id: string, m: Mirror): void {
    if (m.unit instanceof Enemy) m.unit.remove();
    else m.unit.dispose();
    this.mirrors.delete(id);
  }

  private report(r: Remote, dmg: number, by: Target | null, kind: DamageKind): void {
    if (!by) return;
    if (by.kind === "player" || by.kind === "vehicle") {
      const w = kind === "blast" ? BLAST : kind;
      if (this.pvp && REPORTED.has(w)) this.client.send({ t: "hit", target: r.id, w, dmg: Math.min(400, dmg) });
    } else if (by.kind === "enemy" || by.kind === "bot") this.client.send({ t: "aidmg", target: r.id, dmg: Math.min(80, dmg) });
  }

  private vehicle(id: string, driver: string | null, p: readonly number[]): void {
    const v = this.game.vehicles.find((q) => q.id === id);
    if (!v) return;
    const me = this.game.riding === v;
    if (me && driver === this.client.id) return;
    if (me) this.game.leaveVehicle();
    const r = driver ? this.remotes.get(driver) : undefined;
    for (const q of this.remotes.values()) if (q.vehicle === v && q !== r) q.vehicle = null;
    if (r) {
      r.vehicle = v;
      v.driver = r;
      v.team = r.team;
      v.remote = true;
      v.alive = true;
      v.rig.root.visible = true;
      this.vehTargets.set(id, { p: [...p], v: 0 });
    } else {
      if (v.driver?.kind === "remote") v.driver = null;
      v.team = "neutral";
      v.remote = false;
      this.vehTargets.delete(id);
      const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion(p[3], p[4], p[5], p[6]), "YXZ");
      v.place(p[0]!, p[1]!, p[2]!, e.y, v.hp);
    }
  }

  private receive(m: ServerMessage): void {
    const g = this.game;
    switch (m.t) {
      case "welcome":
        this.adopt(m);
        g.events.toast(`Back online in room ${m.room}`);
        break;
      case "joined":
        this.order.push(m.id);
        this.add(m);
        g.events.toast(`${m.name} landed on the island`);
        break;
      case "left":
        g.events.toast(`${this.remotes.get(m.id)?.name ?? "A player"} left`);
        this.order = this.order.filter((i) => i !== m.id);
        this.score = this.score.filter((s) => s.id !== m.id);
        this.drop(m.id);
        break;
      case "snap":
        for (const [id, x, y, z, yaw, pitch, , f, veh, vp, vv, hp] of m.l) {
          const r = this.remotes.get(id);
          if (!r) continue;
          r.follow(x, y, z, yaw, pitch, f, hp);
          if (veh && vp) this.vehTargets.set(veh, { p: vp, v: vv });
          if (veh && r.vehicle) r.vehicle.lights = !!(f & 16);
        }
        break;
      case "shot": {
        const o = { x: m.o[0], y: m.o[1], z: m.o[2] };
        const e = { x: m.e[0], y: m.e[1], z: m.e[2] };
        const dir = new THREE.Vector3(e.x - o.x, e.y - o.y, e.z - o.z).normalize();
        const shot = m.w in WEAPONS ? WEAPONS[m.w as WeaponId].shot : null;
        if (shot?.kind === "lob") g.combat.launch({ ...lob(shot, o, dir), dmg: 0, splash: 0, by: this.remotes.get(m.id) ?? null, team: "resistance", kind: m.w as WeaponId, trail: true, ghost: true });
        else if (shot?.trail === "rail") g.stage.fx.rail(o, e);
        else g.stage.fx.tracer(o, e, "human");
        g.stage.fx.muzzle(o, dir, 0.8);
        g.audio.play(`fire-${m.w}`, o);
        // Machines this client owns should hear other players too.
        g.combat.noise(o, 85, "resistance");
        break;
      }
      case "boom":
        g.combat.explode({ x: m.p[0], y: m.p[1], z: m.p[2] }, m.r, 0, null, m.k, true);
        break;
      case "hp": {
        const lost = g.player.hp + g.player.shield - m.hp - m.sh;
        g.player.hp = Math.max(m.hp, 0.01);
        g.player.shield = m.sh;
        this.sent = { hp: m.hp, sh: m.sh };
        if (lost > 2 && m.by) g.hurtBy(this.remotes.get(m.by) ?? null, lost);
        break;
      }
      case "kill": {
        this.score = m.score;
        const who = (id: string | null) => (id === this.client.id ? "You" : (this.remotes.get(id ?? "")?.name ?? "AEGIS"));
        if (m.id === this.client.id) g.die(m.by ? who(m.by) : null);
        else {
          const r = this.remotes.get(m.id);
          if (r) r.alive = false;
        }
        g.events.feed(`${who(m.by)}  >  ${m.id === this.client.id ? "you" : who(m.id)}`);
        if (m.by === this.client.id) g.events.hitmarker("kill");
        break;
      }
      case "spawn":
        g.player.hp = m.hp;
        g.player.shield = m.sh;
        this.sent = { hp: m.hp, sh: m.sh };
        break;
      case "ai":
        for (const row of m.l) this.mirror(m.id, row);
        break;
      case "aihit": {
        const by = this.remotes.get(m.by) ?? null;
        const e = g.enemies.find((q) => q.id === m.id) ?? g.bots.find((q) => q.id === m.id);
        if (e && !e.puppet) e.hit(m.dmg, by, "rifle", { x: e.x, y: e.y + e.h * 0.6, z: e.z });
        break;
      }
      case "aifx":
        g.stage.fx.tracer({ x: m.o[0], y: m.o[1], z: m.o[2] }, { x: m.e[0], y: m.e[1], z: m.e[2] }, "aegis");
        g.audio.play("fire-drone", { x: m.o[0], y: m.o[1], z: m.o[2] }, 0.7);
        break;
      case "veh":
        this.vehicle(m.id, m.driver, m.p);
        break;
      case "relay":
        if (m.by !== this.client.id) g.relayCut(m.id as RelayId, this.remotes.get(m.by)?.name ?? "A player");
        break;
      default:
    }
  }

  private mirror(owner: string, row: [string, number, number, number, number, number, number, number]): void {
    const [id, kind, x, y, z, yaw, hp, state] = row;
    const g = this.game;
    const mine = g.enemies.find((e) => e.id === id && !e.puppet) ?? g.bots.find((b) => b.id === id && !b.puppet);
    if (mine) {
      // Two players woke the same machine at once. The lower id keeps it.
      if (owner < this.client.id) {
        if (mine instanceof Enemy) g.dropEnemy(mine);
        else g.dropBot(mine);
      } else return;
    }
    let m = this.mirrors.get(id);
    const crew = CREW_IDS[kind - ENEMY_KINDS.length];
    if (crew) {
      if (!m) {
        const b = new Bot(Number(id.split("-")[1]) || 0, crew, g.stage, g.combat, g.botEvents);
        b.puppet = (dmg) => this.client.send({ t: "aihit", owner, id, dmg: Math.min(400, dmg) });
        m = { owner, unit: b, at: 0 };
        this.mirrors.set(id, m);
      }
      m.owner = owner;
      m.at = performance.now();
      (m.unit as Bot).follow(x, y, z, yaw, hp);
      return;
    }
    if (hp <= 0) {
      if (m) {
        (m.unit as Enemy).burstOnly();
        g.audio.play("explosion", { x, y, z }, 0.6);
        this.mirrors.delete(id);
      }
      g.markDead(id);
      return;
    }
    const type = ENEMY_KINDS[kind];
    if (!type) return;
    if (!m) {
      const e = new Enemy({ id, type, x, y, z, radius: 1, garrison: null, slot: 0 }, g.stage, g.combat, g.tokens, g.enemyEvents);
      e.puppet = (dmg) => this.client.send({ t: "aihit", owner, id, dmg: Math.min(400, dmg) });
      Object.assign(e, { x, y, z, yaw });
      m = { owner, unit: e, at: 0 };
      this.mirrors.set(id, m);
    }
    m.at = performance.now();
    (m.unit as Enemy).follow(x, y, z, yaw, hp, AI_STATES[state] ?? "patrol");
  }

  /** True when somebody else is already running this garrison. */
  owns(garrison: string): boolean {
    for (const id of this.mirrors.keys()) if (id.startsWith(`${garrison}-u`)) return true;
    return false;
  }

  died(e: Enemy | Bot, kind: number): void {
    this.deaths.push({ row: [e.id, kind, round(e.x), round(e.y), round(e.z), angle(e.yaw), 0, 0], until: performance.now() + 900 });
  }

  bolt(o: P3, e: P3): void {
    if (this.active === 0 || this.fxBudget < 1) return;
    this.fxBudget--;
    this.client.send({ t: "aifx", o: v3(o), e: v3(e) });
  }

  shot(w: string, o: P3, e: P3): void {
    if (this.active) this.client.send({ t: "shot", w, o: v3(o), e: v3(e) });
  }

  boom(p: P3, r: number, k: string): void {
    if (this.active) this.client.send({ t: "boom", p: v3(p), r: Math.min(16, r), k });
  }

  hurt(dmg: number): void {
    this.client.send({ t: "hurt", dmg: Math.min(1000, dmg) });
  }

  seat(v: Vehicle, on: boolean): void {
    this.client.send({ t: "veh", id: v.id, on, p: this.pose(v) });
  }

  private pose(v: Vehicle): number[] {
    return [...v3(v), round4(v.quat.x), round4(v.quat.y), round4(v.quat.z), round4(v.quat.w)];
  }

  step(dt: number): void {
    const g = this.game;
    const now = performance.now();
    this.fxBudget = Math.min(24, this.fxBudget + dt * 22);
    for (const r of this.remotes.values()) r.step(dt);
    for (const [id, m] of this.mirrors) {
      if (now - m.at > 2500) this.unmirror(id, m);
      else if (m.unit instanceof Enemy) m.unit.step(dt, 0);
      else m.unit.step(dt, []);
    }
    for (const [id, t] of this.vehTargets) {
      const v = g.vehicles.find((q) => q.id === id);
      if (!v?.remote) continue;
      const k = 1 - Math.exp(-dt * 11);
      const [px, pz] = [v.x, v.z];
      v.x += (t.p[0]! - v.x) * k;
      v.y += (t.p[1]! - v.y) * k;
      v.z += (t.p[2]! - v.z) * k;
      v.vx = (v.x - px) / dt;
      v.vz = (v.z - pz) / dt;
      const q = new THREE.Quaternion(t.p[3], t.p[4], t.p[5], t.p[6]);
      const e = new THREE.Euler().setFromQuaternion(q, "YXZ");
      v.pitch = dampAngle(v.pitch, e.x, 11, dt);
      v.yaw = dampAngle(v.yaw, e.y, 11, dt);
      v.roll = dampAngle(v.roll, e.z, 11, dt);
    }
    if (!this.online) return;
    this.stateClock -= dt;
    if (this.stateClock <= 0 && g.player.alive) {
      this.stateClock = 1 / 15;
      const p = g.player;
      const v = g.riding;
      const f = (p.crouching ? 1 : 0) | (p.sprinting ? 2 : 0) | (p.grounded || v ? 0 : 4) | (g.weapons.aim > 0.5 ? 8 : 0) | (g.lampOn ? 16 : 0) | (g.stage.under > 0.5 ? 32 : 0);
      this.client.send({ t: "state", p: v3(p), yaw: angle(p.yaw), pitch: angle(p.pitch), w: g.inventory.equipped, f, veh: v?.id ?? null, vp: v ? this.pose(v) : null, vv: v ? round(v.forwardSpeed) : 0 });
    }
    this.aiClock -= dt;
    if (this.aiClock <= 0 && this.active > 0) {
      this.aiClock = 0.1;
      this.deaths = this.deaths.filter((d) => d.until > now);
      const rows: unknown[] = this.deaths.map((d) => d.row);
      for (const e of g.enemies) if (!e.puppet && e.alive) rows.push([e.id, ENEMY_KINDS.indexOf(e.type), round(e.x), round(e.y), round(e.z), angle(e.yaw), Math.max(0.01, round(e.hp / e.maxHp)), AI_STATES.indexOf(e.state)]);
      for (const b of g.bots) if (!b.puppet) rows.push([b.id, crewKind(b.team), round(b.x), round(b.y), round(b.z), angle(b.yaw), b.alive ? Math.max(0.01, round(b.hp / 100)) : 0, 0]);
      if (rows.length) this.client.send({ t: "ai", l: rows.slice(0, 24) });
    }
    this.healClock -= dt;
    const p = g.player;
    if (this.healClock <= 0 && p.alive && (p.hp > this.sent.hp + 1 || p.shield > this.sent.sh + 1)) {
      this.healClock = 0.4;
      this.sent = { hp: p.hp, sh: p.shield };
      this.client.send({ t: "heal", hp: Math.min(100, p.hp), sh: Math.min(150, p.shield) });
    }
  }

  /** The hub is gone for good: carry on alone. */
  goSolo(): void {
    for (const id of [...this.remotes.keys()]) this.drop(id);
    for (const [k, m] of this.mirrors) this.unmirror(k, m);
    if (this.game.player.alive) this.game.player.hp = Math.max(1, this.game.player.hp);
  }

  dispose(): void {
    this.client.close();
    for (const id of [...this.remotes.keys()]) this.drop(id);
    for (const [k, m] of this.mirrors) this.unmirror(k, m);
  }
}

const round4 = (n: number) => Math.round(n * 1e4) / 1e4;
