import * as THREE from "three";
import { FixedLoop, clamp, clamp01, damp, dampAngle, lerp, wrapAngle } from "@demos/core";
import type { Audio } from "../audio/audio.ts";
import { BIOMES, type BiomeId } from "../content/biomes.ts";
import type { EnemyKind } from "../content/enemies.ts";
import { ITEMS, type ItemId } from "../content/items.ts";
import { keyFor } from "../content/keys.ts";
import { RELAYS, RELAY_IDS, type RelayId } from "../content/relays.ts";
import type { Settings } from "../content/settings/index.ts";
import { SPECIES, SPECIES_BY_ID } from "../content/species/index.ts";
import { LOGS, RADIO, RELAY_RADIO, type DialogueOption, type RadioLine } from "../content/story/index.ts";
import { MAX_UPGRADE, WEAPONS, WEAPON_IDS, upgradeCost, type DamageKind, type WeaponId } from "../content/weapons.ts";
import type { NetClient, Welcome } from "../net/client.ts";
import { shared } from "../render/materials.ts";
import { sharedTime } from "../render/sky.ts";
import type { Stage } from "../render/stage.ts";
import { biomeAt, terrainHeight, terrainNormal } from "../world/sample.ts";
import { HALF, SEA_LEVEL, type Landmark } from "../world/types.ts";
import { carry, traction, visibility } from "../world/weather.ts";
import { Bot, type BotEvents } from "./bots.ts";
import { Combat, type P3, type Target } from "./combat.ts";
import { Enemy, type EnemyEvents } from "./enemies/enemy.ts";
import { AttackTokens } from "./enemies/tokens.ts";
import type { Input } from "./input.ts";
import { Netplay } from "./netplay.ts";
import { Npc } from "./npcs.ts";
import { Player } from "./player.ts";
import { rollCrate, type Loot } from "./loot.ts";
import { Canister } from "./props/canister.ts";
import { Crate } from "./props/crate.ts";
import { Pickup } from "./props/pickup.ts";
import { RelayProp } from "./props/relay.ts";
import { TerminalProp } from "./props/terminal.ts";
import { newInventory, type Inventory, type SaveData } from "./save.ts";
import { Vehicle, type DriveInput } from "./vehicles/vehicle.ts";
import { WeaponView } from "./weapons.ts";
import type { Creature } from "./wildlife/creature.ts";
import { Wildlife } from "./wildlife/wildlife.ts";

export type Mode = "story" | "skirmish";

export interface GameEvents {
  radio(lines: readonly RadioLine[]): void;
  toast(text: string, tone?: "loot" | "warn"): void;
  feed(text: string): void;
  banner(title: string, sub: string): void;
  hitmarker(kind: "hit" | "crit" | "kill"): void;
  hurt(angle: number | null, k: number): void;
  dialogue(npc: Npc): void;
  terminal(id: string): void;
  hack(relay: RelayProp): void;
  died(by: string | null): void;
  respawned(): void;
  won(): void;
  /** Asks the app to write an autosave. */
  save(): void;
}

export interface Prompt {
  key: string;
  text: string;
  use: () => void;
}

export interface Objective {
  title: string;
  detail: string;
  marks: { x: number; y: number; z: number; label: string; main: boolean }[];
}

export interface Hold {
  progress: number;
  inside: boolean;
}

const GARRISON_NEAR = 240;
const GARRISON_FAR = 310;
const HOLD_RADIUS = 30;
const CHASE = { rover: [7.6, 2.7], skiff: [6.6, 2.2] } as const;

/** One run on one island: rules, story, spawning, camera, and everything the UI reads. */
export class Game {
  readonly stage: Stage;
  readonly audio: Audio;
  readonly events: GameEvents;
  readonly mode: Mode;
  readonly player: Player;
  readonly inventory: Inventory;
  readonly combat: Combat;
  readonly weapons: WeaponView;
  readonly vehicles: Vehicle[];
  readonly wildlife: Wildlife;
  readonly tokens = new AttackTokens();
  readonly npcs: Npc[];
  readonly crates: Crate[];
  readonly canisters: Canister[];
  readonly relays: RelayProp[];
  readonly terminals: TerminalProp[];
  readonly pickups: Pickup[] = [];
  readonly enemyEvents: EnemyEvents;
  readonly botEvents: BotEvents;
  readonly story = { relays: new Set<RelayId>(), logs: new Set<string>(), flags: new Set<string>(), landmarks: new Set<string>(), alert: 0, kills: 0, waypoint: null as { x: number; z: number } | null };
  readonly cleared = new Map<string, Set<number>>();
  /** Field guide entries, as species-variant. */
  readonly guide = new Set<string>();
  /** The creature being looked at, if any. */
  watching: Creature | null = null;
  enemies: Enemy[] = [];
  bots: Bot[] = [];
  net: Netplay | null = null;
  riding: Vehicle | null = null;
  cockpit = false;
  lampOn = false;
  prompt: Prompt | null = null;
  hold: Hold | null = null;
  playSeconds = 0;
  respawnIn = 0;
  won = false;
  chaos: boolean;
  /** 0..1 combat pressure, drives the music and the HUD. */
  heat = 0;
  biome: BiomeId | null = null;
  tally = { resistance: 0, corsair: 0, aegis: 0 };
  settings: Settings;
  private readonly loop = new FixedLoop();
  private readonly input: Input;
  private readonly prev = new Map<object, { x: number; y: number; z: number }>();
  private readonly spawned = new Set<string>();
  private readonly clearedAt = new Map<string, number>();
  private readonly thunder: { left: number; at: P3; near: boolean; gain: number }[] = [];
  private botPlan = "";
  private respawnTotal = 4;
  private suppressed = 0;
  private hunterNo = 0;
  private pursuit = 45;
  private director = 0;
  private wave = 0;
  private trauma = 0;
  private camDist = 7;
  private lastRideYaw = 0;
  private idleLook = 0;
  private recoilDebt = 0;
  private pitchKick = 0;
  private biomeFor = 0;
  private nextBiome: BiomeId | null = null;
  private saveClock: number;
  private time = 0;
  private disposed = false;

  constructor(o: { stage: Stage; audio: Audio; input: Input; events: GameEvents; settings: Settings; mode: Mode; chaos: boolean; save: SaveData | null }) {
    this.stage = o.stage;
    this.audio = o.audio;
    this.input = o.input;
    this.events = o.events;
    this.settings = o.settings;
    this.saveClock = o.settings.autosave;
    this.mode = o.save?.mode ?? o.mode;
    this.chaos = o.chaos;
    const { stage, audio } = o;
    const w = stage.world;
    const sound = (name: string, p: P3 | null, gain = 1, rate = 1) => audio.play(name, p, gain, rate);
    stage.onStrike = (at, d) => {
      this.thunder.push({ left: d / 343, at: { x: at.x, y: at.y + 60, z: at.z }, near: d < 380, gain: clamp(1.25 - d / 1500, 0.35, 1.2) });
    };
    this.combat = new Combat(stage.collision, stage.fx, {
      sound,
      explosion: (p, r, kind, local) => {
        audio.play(kind === "emp" ? "emp" : "explosion", p, clamp(r / 5, 0.6, 1.6));
        const d = Math.hypot(p.x - stage.camera.position.x, p.y - stage.camera.position.y, p.z - stage.camera.position.z);
        this.shake(clamp01(1 - d / (r * 6)) * 0.8);
        if (local && this.net) this.net.boom(p, r, kind);
      },
      landed: (t, dmg, head, by) => {
        if (!this.isMine(by) || t === (this.player as Target) || t.kind === "canister" || dmg <= 0) return;
        if (t.alive) {
          this.events.hitmarker(head ? "crit" : "hit");
          this.hitSound(head ? "crit" : "hit", 0.7);
        }
      },
    });
    this.player = new Player(w, stage.collision);
    this.combat.rules = this.player.rules = o.settings;
    this.inventory = o.save ? structuredClone(o.save.inventory) : newInventory(o.settings.startKit);
    this.wildlife = new Wildlife(stage, this.player, this.combat, o.settings, { sound, killed: (c, by) => this.creatureDown(c, by) });
    this.weapons = new WeaponView(stage, this.combat, this.player, this.inventory, {
      sound,
      shot: (id, a, b) => this.net?.shot(id, a, b),
      empty: () => this.events.toast("No ammunition for this weapon", "warn"),
      shake: (k) => this.shake(k),
    });
    this.vehicles = w.vehicles.map(
      (s) =>
        new Vehicle(s, stage, this.combat, {
          sound,
          shot: (a, b) => this.riding && this.net?.shot("turret", a, b),
          crash: (v, k) => {
            audio.play("crash", v, k);
            if (v === this.riding) this.shake(k * 0.7);
          },
          wrecked: (v) => {
            if (v !== this.riding) return;
            this.leaveVehicle();
            if (!this.settings.godMode) this.player.hp = Math.max(8, this.player.hp - 35);
            this.player.invulnerable = 0.6;
            this.events.toast("Vehicle destroyed", "warn");
          },
        }),
    );
    this.npcs = w.npcs.map((n) => new Npc(n, stage));
    this.crates = w.crates.map((c) => new Crate(c, stage));
    this.canisters = w.canisters.map((c) => new Canister(c, stage, this.combat));
    this.relays = w.relays.map((r) => new RelayProp(r, stage));
    this.terminals = w.terminals.map((t) => new TerminalProp(t, stage));
    this.enemyEvents = {
      sound,
      bolt: (a, b) => this.net?.bolt(a, b),
      spotted: (e, t) => {
        audio.play("alert", e, 0.8);
        if (t === (this.player as Target)) this.raise(0.04);
      },
      killed: (e, by) => this.enemyDown(e, by),
    };
    this.botEvents = { sound, killed: (b, by, kind) => this.botDown(b, by, kind) };
    this.bindPlayer();
    if (o.save) this.restore(o.save);
    else {
      this.player.place(w.spawn.x, w.spawn.y, w.spawn.z, w.spawn.yaw);
      this.story.landmarks.add("camp");
      stage.sky.time = o.settings.startHour / 24;
      stage.sky.day = 0;
      stage.climate.clock = 0;
      stage.climate.settle();
      this.events.radio(this.mode === "story" ? RADIO.start : RADIO.skirmish);
    }
    this.camDist = 7;
  }

  // ---- Setup and persistence --------------------------------------------

  configure(s: Settings): void {
    this.settings = this.combat.rules = this.player.rules = this.wildlife.settings = s;
    this.saveClock = Math.min(this.saveClock, s.autosave);
  }

  /** Puts the player's own key names into written lines, for example "Press {map}". */
  fill(text: string): string {
    return text.replace(/\{(\w+)\}/g, (all, a: string) => (a in this.settings.keys ? this.key(a as Parameters<typeof keyFor>[1]) : all));
  }

  key(a: Parameters<typeof keyFor>[1]): string {
    return keyFor(this.settings.keys, a);
  }

  goOnline(client: NetClient, welcome: Welcome): void {
    this.net = new Netplay(this, client, welcome);
  }

  private bindPlayer(): void {
    const p = this.player;
    p.onDamage = (dmg, by, kind) => {
      this.hurtBy(by, dmg);
      if (this.net?.online) {
        this.net.hurt(dmg);
        p.hp = Math.max(p.hp, 0.01);
        return;
      }
      if (p.hp <= 0) this.die(by ? this.nameOf(by) : kind === "lava" ? "the mountain" : "the fall");
    };
    p.onEvent = (e, k) => {
      if (e === "step") {
        const wet = p.y < SEA_LEVEL + 0.1 && this.stage.under < 0.3;
        this.audio.play(wet ? "step-water" : this.stage.under > 0.4 ? "step-stone" : this.biome === "city" ? "step-metal" : "step-soil", null, k * 0.5);
        if (k > 0.5) this.combat.noise(p, k > 0.9 ? 20 : 10, "resistance");
      } else if (e === "land") {
        this.audio.play("land", null, k);
        this.shake(k * 0.2);
      } else this.audio.play(e, null, k);
    };
  }

  private nameOf(t: Target): string {
    if (t instanceof Bot || (t.kind === "remote" && "name" in t)) return (t as Bot).name;
    if (t instanceof Enemy) return { drone: "an AEGIS drone", mech: "an AEGIS mech", stalker: "a stalker" }[t.type];
    const c = this.wildlife.list.find((q) => q === (t as object));
    if (c) return `${/^[aeiou]/i.test(c.genome.name) ? "an" : "a"} ${c.genome.name.toLowerCase()}`;
    return t === (this.player as Target) ? "your own blast" : "AEGIS";
  }

  private restore(s: SaveData): void {
    const p = this.player;
    p.place(s.player.x, s.player.y, s.player.z, s.player.yaw);
    p.pitch = s.player.pitch;
    p.hp = s.player.hp;
    p.shield = s.player.shield;
    p.invulnerable = 2;
    const st = this.story;
    s.story.relays.forEach((r) => st.relays.add(r));
    s.story.logs.forEach((r) => st.logs.add(r));
    s.story.flags.forEach((r) => st.flags.add(r));
    s.story.landmarks.forEach((r) => st.landmarks.add(r));
    st.alert = s.story.alert;
    st.kills = s.story.kills;
    st.waypoint = s.story.waypoint;
    this.won = st.relays.has("nexus");
    this.playSeconds = s.playSeconds;
    this.stage.sky.time = s.timeOfDay;
    this.stage.sky.day = s.day ?? 0;
    this.stage.climate.clock = s.weatherClock ?? 0;
    this.stage.climate.settle();
    for (const g of s.guide ?? []) this.guide.add(g);
    for (const c of this.crates) if (s.world.crates.includes(c.site.id)) c.open(this.stage, true);
    for (const c of this.canisters) if (s.world.canisters.includes(c.id)) c.clear();
    for (const t of this.terminals) if (st.logs.has(t.site.id)) t.markRead();
    for (const r of this.relays) if (st.relays.has(r.id)) r.sever();
    for (const [g, slots] of Object.entries(s.world.cleared)) this.cleared.set(g, new Set(slots));
    for (const v of s.vehicles) this.vehicles.find((q) => q.id === v.id)?.place(v.x, v.y, v.z, v.yaw, Math.max(1, v.hp));
    const ride = s.riding ? this.vehicles.find((v) => v.id === s.riding) : undefined;
    if (ride) this.enterVehicle(ride);
  }

  snapshot(): SaveData {
    const p = this.player;
    const s = this.story;
    return {
      v: 1,
      savedAt: Date.now(),
      seed: this.stage.world.seed,
      playSeconds: Math.round(this.playSeconds),
      timeOfDay: this.stage.sky.time,
      day: this.stage.sky.day,
      weatherClock: this.stage.climate.clock,
      guide: [...this.guide],
      mode: this.mode,
      player: { x: p.x, y: p.y, z: p.z, yaw: wrapAngle(p.yaw), pitch: clamp(p.pitch, -1.5, 1.5), hp: clamp(p.hp, 1, 100), shield: clamp(p.shield, 0, 150) },
      inventory: structuredClone(this.inventory),
      story: { relays: [...s.relays], logs: [...s.logs], flags: [...s.flags], landmarks: [...s.landmarks], alert: clamp(s.alert, 0, 5), kills: s.kills, waypoint: s.waypoint },
      world: { crates: this.crates.filter((c) => c.opened).map((c) => c.site.id), canisters: this.canisters.filter((c) => !c.alive).map((c) => c.id), cleared: Object.fromEntries([...this.cleared].map(([k, v]) => [k, [...v]])) },
      vehicles: this.vehicles.filter((v) => v.alive).map((v) => ({ id: v.id, x: v.x, y: v.y, z: v.z, yaw: wrapAngle(v.yaw), hp: Math.max(1, v.hp) })),
      riding: this.riding?.id ?? null,
    };
  }

  // ---- Story -------------------------------------------------------------

  check(conds: readonly string[] | undefined): boolean {
    return (conds ?? []).every((c) => {
      const no = c.startsWith("!");
      const k = no ? c.slice(1) : c;
      let v: boolean;
      if (k.startsWith("@shard")) v = this.inventory.items.shard >= Number(k.slice(6));
      else if (k.startsWith("relay-")) v = this.story.relays.has(k.slice(6) as RelayId);
      else if (k === "won") v = this.won;
      else v = this.story.flags.has(k);
      return v !== no;
    });
  }

  choose(o: DialogueOption): void {
    for (const f of o.set ?? []) {
      if (f === "briefed" && !this.story.flags.has(f)) {
        for (const r of this.stage.world.landmarks) if (["city", "ruins", "cave-sea"].includes(r.id)) this.story.landmarks.add(r.id);
        this.events.radio(RADIO.briefed);
      }
      this.story.flags.add(f);
    }
    for (const [id, n] of Object.entries(o.take ?? {})) this.inventory.items[id as ItemId] = Math.max(0, this.inventory.items[id as ItemId] - n);
    for (const [id, n] of Object.entries(o.give ?? {})) this.grant({ kind: "item", id: id as ItemId, n });
    if (o.weapon) this.grant({ kind: "weapon", id: o.weapon });
    if (o.ammo) {
      for (const w of this.inventory.weapons) this.inventory.ammo[w].reserve = Math.max(this.inventory.ammo[w].reserve, Math.round(WEAPONS[w].maxReserve * 0.6));
      this.events.toast("Ammunition topped up", "loot");
      this.audio.play("pickup", null);
    }
    for (const r of o.reveal ?? []) this.discover(r, true);
  }

  discover(id: string, told = false): void {
    const l = this.stage.world.landmarks.find((q) => q.id === id);
    if (!l || this.story.landmarks.has(id)) return;
    this.story.landmarks.add(id);
    this.events.toast(told ? `Marked on your map: ${l.name}` : `Discovered ${l.name}`);
    this.audio.play("discover", null, 0.8);
  }

  readTerminal(id: string): void {
    const first = !this.story.logs.has(id);
    this.story.logs.add(id);
    this.terminals.find((t) => t.site.id === id)?.markRead();
    const log = LOGS[id];
    if (first && log?.reveals) this.discover(log.reveals, true);
    if (first) this.grant({ kind: "item", id: "shard", n: 1 });
  }

  /** Called when the hacking overlay finishes. */
  hacked(r: RelayProp, ok: boolean): void {
    if (!ok) {
      this.raise(0.5);
      this.audio.play("alarm", r.site, 1);
      this.events.toast("Lockout tripped. AEGIS heard that.", "warn");
      return;
    }
    if (r.id === "nexus") {
      if (this.hold) return;
      this.hold = { progress: 0, inside: true };
      this.wave = 2;
      this.events.radio(RADIO.nexusStart);
      return;
    }
    this.relayCut(r.id, null);
    this.net?.client.send({ t: "relay", id: r.id });
  }

  relayCut(id: RelayId, by: string | null): void {
    if (this.story.relays.has(id)) return;
    const r = this.relays.find((q) => q.id === id)!;
    if (id === "nexus") {
      for (const k of RELAY_IDS) this.story.relays.add(k);
      for (const q of this.relays) q.sever();
      this.finish();
      return;
    }
    this.story.relays.add(id);
    r.sever();
    this.stage.fx.explosion({ x: r.site.x, y: r.site.y + 3, z: r.site.z }, 9, "emp");
    this.audio.play("relay-down", null);
    this.shake(0.5);
    this.events.banner(`${RELAYS[id].name} severed`, by ? `Cut by ${by}` : `${this.story.relays.size} of 4 relays down`);
    this.events.radio(RELAY_RADIO[id]);
    if (this.story.relays.size === 3) this.events.radio(RADIO.threeDown);
    this.story.alert = Math.max(this.story.alert, this.story.relays.size + 0.4);
    this.pursuit = 14;
    this.saveSoon();
  }

  private finish(): void {
    this.hold = null;
    this.won = true;
    this.story.relays.add("nexus");
    this.story.alert = 0;
    this.audio.play("relay-down", null);
    this.shake(1);
    const n = this.relays.find((q) => q.id === "nexus")!;
    this.stage.fx.explosion({ x: n.site.x, y: n.site.y + 5, z: n.site.z }, 16, "emp");
    for (const e of [...this.enemies]) if (!e.puppet) e.hit(9999, null, "blast", e);
    this.events.radio(RELAY_RADIO.nexus);
    this.events.won();
    this.saveSoon();
  }

  raise(k: number): void {
    if (!this.won) this.story.alert = Math.min(5, this.story.alert + k * this.settings.alertGain);
  }

  objective(): Objective {
    const w = this.stage.world;
    const marks: Objective["marks"] = [];
    const at = (p: P3, label: string, main: boolean) => marks.push({ x: p.x, y: p.y + 2, z: p.z, label, main });
    const s = this.story;
    if (s.waypoint) marks.push({ x: s.waypoint.x, y: terrainHeight(w.height, s.waypoint.x, s.waypoint.z) + 2, z: s.waypoint.z, label: "Waypoint", main: false });
    if (this.mode === "skirmish") return { title: "Live skirmish", detail: `Resistance ${this.tally.resistance}  Corsairs ${this.tally.corsair}  AEGIS ${this.tally.aegis}`, marks };
    if (this.won) return { title: "AEGIS is silent", detail: "The island is yours. Roam, or start a new one.", marks };
    if (!s.flags.has("briefed") && s.relays.size === 0) {
      at(this.npcs.find((n) => n.id === "okafor")!, "Okafor", true);
      return { title: "Find Commander Okafor", detail: "She is at the table by the fire.", marks };
    }
    const nexus = this.relays.find((r) => r.id === "nexus")!;
    if (this.hold) {
      at(nexus.site, "Nexus", true);
      return { title: "Hold the nexus", detail: this.hold.inside ? "Stay inside the ring." : "Get back inside the ring.", marks };
    }
    if (s.relays.size >= 3) {
      at(nexus.panel, "Nexus", true);
      return { title: "Shut down the nexus", detail: "Drive to the crater rim and cross the causeway.", marks };
    }
    const open = this.relays.filter((r) => r.id !== "nexus" && !r.severed);
    const near = open.reduce((a, b) => (this.flat(a.site) < this.flat(b.site) ? a : b));
    for (const r of open) if (r !== near) at(r.panel, RELAYS[r.id].name, false);
    if (near.id === "caves" && this.inventory.items.keycard === 0) {
      at(this.npcs.find((n) => n.id === "wick")!, "Wick", true);
      return { title: "Get into Vault Kestrel", detail: "The relay cage takes a keycard. Wick has one.", marks };
    }
    at(near.panel, RELAYS[near.id].name, true);
    return { title: `Sever the ${RELAYS[near.id].name}`, detail: `${s.relays.size} of 3 outer relays down`, marks };
  }

  // ---- Inventory ---------------------------------------------------------

  grant(l: Loot): void {
    const inv = this.inventory;
    this.audio.play("pickup", null);
    if (l.kind === "weapon") {
      if (inv.weapons.includes(l.id)) {
        this.grant({ kind: "ammo", id: l.id, n: WEAPONS[l.id].mag * 2 });
        return;
      }
      inv.weapons.push(l.id);
      inv.weapons.sort((a, b) => WEAPON_IDS.indexOf(a) - WEAPON_IDS.indexOf(b));
      this.weapons.equip(l.id);
      this.events.toast(`${WEAPONS[l.id].name} acquired`, "loot");
      return;
    }
    if (l.kind === "ammo") {
      const a = inv.ammo[l.id];
      const n = Math.min(l.n, WEAPONS[l.id].maxReserve - a.reserve);
      a.reserve += n;
      if (n > 0) this.events.toast(`${n} ${WEAPONS[l.id].name.split(" ")[0]} rounds`, "loot");
      return;
    }
    const n = Math.min(l.n, ITEMS[l.id].max - inv.items[l.id]);
    inv.items[l.id] += n;
    this.events.toast(n > 0 ? `${ITEMS[l.id].name}${n > 1 ? ` x${n}` : ""}` : `${ITEMS[l.id].name}: pack is full`, n > 0 ? "loot" : "warn");
  }

  /** Uses one of an item. Returns false when there was no point. */
  useItem(id: ItemId): boolean {
    const p = this.player;
    const inv = this.inventory;
    if (!p.alive || inv.items[id] <= 0) {
      if (ITEMS[id].use) this.events.toast(`No ${ITEMS[id].name.toLowerCase()}s left`, "warn");
      return false;
    }
    if (id === "med") {
      if (p.hp + p.healing >= 99.5) {
        this.events.toast("Health is already full");
        return false;
      }
      p.healing = this.settings.medHeal;
      this.audio.play("med", null);
    } else if (id === "cell") {
      const v = this.riding;
      if (v && v.hp < v.def.hp) v.hp = Math.min(v.def.hp, v.hp + v.def.hp * 0.6);
      else if (p.shield < p.maxShield) p.shield = p.maxShield;
      else {
        this.events.toast("Shield is already full");
        return false;
      }
      this.audio.play("shield", null);
    } else if (id === "emp") {
      if (this.riding) return false;
      const d = this.stage.camera.getWorldDirection(new THREE.Vector3());
      const m = this.stage.camera.position;
      this.combat.launch({ x: m.x + d.x * 0.6, y: m.y + d.y * 0.6 - 0.1, z: m.z + d.z * 0.6, vx: d.x * 21 + p.vx * 0.5, vy: d.y * 21 + 3.4, vz: d.z * 21 + p.vz * 0.5, gravity: 17, size: 0.14, color: 0x8ff5ee, dmg: 12 * this.settings.playerDamage, splash: 14, by: p, team: p.team, kind: "emp", bounce: true, fuse: 1.7, trail: true });
      this.audio.play("throw", null);
    } else return false;
    inv.items[id]--;
    return true;
  }

  upgrade(id: WeaponId): boolean {
    const lv = this.inventory.upgrades[id];
    const cost = upgradeCost(lv);
    if (lv >= MAX_UPGRADE || this.inventory.items.shard < cost) return false;
    this.inventory.items.shard -= cost;
    this.inventory.upgrades[id]++;
    this.audio.play("shield", null);
    return true;
  }

  // ---- Damage and death --------------------------------------------------

  private isMine(by: Target | null): boolean {
    return !!by && (by === (this.player as Target) || by === (this.riding as Target | null));
  }

  hurtBy(by: P3 | null, dmg: number): void {
    const p = this.player;
    this.stage.hurt = Math.min(1, this.stage.hurt + (dmg / 45) * this.settings.hurtEffect);
    this.shake(clamp(dmg / 60, 0.05, 0.4));
    this.audio.play(p.shield > 0 ? "hurt-shield" : "hurt", null, clamp(dmg / 20, 0.4, 1));
    this.events.hurt(by && by !== (p as P3) ? wrapAngle(Math.atan2(-(by.x - p.x), -(by.z - p.z)) - p.yaw) : null, clamp01(dmg / 30));
  }

  die(by: string | null): void {
    const p = this.player;
    if (!p.alive) return;
    p.alive = false;
    p.hp = 0;
    if (this.riding) this.leaveVehicle();
    this.respawnIn = this.respawnTotal = this.settings.respawnDelay;
    this.audio.play("death", null);
    if (this.hold) {
      this.hold = null;
      this.events.toast("Shutdown aborted", "warn");
    }
    if (this.chaos && !this.net) this.events.feed(`${by ?? "AEGIS"}  >  you`);
    this.events.died(by);
  }

  private respawn(): void {
    const p = this.player;
    const w = this.stage.world;
    // Whoever is closest drags you home.
    const near = this.won || this.mode === "skirmish" ? null : this.npcs.reduce((a, b) => (this.flat(a) < this.flat(b) ? a : b));
    if (near && near.id !== "okafor") {
      const a = near.id === "sable" ? 1.2 : 0.4;
      p.place(near.x + Math.cos(a) * 2.4, near.y + 1, near.z + Math.sin(a) * 2.4, Math.atan2(Math.cos(a), Math.sin(a)));
      this.stage.collision.resolve(p, 0.4, 1.8);
    } else if (this.mode === "skirmish") {
      const l = w.landmarks[Math.floor(Math.random() * w.landmarks.length)]!;
      const open = this.openGround(l, 10, 30) ?? w.spawn;
      p.place(open.x, open.y + 1, open.z, Math.random() * 6.28);
    } else p.place(w.spawn.x, w.spawn.y, w.spawn.z, w.spawn.yaw);
    p.alive = true;
    p.hp = 100;
    p.shield = 50;
    p.healing = 0;
    p.pitch = 0;
    p.invulnerable = 3;
    this.stage.hurt = 0;
    this.story.alert = Math.max(this.story.relays.size, this.story.alert - 1);
    this.pursuit = Math.max(this.pursuit, 40);
    for (const e of [...this.enemies]) if (!e.puppet && e.hunter && this.flat(e) > 90) this.dropEnemy(e);
    if (this.inventory.ammo.rifle.reserve < 72) this.inventory.ammo.rifle.reserve = 72;
    this.net?.client.send({ t: "respawn", p: [p.x, p.y, p.z] });
    this.events.respawned();
  }

  private enemyDown(e: Enemy, by: Target | null): void {
    this.net?.died(e, ["drone", "mech", "stalker"].indexOf(e.type));
    this.markDead(e.id);
    this.audio.play("explosion", e, e.type === "mech" ? 1.3 : 0.7);
    if (by?.team === "corsair") this.tally.corsair++;
    else if (by) this.tally.resistance++;
    if (this.isMine(by)) {
      this.story.kills++;
      this.events.hitmarker("kill");
      this.hitSound("kill", 0.8);
      this.raise(e.type === "mech" ? 0.18 : 0.07);
      if (this.story.kills === 1 && this.mode === "story") this.events.radio(RADIO.firstBlood);
    }
    const drop = (l: Loot) => this.pickups.push(new Pickup(l, e.x + (Math.random() - 0.5) * 1.6, e.y + 0.8, e.z + (Math.random() - 0.5) * 1.6, this.stage));
    if (Math.random() < e.def.drops.shardChance * this.settings.itemDrops) drop({ kind: "item", id: "shard", n: e.type === "mech" ? 2 : 1 });
    if (Math.random() < 0.42 * this.settings.ammoDrops) {
      const w = this.inventory.weapons[Math.floor(Math.random() * this.inventory.weapons.length)]!;
      drop({ kind: "ammo", id: w, n: Math.max(2, Math.round(WEAPONS[w].mag * 0.7)) });
    }
    if (Math.random() < (e.type === "mech" ? 0.6 : 0.1) * this.settings.itemDrops) drop({ kind: "item", id: Math.random() < 0.6 ? "med" : "cell", n: 1 });
  }

  private botDown(b: Bot, by: Target | null, kind: DamageKind): void {
    this.audio.play("bot-down", b);
    if (by instanceof Bot) by.kills++;
    if (by?.team === "corsair") this.tally.corsair++;
    else if (by?.team === "aegis") this.tally.aegis++;
    else if (by) this.tally.resistance++;
    const who = !by ? (kind === "blast" ? "Bad luck" : "The island") : this.isMine(by) ? "You" : by.kind === "enemy" ? "AEGIS" : this.nameOf(by);
    this.events.feed(`${who}  >  ${b.name}`);
    if (this.isMine(by)) {
      this.story.kills++;
      this.events.hitmarker("kill");
      this.hitSound("kill", 0.8);
      if (b.team === "resistance") this.events.toast("That was one of ours", "warn");
    }
    if (b.team === "corsair" && Math.random() < 0.6 * this.settings.itemDrops) this.pickups.push(new Pickup(Math.random() < 0.35 ? { kind: "item", id: Math.random() < 0.5 ? "med" : "emp", n: 1 } : { kind: "ammo", id: "rifle", n: 30 }, b.x, b.y + 1, b.z, this.stage));
  }

  private creatureDown(c: Creature, by: Target | null): void {
    if (this.watching === c) this.watching = null;
    if (!this.isMine(by)) return;
    this.events.hitmarker("kill");
    this.hitSound("kill", 0.5);
    if (!this.settings.creatureDrops) return;
    const big = c.species.hp > 60;
    const put = (l: Loot) => this.pickups.push(new Pickup(l, c.x, c.y + 0.7, c.z, this.stage));
    const k = this.settings.itemDrops;
    if (Math.random() < (big ? 0.35 : 0.07) * (c.genome.rare ? 3 : 1) * k) put({ kind: "item", id: "shard", n: 1 });
    else if (big && Math.random() < 0.3 * k) put({ kind: "item", id: "med", n: 1 });
  }

  /** Puts what is in view into the field guide once it has been watched for a moment. */
  private observe(): void {
    const seen = this.player.alive ? this.wildlife.inView(this.settings.guideRange) : null;
    const steady = seen === this.watching;
    this.watching = seen;
    if (!seen || !steady || this.guide.has(seen.genome.key)) return;
    const { species: s, genome: g } = seen;
    const known = [...this.guide].some((k) => k.startsWith(`${s.id}-`));
    this.guide.add(g.key);
    if (known) {
      this.events.toast(`New variant: ${g.name}`);
      return;
    }
    this.audio.play("discover", null, 0.7);
    this.events.toast(`Field guide: ${s.name}. ${this.speciesSeen} of ${SPECIES.length} species`, "loot");
    this.grant({ kind: "item", id: "shard", n: 1 });
  }

  get speciesSeen(): number {
    return new Set([...this.guide].map((k) => k.replace(/-\d+$/, "")).filter((k) => SPECIES_BY_ID.has(k))).size;
  }

  markDead(id: string): void {
    const m = /^(.+)-u(\d+)$/.exec(id);
    if (!m) return;
    const set = this.cleared.get(m[1]!) ?? new Set<number>();
    set.add(Number(m[2]));
    this.cleared.set(m[1]!, set);
    this.clearedAt.set(m[1]!, this.playSeconds);
  }

  dropEnemy(e: Enemy): void {
    e.remove();
    this.enemies = this.enemies.filter((q) => q !== e);
  }

  dropBot(b: Bot): void {
    b.dispose();
    this.bots = this.bots.filter((q) => q !== b);
  }

  shake(k: number): void {
    if (this.settings.cameraShake > 0) this.trauma = Math.min(1, this.trauma + k);
  }

  private hitSound(name: "hit" | "crit" | "kill", gain: number): void {
    if (this.settings.hitSounds) this.audio.play(name, null, gain);
  }

  private flat(p: { x: number; z: number }): number {
    return Math.hypot(p.x - this.player.x, p.z - this.player.z);
  }

  private saveSoon(): void {
    this.saveClock = Math.min(this.saveClock, 1);
  }

  // ---- Vehicles ----------------------------------------------------------

  enterVehicle(v: Vehicle): void {
    if (!v.alive || (v.driver && v.driver !== (this.player as Target))) return;
    this.riding = v;
    this.cockpit = this.cockpit || this.settings.startCockpit;
    v.driver = this.player;
    v.team = "resistance";
    v.remote = false;
    v.lights = this.lampOn;
    this.lastRideYaw = v.yaw;
    this.player.yaw = v.yaw;
    this.player.pitch = -0.1;
    this.camDist = 3;
    this.audio.play("mount", null);
    this.net?.seat(v, true);
  }

  leaveVehicle(): void {
    const v = this.riding;
    if (!v) return;
    this.riding = null;
    v.driver = null;
    v.team = "neutral";
    this.net?.seat(v, false);
    const p = this.player;
    const c = this.stage.collision;
    for (const [side, back] of [[-2, 0], [2, 0], [0, 3.4], [0, -3.4], [-3, 3]] as const) {
      const x = v.x + Math.cos(v.yaw) * side + Math.sin(v.yaw) * back;
      const z = v.z - Math.sin(v.yaw) * side + Math.cos(v.yaw) * back;
      if (side !== -3 && !c.lineOfSight(v.x, v.y + 1.2, v.z, x, v.y + 1.2, z)) continue;
      p.place(x, v.y + 0.4, z, p.yaw);
      break;
    }
    p.vx = v.vx * 0.5;
    p.vz = v.vz * 0.5;
    this.audio.play("mount", null);
  }

  private drive(dt: number, control: boolean): void {
    const v = this.riding!;
    const i = this.input;
    const d = this.stage.camera.getWorldDirection(new THREE.Vector3());
    const cmd: DriveInput = control
      ? { throttle: (i.held("forward") ? 1 : 0) - (i.held("back") ? 1 : 0), steer: (i.held("right") ? 1 : 0) - (i.held("left") ? 1 : 0), handbrake: i.held("jump"), boost: i.held("sprint"), fire: i.fire, aim: d }
      : { throttle: 0, steer: 0, handbrake: false, boost: false, fire: false, aim: d };
    v.step(dt, cmd);
    if (this.riding !== v) return;
    v.ram(this.combat.targets, (t, dmg) => {
      t.hit(dmg * this.settings.playerDamage, this.player, "ram", { x: t.x, y: t.y + 0.8, z: t.z });
      if (t.alive) this.events.hitmarker("hit");
      this.audio.play("crash", t, 0.8);
      this.shake(0.3);
    });
    const p = this.player;
    const s = v.seat(new THREE.Vector3());
    p.x = s.x;
    p.y = s.y - 1.15;
    p.z = s.z;
    p.vx = v.vx;
    p.vy = v.vy;
    p.vz = v.vz;
    p.invulnerable = Math.max(p.invulnerable, 0.1);
    p.sinceHit += dt;
    p.recover(dt);
    // The view turns with the hull, then drifts back behind it when the mouse rests.
    p.yaw += wrapAngle(v.yaw - this.lastRideYaw);
    this.lastRideYaw = v.yaw;
    this.idleLook += dt;
    const wait = this.settings.driveCentre;
    if (wait > 0 && this.idleLook > wait && !i.fire && v.speed > 4) {
      p.yaw = dampAngle(p.yaw, v.forwardSpeed < -2 && !this.cockpit ? v.yaw + Math.PI : v.yaw, 2.2, dt);
      p.pitch = damp(p.pitch, this.cockpit ? 0 : -0.12, 2, dt);
    }
  }

  // ---- Interaction -------------------------------------------------------

  private findPrompt(): Prompt | null {
    const p = this.player;
    const key = this.key("interact");
    if (this.riding) return this.riding.speed < 9 ? { key, text: `Leave ${this.riding.def.name}`, use: () => this.leaveVehicle() } : null;
    const look = { x: -Math.sin(p.yaw), z: -Math.cos(p.yaw) };
    let best: Prompt | null = null;
    let score = 1e9;
    const offer = (x: number, y: number, z: number, reach: number, make: () => Prompt | null) => {
      const dx = x - p.x;
      const dz = z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > reach || Math.abs(y - p.y) > 2.6) return;
      const facing = d < 0.8 ? 1 : (dx * look.x + dz * look.z) / d;
      if (facing < 0.35) return;
      const s = d * (1.6 - facing);
      if (s >= score) return;
      const q = make();
      if (!q) return;
      score = s;
      best = q;
    };
    for (const n of this.npcs) offer(n.x, n.y, n.z, 3.2, () => ({ key, text: `Talk to ${n.def.name}`, use: () => this.events.dialogue(n) }));
    for (const t of this.terminals) offer(t.site.x, t.site.y, t.site.z, 2.6, () => ({ key, text: t.read ? "Read terminal again" : "Read terminal", use: () => this.events.terminal(t.site.id) }));
    for (const c of this.crates) if (!c.opened) offer(c.site.x, c.site.y, c.site.z, 2.6, () => ({ key, text: ["", "Open supply crate", "Open armoured crate", "Open vault cache"][c.site.tier]!, use: () => this.openCrate(c) }));
    for (const r of this.relays) {
      if (r.severed || (r.id === "nexus" && this.hold)) continue;
      const q = r.panel;
      offer(q.x, q.y, q.z, 3, () => {
        if (r.id === "caves" && this.inventory.items.keycard === 0) return { key: "", text: "Cage locked. Needs the Kestrel keycard", use: () => this.audio.play("denied", null) };
        if (r.id === "nexus" && this.story.relays.size < 3) return { key: "", text: `Locked until ${3 - this.story.relays.size} more relay${this.story.relays.size === 2 ? " is" : "s are"} severed`, use: () => this.audio.play("denied", null) };
        return { key, text: `Hack the ${RELAYS[r.id].name}`, use: () => this.events.hack(r) };
      });
    }
    for (const v of this.vehicles) if (v.alive && !v.driver && !v.remote) offer(v.x, v.y, v.z, 4.2, () => ({ key, text: `Drive ${v.def.name}`, use: () => this.enterVehicle(v) }));
    return best;
  }

  private openCrate(c: Crate): void {
    c.open(this.stage);
    this.audio.play("crate", c.site);
    rollCrate(this.stage.world.seed, c.site).forEach((l, i) => {
      const a = c.site.yaw + i * 1.7;
      this.pickups.push(new Pickup(l, c.site.x + Math.cos(a) * 0.4, c.site.y + 0.9, c.site.z + Math.sin(a) * 0.4, this.stage));
    });
    this.saveSoon();
  }

  // ---- Director ----------------------------------------------------------

  /** Finds dry, open, reachable ground around a point. */
  private openGround(c: { x: number; z: number }, near: number, far: number): P3 | null {
    const w = this.stage.world;
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * 6.28;
      const r = lerp(near, far, Math.random());
      const x = c.x + Math.cos(a) * r;
      const z = c.z + Math.sin(a) * r;
      if (Math.abs(x) > HALF - 60 || Math.abs(z) > HALF - 60) continue;
      const y = terrainHeight(w.height, x, z);
      if (y < SEA_LEVEL + 0.6 || terrainNormal(w.height, x, z).y < 0.82) continue;
      const v = w.volcano;
      if (Math.hypot(x - v.x, z - v.z) < v.rim + 6 || this.player.lavaAt(x, z) > 0.2) continue;
      if (this.stage.collision.groundAt(x, z, y + 1, 1.5) > y + 1) continue;
      return { x, y, z };
    }
    return null;
  }

  private hunter(type: EnemyKind, at: P3): void {
    const n = this.hunterNo++;
    const e = new Enemy({ id: `h-${this.net ? this.net.client.id.slice(1, 5) : "x"}-${n}`, type, x: at.x, y: at.y, z: at.z, radius: 6, garrison: null, slot: n % 12 }, this.stage, this.combat, this.tokens, this.enemyEvents);
    e.hunter = true;
    e.awareness = 1;
    e.target = this.player;
    e.memory = { x: this.player.x, y: this.player.y, z: this.player.z };
    e.enter("chase");
    this.enemies.push(e);
  }

  private direct(dt: number): void {
    const p = this.player;
    const w = this.stage.world;
    for (const g of w.garrisons) {
      const d = this.flat(g);
      if (this.won || d > GARRISON_FAR) {
        if (this.spawned.delete(g.id)) for (const e of [...this.enemies]) if (e.garrison === g.id) this.dropEnemy(e);
        continue;
      }
      if (d > GARRISON_NEAR || this.spawned.has(g.id) || this.net?.owns(g.id)) continue;
      const back = this.settings.garrisonReturn * 60;
      if (back > 0 && this.cleared.has(g.id)) {
        // Posts cleared before this session count from when it was loaded.
        const since = this.clearedAt.get(g.id) ?? 0;
        if (!this.clearedAt.has(g.id)) this.clearedAt.set(g.id, this.playSeconds);
        else if (this.playSeconds - since > back) this.cleared.delete(g.id);
      }
      const dead = this.cleared.get(g.id);
      this.spawned.add(g.id);
      g.units.forEach((type, slot) => {
        if (!dead?.has(slot)) this.enemies.push(new Enemy({ id: `${g.id}-u${slot}`, type, x: g.x, y: g.y, z: g.z, radius: g.radius, garrison: g.id, slot }, this.stage, this.combat, this.tokens, this.enemyEvents));
      });
    }
    for (const e of [...this.enemies]) if (e.hunter && this.flat(e) > 260) this.dropEnemy(e);

    const floor = this.won ? 0 : Math.min(3, this.story.relays.size);
    if (this.heat < 0.1) this.story.alert = Math.max(floor, this.story.alert - dt * 0.012 * this.settings.alertDecay);
    this.tokens.limit = this.settings.attackers + Math.floor(this.story.alert / 2);

    const active = this.enemies.length + (this.net?.mirrors.size ?? 0);
    if (this.hold) {
      this.holdNexus(dt, active);
      return;
    }
    const level = Math.max(this.story.alert, this.mode === "skirmish" ? 1.6 : 0);
    const camp = w.landmarks.find((l) => l.id === "camp") as Landmark;
    if (this.won || level < 1 || !p.alive || this.stage.under > 0.3 || this.flat(camp) < 75) return;
    this.pursuit -= dt * this.settings.pursuit;
    if (this.pursuit > 0 || active >= this.settings.enemyCap - 2) return;
    this.pursuit = lerp(95, 38, clamp01((level - 1) / 4)) * (0.85 + Math.random() * 0.3);
    const at = this.openGround(p, 70, 110);
    if (!at) return;
    const squad: EnemyKind[] = level >= 4 ? ["mech", "stalker", "drone", "drone"] : level >= 3 ? ["mech", "drone", "stalker"] : level >= 2 ? ["stalker", "drone", "drone"] : ["drone", "drone"];
    squad.forEach((k, i) => this.hunter(k, { x: at.x + (i % 2) * 3, y: at.y, z: at.z + i * 2 }));
    this.audio.play("alarm", at, 0.8);
    if (this.mode === "story") this.events.radio([RADIO.pursuit[this.hunterNo % RADIO.pursuit.length]!]);
    else this.events.toast("AEGIS pursuit squad inbound", "warn");
  }

  private holdNexus(dt: number, active: number): void {
    const h = this.hold!;
    const n = this.relays.find((r) => r.id === "nexus")!;
    const before = h.progress;
    h.inside = this.flat(n.site) < HOLD_RADIUS && Math.abs(this.player.y - n.site.y) < 14;
    h.progress = clamp01(h.progress + (h.inside ? dt / this.settings.holdSeconds : -dt / 45));
    n.overload = h.progress;
    if (before < 0.5 && h.progress >= 0.5) this.events.radio(RADIO.nexusHalf);
    this.wave -= dt;
    if (this.wave <= 0 && active < Math.max(2, this.settings.enemyCap - 4)) {
      this.wave = lerp(15, 9, h.progress);
      const k = h.progress;
      const squad: EnemyKind[] = k > 0.6 ? ["mech", "drone", "stalker"] : k > 0.25 ? ["drone", "drone", "stalker"] : ["drone", "stalker"];
      squad.forEach((type, i) => {
        const a = Math.random() * 6.28 + i;
        const r = type === "drone" ? 34 : 17;
        const x = n.site.x + Math.cos(a) * r;
        const z = n.site.z + Math.sin(a) * r;
        this.stage.fx.explosion({ x, y: n.site.y + 1, z }, 2, "emp");
        this.hunter(type, { x, y: n.site.y + 0.5, z });
      });
      this.audio.play("alarm", n.site);
    }
    if (h.progress >= 1) {
      this.net?.client.send({ t: "relay", id: "nexus" });
      this.relayCut("nexus", null);
    }
  }

  private runBots(dt: number): void {
    const want = this.chaos && (this.net?.host ?? true);
    const [allies, corsairs] = [this.settings.allyBots, this.settings.corsairBots];
    const plan = want ? `${allies}:${corsairs}` : "";
    if (plan !== this.botPlan) {
      this.botPlan = plan;
      for (const b of [...this.bots]) this.dropBot(b);
    }
    if (want && this.bots.length === 0) {
      for (let i = 0; i < allies + corsairs; i++) {
        const b = new Bot(i, i < allies ? "resistance" : "corsair", this.stage, this.combat, this.botEvents);
        this.placeBot(b);
        this.bots.push(b);
      }
    }
    for (const b of this.bots) {
      if (!b.alive) {
        b.respawnIn -= dt;
        if (b.respawnIn <= 0) this.placeBot(b);
      } else if (this.flat(b) > 230 && !b.vehicle) this.placeBot(b);
      b.step(dt, this.vehicles);
    }
  }

  private placeBot(b: Bot): void {
    const p = this.player;
    const a = b.team === "resistance" ? this.openGround(p, 14, 40) : this.openGround(p, 55, 110);
    const q = a ?? this.stage.world.spawn;
    b.spawn(q.x, q.z);
  }

  // ---- Loop --------------------------------------------------------------

  /** `control` is false while a menu has the mouse. */
  tick(dt: number, control: boolean): void {
    this.time += dt;
    this.playSeconds += dt;
    const p = this.player;
    for (const o of [p, ...this.vehicles]) {
      const q = this.prev.get(o);
      if (q) Object.assign(q, { x: o.x, y: o.y, z: o.z });
      else this.prev.set(o, { x: o.x, y: o.y, z: o.z });
    }
    this.suppressed = Math.max(0, this.suppressed - dt);
    const t: Target[] = [];
    if (p.alive) t.push(p);
    for (const v of this.vehicles) if (v.alive) t.push(v);
    for (const e of this.enemies) if (e.alive) t.push(e);
    for (const b of this.bots) if (b.alive) t.push(b);
    for (const c of this.canisters) if (c.alive) t.push(c);
    for (const c of this.wildlife.list) if (c.alive) t.push(c);
    if (this.net) {
      for (const r of this.net.remotes.values()) if (r.alive) t.push(r);
      for (const m of this.net.mirrors.values()) if (m.unit.alive) t.push(m.unit);
    }
    this.combat.targets = t;
    this.weather(dt);

    const i = this.input;
    if (p.alive) {
      if (this.riding) this.drive(dt, control);
      else {
        p.step(dt, control ? { x: (i.held("right") ? 1 : 0) - (i.held("left") ? 1 : 0), z: (i.held("back") ? 1 : 0) - (i.held("forward") ? 1 : 0), sprint: i.held("sprint"), crouch: i.held("crouch"), jump: i.take("jump"), aim: i.aim } : { x: 0, z: 0, sprint: false, crouch: p.crouching, jump: false, aim: false });
        if (!p.swimming) this.weapons.step(dt, control && i.fire && this.suppressed <= 0, control && i.aim);
      }
    } else {
      this.respawnIn -= dt;
      if (this.respawnIn <= 0) this.respawn();
    }
    for (const v of this.vehicles) if (v !== this.riding && !(v.driver instanceof Bot && v.alive)) v.step(dt, null);
    for (const e of this.enemies) e.step(dt, this.story.alert);
    this.runBots(dt);
    this.wildlife.riding = !!this.riding;
    this.wildlife.step(dt);
    this.net?.step(dt);
    this.combat.update(dt);
    for (const c of this.canisters) c.update(dt);
    if (this.enemies.some((e) => !e.alive)) this.enemies = this.enemies.filter((e) => e.alive);
    for (let k = this.pickups.length - 1; k >= 0; k--) {
      const q = this.pickups[k]!;
      const got = q.update(dt, this.stage, p);
      if (got) this.grant(q.loot);
      if (got || q.age > 180) {
        q.dispose();
        this.pickups.splice(k, 1);
      }
    }
    this.director -= dt;
    if (this.director <= 0) {
      this.director = 0.25;
      this.direct(0.25);
      this.survey();
    }
    this.saveClock -= dt;
    if (this.saveClock <= 0 && p.alive && !this.net) {
      this.saveClock = this.settings.autosave;
      this.events.save();
    }
  }

  private weather(dt: number): void {
    const s = this.stage;
    const [w, out] = [s.climate.now, 1 - s.under];
    const c = this.combat;
    const on = this.settings.weatherPlay;
    c.carry = on ? lerp(1, carry(w), out) : 1;
    c.sight = on ? lerp(1, visibility(w), out) : 1;
    c.grip = on ? lerp(1, traction(s.climate.wet), out) : 1;
    for (let i = this.thunder.length - 1; i >= 0; i--) {
      const q = this.thunder[i]!;
      if ((q.left -= dt) > 0) continue;
      this.thunder.splice(i, 1);
      this.audio.play(q.near ? "thunder-near" : "thunder-far", q.at, q.gain * lerp(1, 0.25, s.under), 0.85 + Math.random() * 0.3);
      if (q.near && s.under < 0.5) {
        this.wildlife.startle(this.player, 60);
        this.shake(0.12);
      }
    }
  }

  /** Slow checks: discoveries, biome banner, combat pressure. */
  private survey(): void {
    const p = this.player;
    const w = this.stage.world;
    for (const l of w.landmarks) if (!this.story.landmarks.has(l.id) && this.flat(l) < l.radius && Math.abs(l.y - p.y) < 25) this.discover(l.id);
    const now: BiomeId = this.stage.collision.inCave(p.x, p.y + 0.8, p.z) ? "caves" : biomeAt(w, p.x, p.z) === "caves" ? "coast" : biomeAt(w, p.x, p.z);
    if (now !== this.nextBiome) {
      this.nextBiome = now;
      this.biomeFor = 0;
    } else this.biomeFor += 0.25;
    if (now !== this.biome && this.biomeFor >= (this.biome ? 1.5 : 0)) {
      this.biome = now;
      const sub = { city: "AEGIS holds every street", volcano: "Watch the bright cracks", rainforest: "They hunt by sound here", caves: `Press ${this.key("lights")} for light`, coast: "Resistance ground" }[now];
      this.events.banner(BIOMES[now].name, sub);
    }
    let n = 0;
    const count = (e: Enemy) => {
      if (this.flat(e) < 90 && e.state !== "patrol" && e.state !== "suspicious") n += e.type === "mech" ? 0.6 : 0.34;
    };
    this.enemies.forEach(count);
    this.net?.mirrors.forEach((m) => m.unit instanceof Enemy && count(m.unit));
    if (this.bots.some((b) => b.alive && b.team === "corsair" && b.state === "fight" && this.flat(b) < 60)) n += 0.5;
    for (const c of this.wildlife.list) if (c.alive && c.mood === "attack" && c.prey === (p as Target) && this.flat(c) < 40) n += 0.22;
    this.heat = this.hold ? 1 : clamp01(n);
    this.observe();
  }

  private keys(): void {
    const i = this.input;
    const p = this.player;
    if (!p.alive) return;
    if (i.take("interact")) this.prompt?.use();
    if (i.take("vehicle")) {
      if (this.riding) this.leaveVehicle();
      else {
        const v = this.vehicles.filter((q) => q.alive && !q.driver && !q.remote && this.flat(q) < 5.5 && Math.abs(q.y - p.y) < 3).sort((a, b) => this.flat(a) - this.flat(b))[0];
        if (v) this.enterVehicle(v);
      }
    }
    if (i.take("lights")) {
      this.lampOn = !this.lampOn;
      if (this.riding) this.riding.lights = this.lampOn;
      this.audio.play("click", null);
    }
    if (i.take("camera") && this.riding) this.cockpit = !this.cockpit;
    if (i.take("med")) {
      if (this.riding) {
        this.audio.play(this.riding.type === "rover" ? "horn" : "horn-high", this.riding);
        this.combat.noise(this.riding, 70, "resistance");
      } else this.useItem("med");
    }
    if (i.take("emp")) this.useItem("emp");
    if (this.riding) return;
    if (i.take("reload")) this.weapons.reload();
    WEAPON_IDS.forEach((w, k) => {
      if (i.take(`w${k + 1}` as "w1")) this.weapons.equip(w);
    });
    const wheel = i.takeWheel();
    if (wheel) this.weapons.cycle(wheel);
  }

  /** One rendered frame. */
  frame(dt: number, control: boolean, paused: boolean): void {
    if (this.disposed) return;
    const i = this.input;
    const p = this.player;
    const look = i.takeLook(dt);
    if (control) {
      const o = this.settings;
      const s = ((0.0021 * o.sensitivity) / (this.riding ? 1 : this.weapons.zoom)) * (this.riding ? o.driveSensitivity : lerp(1, o.aimSensitivity, this.weapons.aim)) * (o.aimHelp > 0 && !this.riding ? this.drag(o.aimHelp) : 1);
      const sy = s * o.sensitivityY * (o.invertY ? -1 : 1);
      if (Math.abs(look.x) + Math.abs(look.y) > 0.5) this.idleLook = 0;
      if (p.alive) {
        p.yaw -= look.x * s;
        p.pitch = clamp(p.pitch - look.y * sy, -1.5, 1.5);
      }
      this.keys();
    }
    const alpha = paused ? 1 : this.loop.advance(dt, (step) => this.tick(step, control));
    i.endFrame();
    if (!paused) {
      for (const v of this.vehicles) {
        v.pose(dt);
        this.ease(v, v.rig.root.position, alpha);
      }
      this.wildlife.draw(dt);
      for (const n of this.npcs) n.update(dt, p);
      for (const c of this.crates) c.update(dt);
      for (const r of this.relays) r.update(dt, this.time);
      this.recoil(dt);
    }
    this.prompt = p.alive && control ? this.findPrompt() : null;
    this.camera(paused ? 0 : dt, alpha);
    this.lamp();
    if (!paused) this.weapons.animate(dt, control ? look.x : 0, control ? look.y : 0);
    this.stage.showView = p.alive && !this.riding && !p.swimming;
    this.stage.hurt = damp(this.stage.hurt, p.alive ? (p.hp < 30 ? 0.35 : 0) * this.settings.hurtEffect : 0.9, 3, dt);
    this.stage.glitch = damp(this.stage.glitch, p.alive ? 0 : 0.6, 4, dt);
    if (this.net) {
      const s = sharedTime(Date.now());
      this.stage.sky.time = s.time;
      this.stage.sky.day = s.day;
      this.stage.wall = Date.now() / 1000;
    }
    // Cutting the Citadel relay takes the city grid with it.
    shared.uPower.value = damp(shared.uPower.value, this.story.relays.has("city") || this.won ? 0 : 1, 3, dt);
    this.stage.update(paused ? 0 : dt, this.won ? 0 : clamp01(this.story.alert / 5));
    this.sound(dt);
  }

  /** Slows the view as the crosshair passes over something dangerous. */
  private drag(k: number): number {
    const cam = this.stage.camera;
    const d = cam.getWorldDirection(new THREE.Vector3());
    let best = 0;
    for (const t of this.combat.targets) {
      if (t.team === "neutral" ? !(t.kind === "creature" && (t as Creature).prey === (this.player as Target)) : t.team === this.player.team) continue;
      const v = new THREE.Vector3(t.x - cam.position.x, t.y + t.h * 0.55 - cam.position.y, t.z - cam.position.z);
      const l = v.length();
      if (l > 120 || l < 1) continue;
      const off = Math.acos(clamp(v.dot(d) / l, -1, 1)) - Math.atan(Math.max(t.r, t.h * 0.4) / l);
      best = Math.max(best, 1 - clamp01(off / 0.06));
    }
    return 1 - best * k * 0.75;
  }

  private ease(o: object & P3, out: THREE.Vector3, alpha: number): THREE.Vector3 {
    const q = this.prev.get(o);
    if (q && Math.hypot(o.x - q.x, o.z - q.z) < 3) out.set(lerp(q.x, o.x, alpha), lerp(q.y, o.y, alpha), lerp(q.z, o.z, alpha));
    else out.set(o.x, o.y, o.z);
    return out;
  }

  private recoil(dt: number): void {
    const w = this.weapons;
    const p = this.player;
    p.pitch = clamp(p.pitch + w.recoilPitch, -1.5, 1.5);
    p.yaw += w.recoilYaw;
    this.recoilDebt += w.recoilPitch * 0.62;
    w.recoilPitch = w.recoilYaw = 0;
    const back = this.recoilDebt * (1 - Math.exp(-dt * 7));
    this.recoilDebt -= back;
    p.pitch -= back;
  }

  private camera(dt: number, alpha: number): void {
    const cam = this.stage.camera;
    const p = this.player;
    const v = this.riding;
    let fov = this.settings.fov;
    let roll = 0;
    if (v) {
      const base = v.rig.root.position;
      const boost = clamp01(v.speed / v.def.boostTop);
      fov += (boost * 12 + (v.boosting ? 5 : 0)) * this.settings.fovKick;
      if (this.cockpit) {
        const s = v.type === "rover" ? new THREE.Vector3(-0.34, 1.62, -0.05) : new THREE.Vector3(0, 1.2, 0.25);
        cam.position.copy(s.applyQuaternion(v.quat).add(base));
        roll = this.settings.cameraRoll ? v.roll * 0.8 : 0;
      } else {
        const [far, up] = CHASE[v.type];
        const pivot = new THREE.Vector3(base.x, base.y + up, base.z);
        const pitch = clamp(p.pitch, -1.1, 0.45);
        const back = new THREE.Vector3(Math.sin(p.yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(p.yaw) * Math.cos(pitch));
        const want = far * this.settings.chaseDistance + boost * 1.6;
        const hit = this.stage.collision.raycast(pivot.x, pivot.y, pivot.z, back.x, back.y, back.z, want + 0.5);
        const room = hit ? Math.max(1.6, hit.t - 0.45) : want;
        this.camDist = room < this.camDist ? room : damp(this.camDist, room, 4, dt);
        cam.position.copy(pivot).addScaledVector(back, this.camDist);
        cam.position.y = Math.max(cam.position.y, this.stage.collision.groundAt(cam.position.x, cam.position.z, cam.position.y, 0.3) + 0.35);
        if (this.settings.cameraRoll) roll = clamp(-v.yawRate * boost * 0.045, -0.06, 0.06);
      }
    } else {
      this.ease(p, cam.position, alpha);
      const ph = p.stride * Math.PI;
      const bob = p.grounded ? clamp01(p.speed / 8) * (1 - this.weapons.aim * 0.8) * this.settings.headBob : 0;
      if (p.alive) {
        cam.position.y += p.eye + p.stepOffset - p.land * 0.16 - Math.abs(Math.sin(ph)) * 0.045 * bob;
        cam.position.x += Math.cos(p.yaw) * Math.cos(ph) * 0.025 * bob;
        cam.position.z -= Math.sin(p.yaw) * Math.cos(ph) * 0.025 * bob;
        roll = Math.cos(ph) * 0.0035 * bob;
        fov = (fov + (p.sprinting ? 5 * this.settings.fovKick : 0)) / this.weapons.zoom;
      } else {
        const k = clamp01((this.respawnTotal - this.respawnIn) * 1.6);
        cam.position.y += lerp(p.eye, 0.3, k * k);
        roll = 0.7 * k * k;
      }
    }
    this.trauma = Math.max(0, this.trauma - dt * 1.7);
    const s = this.trauma * this.trauma * this.settings.cameraShake;
    const t = this.time * 31;
    const n = (k: number) => Math.sin(t * k) * 0.6 + Math.sin(t * k * 2.3 + 1) * 0.4;
    this.pitchKick = s * 0.035 * n(1.1);
    const pitch = v && !this.cockpit ? clamp(p.pitch, -1.1, 0.45) : p.pitch;
    cam.rotation.set(pitch + this.pitchKick + (v && this.cockpit ? v.pitch * 0.55 : 0), p.yaw + s * 0.03 * n(0.9), roll + s * 0.05 * n(1.4), "YXZ");
    cam.position.y += s * 0.05 * n(1.7);
    const target = clamp(fov, 12, 128);
    const next = damp(cam.fov, target, 14, dt || 1);
    if (Math.abs(next - cam.fov) > 0.01) {
      cam.fov = next;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
  }

  private lamp(): void {
    const s = this.stage.fx.spot;
    const v = this.riding;
    if (!this.lampOn || !this.player.alive) {
      s.intensity = 0;
      return;
    }
    const cam = this.stage.camera;
    const d = cam.getWorldDirection(new THREE.Vector3());
    if (v) {
      d.set(0, -0.06, -1).applyQuaternion(v.quat);
      s.position.copy(v.rig.root.position).addScaledVector(d, 1.9);
      s.position.y += 1;
      s.intensity = 520;
      s.angle = 0.62;
    } else {
      s.position.copy(cam.position).add(new THREE.Vector3(0.18, -0.12, 0).applyQuaternion(cam.quaternion));
      s.intensity = this.stage.under > 0.3 ? 150 : 210;
      s.angle = 0.46;
    }
    s.target.position.copy(s.position).addScaledVector(d, 20);
    s.target.updateMatrixWorld();
  }

  private sound(dt: number): void {
    const cam = this.stage.camera;
    const v = this.riding ?? this.vehicles.find((q) => q.driver && q.alive && this.flat(q) < 60) ?? null;
    const vol = this.stage.world.volcano;
    this.audio.listener(cam.position, this.player.yaw);
    this.audio.update(dt, {
      biome: this.biome ?? "coast",
      under: this.stage.under,
      submerged: this.stage.submerged,
      night: this.stage.sky.night,
      rain: this.stage.climate.now.rain,
      wind: this.stage.climate.now.wind,
      heat: this.player.alive ? this.heat : 0,
      alert: this.story.alert / 5,
      sea: clamp01(1 - (this.player.y - SEA_LEVEL) / 14) * (this.biome === "coast" || this.biome === "city" ? 1 : 0.4),
      lava: clamp01(1 - (Math.hypot(this.player.x - vol.x, this.player.z - vol.z) - vol.rim * 0.5) / 160),
      won: this.won,
      low: this.player.alive && this.player.hp < 30,
      engine: v ? { kind: v.type, rpm: clamp01(Math.abs(v.forwardSpeed) / v.def.boostTop), load: Math.abs(v.throttle), boost: v.boosting, slip: v.type === "rover" ? clamp01((v.slip - 3) / 6) : 0, x: v.x, y: v.y, z: v.z, mine: v === this.riding } : null,
    });
  }

  /** Stops the click that closed a menu from also firing the weapon. */
  suppressFire(): void {
    this.suppressed = 0.18;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stage.onStrike = null;
    this.stage.wall = null;
    this.wildlife.clear();
    this.net?.dispose();
    this.net = null;
    for (const e of this.enemies) e.remove();
    for (const b of this.bots) b.dispose();
    for (const n of this.npcs) n.dispose();
    for (const v of this.vehicles) v.dispose();
    for (const q of this.pickups) q.dispose();
    this.weapons.dispose();
    this.stage.fx.spot.intensity = 0;
  }
}
