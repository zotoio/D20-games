import { table, type Table } from "@demos/core";

export type WeaponId = "pulse" | "twinpulse" | "autocannon" | "lance" | "raiderbolt" | "corvettebolt" | "dronebolt" | "sentrybolt" | "walkerbolt" | "cutterbolt";

export interface WeaponDef {
  name: string;
  damage: number;
  /** m/s. Bolts are simulated, never instant. */
  speed: number;
  /** Seconds between shots. */
  every: number;
  /** Seconds a bolt lives. */
  life: number;
  /** Radians of scatter. */
  spread: number;
  /** Weapon capacitor per shot, out of 100. */
  energy: number;
  color: number;
  /** Length and width of the drawn bolt. */
  size: readonly [number, number];
  sound: string;
}

const ROWS: Record<WeaponId, WeaponDef> = {
  pulse: { name: "Pulse cannons", damage: 9, speed: 1500, every: 0.14, life: 1.5, spread: 0.004, energy: 2.4, color: 0xffb45a, size: [9, 0.16], sound: "fire-pulse" },
  twinpulse: { name: "Twin defence guns", damage: 12, speed: 1300, every: 0.24, life: 1.6, spread: 0.007, energy: 3.4, color: 0xffb45a, size: [9, 0.2], sound: "fire-pulse" },
  autocannon: { name: "Autocannon battery", damage: 15, speed: 1700, every: 0.11, life: 1.6, spread: 0.006, energy: 2.6, color: 0xffc878, size: [12, 0.22], sound: "fire-cannon" },
  lance: { name: "Survey lance", damage: 22, speed: 2200, every: 0.42, life: 1.4, spread: 0.001, energy: 6, color: 0xffd9a0, size: [18, 0.16], sound: "fire-lance" },
  raiderbolt: { name: "Raider repeater", damage: 5, speed: 820, every: 0.22, life: 2, spread: 0.022, energy: 0, color: 0xff5a3a, size: [8, 0.16], sound: "fire-raider" },
  corvettebolt: { name: "Syndicate battery", damage: 13, speed: 720, every: 0.5, life: 2.6, spread: 0.016, energy: 0, color: 0xff4636, size: [12, 0.3], sound: "fire-cannon" },
  dronebolt: { name: "Perimeter turret", damage: 6, speed: 640, every: 0.42, life: 2.2, spread: 0.014, energy: 0, color: 0xff6a4a, size: [6, 0.16], sound: "fire-raider" },
  sentrybolt: { name: "Guardian turret", damage: 11, speed: 150, every: 0.7, life: 1.3, spread: 0.02, energy: 0, color: 0xff5038, size: [2.2, 0.09], sound: "fire-sentry" },
  walkerbolt: { name: "Walker repeater", damage: 7, speed: 120, every: 0.32, life: 1.2, spread: 0.035, energy: 0, color: 0xff5038, size: [1.6, 0.07], sound: "fire-sentry" },
  cutterbolt: { name: "Cutter pulse", damage: 16, speed: 140, every: 0.28, life: 1, spread: 0.01, energy: 0, color: 0xffc070, size: [1.4, 0.07], sound: "fire-cutter" },
};

export const WEAPONS: Table<WeaponId, WeaponDef> = table<WeaponId, WeaponDef>(ROWS);
