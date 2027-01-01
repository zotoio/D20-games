import type { ItemId } from "../items.ts";
import type { WeaponId } from "../weapons.ts";

export interface RadioLine {
  from: string;
  text: string;
  hostile?: boolean;
  /** Pre-rendered bark clip. When set, playback uses this id instead of the radio table. */
  clip?: string;
  /** World position for spatial bark playback. */
  at?: { x: number; y: number; z: number };
  /** Bark priority. A higher value cuts off a lower line that is still playing. */
  severity?: number;
}

export interface TerminalLog {
  title: string;
  author: string;
  body: string[];
  /** Landmark revealed on the tactical map. */
  reveals?: string;
}

export interface DialogueOption {
  label: string;
  next: string | null;
  /** Hidden unless every flag is set (or, with a leading "!", unset). */
  if?: string[];
  give?: Partial<Record<ItemId, number>>;
  weapon?: WeaponId;
  ammo?: boolean;
  take?: Partial<Record<ItemId, number>>;
  set?: string[];
  reveal?: string[];
}

export interface DialogueNode {
  text: string;
  options: DialogueOption[];
}

export interface NpcDef {
  name: string;
  role: string;
  look: { suit: number; armor: number; bare?: number; coat?: boolean; pack?: boolean; hood?: boolean; armed?: boolean };
  /** When the map starts showing them from anywhere: always, or once a flag is set. Without this, it waits until you have met. */
  mapped?: true | string;
  /** Where they put down someone they dragged home, as an angle from themselves. Null for whoever runs the landing site. */
  rescue: number | null;
  /** First matching entry wins. */
  start: { if?: string[]; node: string }[];
  nodes: Record<string, DialogueNode>;
}

/** The usual way out of a conversation. */
export const BYE: DialogueOption = { label: "Later.", next: null };
