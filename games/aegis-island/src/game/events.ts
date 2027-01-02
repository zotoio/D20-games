import type { Settings } from "../content/settings/index.ts";
import type { RelayId } from "../content/relays.ts";
import type { RadioLine } from "../content/story/index.ts";
import type { BlastKind, DamageKind, WeaponId } from "../content/weapons.ts";
import type { Bot } from "./bots.ts";
import type { P3, Target } from "./combat.ts";
import type { Enemy } from "./enemies/enemy.ts";
import type { Npc } from "./npcs.ts";
import type { RelayProp } from "./props/relay.ts";
import type { Vehicle } from "./vehicles/vehicle.ts";
import type { Creature } from "./wildlife/creature.ts";

export type PlaySound = (name: string, p?: P3 | null, gain?: number, rate?: number, lockRate?: boolean) => void;

/** Things that happen in the world. Systems react to these instead of calling each other. */
export interface GameEvents {
  /** The player fired. */
  shot: { weapon: WeaponId | "turret"; from: P3; to: P3 };
  /** A machine on this computer fired. */
  bolt: { from: P3; to: P3 };
  /** `local` is false for a copy of somebody else's explosion. */
  explosion: { at: P3; radius: number; kind: BlastKind; local: boolean };
  /** Damage landed on a target. */
  landed: { target: Target; damage: number; head: boolean; by: Target | null; kind: DamageKind };
  /** First friendly-fire warning, used by the help coach. */
  allyWarned: { name: string };
  machineDown: { machine: Enemy; by: Target | null };
  botDown: { bot: Bot; by: Target | null; kind: DamageKind };
  creatureDown: { creature: Creature; by: Target | null };
  playerDown: { by: string | null };
  playerBack: { x: number; y: number; z: number };
  /** An allied bot was caught in the player's flamethrower. Emitted at most once every 1.5 s per ally. */
  allyBurned: { target: Target; by: Target; kind: DamageKind; damage: number };
  boarded: { vehicle: Vehicle };
  left: { vehicle: Vehicle };
  /** The player cut a relay by hand, as opposed to hearing that somebody did. */
  relayHacked: { id: RelayId };
  relayCut: { id: RelayId };
  /** The final relay went down and took AEGIS with it. */
  silenced: { at: P3 };
}

/** What the game asks of whoever is presenting it. The app connects these to the HUD and screens. */
export interface GameUi {
  radio(lines: readonly RadioLine[]): void;
  /** Combat bark: starts immediately and pre-empts a lower line. */
  bark(line: RadioLine): void;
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
  /** Asks for an autosave. */
  save(): void;
  /** Writes a settings patch the same way the settings screen does. */
  patchSettings(patch: Partial<Settings>): void;
}
