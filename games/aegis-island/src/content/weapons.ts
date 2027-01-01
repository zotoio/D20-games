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
  shot: RayShot | LobShot;
  flash: { size: number; color: number };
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
  rifle: {
    name: "VK-9 Pulse Rifle", blurb: "Steady automatic fire. Good at every range you can see.", slot: "w1", label: "Rifle", key: "Digit1", hint: "",
    damage: 38, pellets: 1, rate: 10.5, auto: true, mag: 36, startReserve: 144, maxReserve: 252, reload: 1.7, spread: [0.013, 0.0032], recoil: 0.019, range: 380, falloff: 130, zoom: 1.35, noise: 92,
    shot: { kind: "ray", targets: 1, trail: "tracer", impact: 1.35 },
    flash: { size: 0.95, color: POWDER },
    feel: { hip: [0.122, -0.046, -0.250], kick: 0.48, kickTurn: 0.28, glare: 1.5, shake: 0.09, yaw: 0.42, fovPunch: 1.6, haptic: 12, slide: { travel: 0.045, close: 22, hand: 0 } },
  },
  scatter: {
    name: "Breaker Scattergun", blurb: "Nine slugs at once. Ends arguments inside fifteen metres.", slot: "w2", label: "Scattergun", key: "Digit2", hint: "In the camp crates",
    damage: 22, pellets: 9, rate: 1.35, auto: false, mag: 6, startReserve: 18, maxReserve: 42, reload: 2.1, spread: [0.05, 0.034], recoil: 0.092, range: 75, falloff: 16, zoom: 1.2, aimCrosshair: true, noise: 108,
    shot: { kind: "ray", targets: 1, trail: "tracer", impact: 1.7 },
    flash: { size: 1.55, color: POWDER },
    feel: { hip: [0.124, -0.046, -0.248], kick: 1.05, kickTurn: 0.92, glare: 6.4, shake: 0.28, yaw: 0.95, fovPunch: 4.2, haptic: 22, slide: { travel: 0.1, close: 5, hand: 0.1 } },
  },
  rail: {
    name: "Longshore Rail Lance", blurb: "Punches through one machine and into the next.", slot: "w3", label: "Rail lance", key: "Digit3", hint: "Sable trades for it at the Slag Gate",
    damage: 170, pellets: 1, rate: 0.95, auto: false, mag: 4, startReserve: 8, maxReserve: 24, reload: 2.4, spread: [0.02, 0.0004], recoil: 0.115, range: 850, falloff: 900, zoom: 3.4, noise: 150,
    shot: { kind: "ray", targets: 3, trail: "rail", impact: 2.8 },
    flash: { size: 1.45, color: 0x8ff5ee },
    feel: { hip: [0.128, -0.012, -0.246], kick: 1.12, kickTurn: 0.88, glare: 6.2, shake: 0.3, yaw: 0.28, fovPunch: 3.6, haptic: 22, slide: { travel: 0.045, close: 22, hand: 0 } },
  },
  arc: {
    name: "Kiln Arc Launcher", blurb: "Lobs a bursting charge. Mind the blast.", slot: "w4", label: "Arc launcher", key: "Digit4", hint: "Rourke has one, on the city edge",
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

/** The weapon nobody can lose, and the spare rounds it is topped up to after a death. */
export const STARTER = { weapon: "rifle", respawnReserve: 72 } as const satisfies { weapon: WeaponId; respawnReserve: number };
export const KITS = { rifle: [STARTER.weapon], two: [STARTER.weapon, "scatter"], all: WEAPON_IDS } as const satisfies Record<string, readonly WeaponId[]>;
export type KitId = keyof typeof KITS;

export const MAX_UPGRADE = 3;
export const upgradeCost = (level: number): number => 2 + level;
export const damageScale = (level: number): number => 1 + level * 0.15;

/** Weapons mounted on vehicles or used without a model of their own. */
export type DamageKind = WeaponId | "turret" | "ram" | "emp" | "blast" | "plasma" | "melee" | "fall" | "lava";
