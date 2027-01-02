import { idsOf, table, type Table } from "@demos/core";
import type { Span, Vec3 } from "./units.ts";

/** Hits the moment it is fired. */
export interface RayShot {
  kind: "ray";
  /** How many targets one shot can pass through. */
  targets: number;
  trail: "tracer" | "rail";
  impact: number;
}
/** Launches a slow round that falls and bursts. */
export interface LobShot {
  kind: "lob";
  speed: number;
  lift: number;
  gravity: number;
  size: number;
  color: number;
  splash: number;
}
/** A held jet of burning fuel. Range is the stream length in metres. */
export interface StreamShot {
  kind: "stream";
  speed: number;
  lift: number;
  gravity: number;
  /** How quickly the air slows the fuel. */
  drag: number;
  /** Seconds a fuel drop lives before it lands as a puddle. */
  life: number;
  /** One report sound every this many bursts, so the roar stays continuous. */
  soundEvery: number;
}

/** What an explosion looks and sounds like. */
export type BlastKind = "arc" | "emp" | "wreck";

export interface WeaponDef {
  name: string;
  blurb: string;
  /** Key action that draws it, and that action's label and default key. */
  slot: `w${number}`;
  label: string;
  key: string;
  /** Where to find one. Shown in the inventory while it is missing. */
  hint: string;
  damage: number;
  pellets: number;
  /** Shots per second. */
  rate: number;
  auto: boolean;
  mag: number;
  /** Spare rounds the first one comes with. */
  startReserve: number;
  maxReserve: number;
  reload: number;
  /** Cone half angle in radians: hip, aimed. */
  spread: Span;
  recoil: number;
  range: number;
  falloff: number;
  zoom: number;
  /** Keeps the crosshair up while aiming, for weapons with no sight worth using. */
  aimCrosshair?: boolean;
  /** Metres at which machines hear it. */
  noise: number;
  shot: RayShot | LobShot | StreamShot;
  flash: { size: number; color: number };
  /** Seconds of held fire before the cyclic rate reaches `rate`. */
  spinup?: number;
  /** Sustained-fire bloom added to the cone, and how fast it cools. */
  heat?: { rise: number; cool: number; max: number };
  /** Word shown beside the spare rounds. */
  feed?: string;
  /** How much firing it lifts the soundtrack. */
  menace?: number;
  /** How the first-person model moves. */
  feel: {
    /** Resting place at the hip. */
    hip: Vec3;
    kick: number;
    kickTurn: number;
    /** Light thrown on the weapon by its own flash. */
    glare: number;
    shake: number;
    /** Horizontal recoil scale applied to the shot kick. */
    yaw: number;
    /** Degrees of FOV punch added on fire. */
    fovPunch: number;
    /** Phone vibration length in milliseconds. */
    haptic: number;
    /** Slide travel in metres, how fast it closes, and how far it drags the left hand. */
    slide: { travel: number; close: number; hand: number };
    /** Chambers in a revolving magazine. */
    drum?: number;
  };
}

const POWDER = 0xffb060;

const ROWS = {
  pistol: {
    name: "Kestrel Sidearm", blurb: "A quick semi-automatic. Light in the hand, short on reach.", slot: "w1", label: "Pistol", key: "Digit1", hint: "",
    damage: 28, pellets: 1, rate: 5.2, auto: false, mag: 12, startReserve: 48, maxReserve: 96, reload: 1.25, spread: [0.018, 0.006], recoil: 0.016, range: 140, falloff: 55, zoom: 1.15, noise: 62,
    shot: { kind: "ray", targets: 1, trail: "tracer", impact: 0.85 },
    flash: { size: 0.55, color: POWDER },
    feel: { hip: [0.118, -0.052, -0.228], kick: 0.48, kickTurn: 0.32, glare: 1.6, shake: 0.08, yaw: 0.38, fovPunch: 1.6, haptic: 8, slide: { travel: 0.038, close: 26, hand: 0 } },
  },
  rifle: {
    name: "VK-9 Light Rifle", blurb: "A lighter automatic. Steady, quieter, and easier on the shoulder than a battle rifle.", slot: "w2", label: "Rifle", key: "Digit2", hint: "",
    damage: 23, pellets: 1, rate: 10.5, auto: true, mag: 36, startReserve: 144, maxReserve: 252, reload: 1.7, spread: [0.014, 0.0036], recoil: 0.02, range: 340, falloff: 120, zoom: 1.35, noise: 74,
    shot: { kind: "ray", targets: 1, trail: "tracer", impact: 1.05 },
    flash: { size: 0.72, color: POWDER },
    feel: { hip: [0.122, -0.046, -0.250], kick: 0.71, kickTurn: 0.41, glare: 2.1, shake: 0.13, yaw: 0.36, fovPunch: 2.2, haptic: 10, slide: { travel: 0.045, close: 22, hand: 0 } },
  },
  hmg: {
    name: "Bracken Heavy Gun", blurb: "Belt-fed. Spins up, then walks a heavy burst through armour.", slot: "w3", label: "HMG", key: "Digit3", hint: "Under the amber lamp at Checkpoint Alder",
    damage: 32, pellets: 1, rate: 12.5, auto: true, mag: 80, startReserve: 160, maxReserve: 320, reload: 3.4, spread: [0.022, 0.008], recoil: 0.036, range: 380, falloff: 140, zoom: 1.2, aimCrosshair: true, noise: 110,
    shot: { kind: "ray", targets: 1, trail: "tracer", impact: 1.45 },
    flash: { size: 1.15, color: POWDER },
    spinup: 0.42,
    heat: { rise: 0.0012, cool: 0.012, max: 0.028 },
    feed: "belt",
    menace: 0.18,
    feel: { hip: [0.138, -0.058, -0.268], kick: 1.22, kickTurn: 0.74, glare: 3.8, shake: 0.24, yaw: 0.52, fovPunch: 3.8, haptic: 18, slide: { travel: 0.02, close: 18, hand: 0 } },
  },
  scatter: {
    name: "Breaker Shotgun", blurb: "Nine slugs at once. Ends arguments inside fifteen metres.", slot: "w4", label: "Shotgun", key: "Digit4", hint: "Beside the city gate road",
    damage: 22, pellets: 9, rate: 1.35, auto: false, mag: 6, startReserve: 18, maxReserve: 42, reload: 2.1, spread: [0.05, 0.034], recoil: 0.092, range: 75, falloff: 16, zoom: 1.2, aimCrosshair: true, noise: 108,
    shot: { kind: "ray", targets: 1, trail: "tracer", impact: 1.7 },
    flash: { size: 1.55, color: POWDER },
    feel: { hip: [0.124, -0.046, -0.248], kick: 1.05, kickTurn: 0.92, glare: 6.4, shake: 0.28, yaw: 0.95, fovPunch: 4.2, haptic: 22, slide: { travel: 0.1, close: 5, hand: 0.1 } },
  },
  rail: {
    name: "Longshore Railgun", blurb: "Punches through one machine and into the next.", slot: "w5", label: "Railgun", key: "Digit5", hint: "Sable trades for it at the Slag Gate",
    damage: 170, pellets: 1, rate: 0.95, auto: false, mag: 4, startReserve: 8, maxReserve: 24, reload: 2.4, spread: [0.02, 0.0004], recoil: 0.115, range: 850, falloff: 900, zoom: 3.4, noise: 150,
    shot: { kind: "ray", targets: 3, trail: "rail", impact: 2.8 },
    flash: { size: 1.45, color: 0x8ff5ee },
    feel: { hip: [0.128, -0.012, -0.246], kick: 1.12, kickTurn: 0.88, glare: 6.2, shake: 0.3, yaw: 0.28, fovPunch: 3.6, haptic: 22, slide: { travel: 0.045, close: 22, hand: 0 } },
  },
  flame: {
    name: "Kiln Flamethrower", blurb: "A long stream of burning fuel. It droops, drifts, and leaves puddles that keep burning.", slot: "w6", label: "Flame", key: "Digit6", hint: "A case at Heron Lookout in the rainforest",
    damage: 9, pellets: 1, rate: 14, auto: true, mag: 90, startReserve: 90, maxReserve: 180, reload: 2.8, spread: [0.03, 0.018], recoil: 0.0008, range: 16, falloff: 16, zoom: 1.1, aimCrosshair: true, noise: 70,
    shot: { kind: "stream", speed: 27, lift: 1.3, gravity: 6, drag: 0.9, life: 0.9, soundEvery: 3 },
    menace: 0.18,
    flash: { size: 0.42, color: 0xff7a32 },
    feel: { hip: [0.132, -0.05, -0.255], kick: 0.06, kickTurn: 0.03, glare: 0.8, shake: 0.012, yaw: 0.2, fovPunch: 0, haptic: 6, slide: { travel: 0.01, close: 12, hand: 0 } },
  },
  arc: {
    name: "Kiln Arc Launcher", blurb: "Lobs a bursting charge. Mind the blast.", slot: "w7", label: "Arc launcher", key: "Digit7", hint: "Rourke has one, on the city edge",
    damage: 165, pellets: 1, rate: 1.4, auto: false, mag: 5, startReserve: 10, maxReserve: 25, reload: 2.6, spread: [0.006, 0.003], recoil: 0.088, range: 300, falloff: 999, zoom: 1.2, noise: 122,
    shot: { kind: "lob", speed: 46, lift: 2.6, gravity: 16, size: 0.16, color: POWDER, splash: 5.5 },
    flash: { size: 1.5, color: POWDER },
    feel: { hip: [0.126, -0.046, -0.248], kick: 0.98, kickTurn: 0.84, glare: 6.2, shake: 0.26, yaw: 0.7, fovPunch: 3.6, haptic: 22, slide: { travel: 0.045, close: 22, hand: 0 }, drum: 6 },
  },
} satisfies Record<string, WeaponDef>;

export type WeaponId = keyof typeof ROWS;
export type WeaponSlot = (typeof ROWS)[WeaponId]["slot"];
export const WEAPONS: Table<WeaponId, WeaponDef & { slot: WeaponSlot }> = table<WeaponId, WeaponDef & { slot: WeaponSlot }>(ROWS);
export type Weapon = (typeof WEAPONS)[WeaponId];
/** Also the order they cycle in. */
export const WEAPON_IDS = idsOf(WEAPONS);

/** Weapons nobody can lose, and the spare rounds they are topped up to after a death. */
export const STARTER = { weapon: "pistol", weapons: ["pistol", "rifle"], respawnReserve: { pistol: 48, rifle: 72 } } as const satisfies {
  weapon: WeaponId;
  weapons: readonly WeaponId[];
  respawnReserve: Partial<Record<WeaponId, number>>;
};
export const KITS = { rifle: [...STARTER.weapons], two: [...STARTER.weapons, "scatter"], all: WEAPON_IDS } as const satisfies Record<string, readonly WeaponId[]>;
export type KitId = keyof typeof KITS;

export const MAX_UPGRADE = 3;
export const upgradeCost = (level: number): number => 2 + level;
export const damageScale = (level: number): number => 1 + level * 0.15;

/** Weapons mounted on vehicles or used without a model of their own. */
export type DamageKind = WeaponId | "turret" | "ram" | "emp" | "blast" | "plasma" | "melee" | "fall" | "lava" | "burn";

/** Control hints for the pickup toast, pause screen and inventory. */
export const WEAPON_HELP: Readonly<Record<WeaponId, { fire: string; ads: string; alt: string; reload: string; special: string }>> = {
  pistol: { fire: "Click to fire one shot.", ads: "Hold aim to tighten the cone.", alt: "", reload: "Reload with R.", special: "Fast follow-up shots. About sixty percent of the light rifle's damage over time." },
  rifle: { fire: "Hold fire for automatic shots.", ads: "Aim down the blue sight.", alt: "T toggles the laser.", reload: "Reload with R.", special: "Lighter kick and report than a battle rifle." },
  hmg: { fire: "Hold fire. The barrels spin up before the full rate.", ads: "Aim to steady the belt.", alt: "", reload: "Reload the belt with R.", special: "Heat blooms the spread. Ease off to cool." },
  scatter: { fire: "Click for a nine-slug blast.", ads: "Aim keeps the crosshair.", alt: "", reload: "Reload with R.", special: "Close range only." },
  rail: { fire: "Click for a piercing shot.", ads: "Aim for the long sight.", alt: "", reload: "Reload with R.", special: "The bolt can pass through more than one machine." },
  flame: { fire: "Hold fire for a continuous stream.", ads: "Aim to keep the jet on a line.", alt: "", reload: "Reload the tank with R.", special: "Fuel droops, drifts with wind, and leaves burning puddles. Grass, trees and props can catch." },
  arc: { fire: "Click to lob a charge.", ads: "Aim to place the burst.", alt: "", reload: "Reload with R.", special: "Mind the splash." },
};
