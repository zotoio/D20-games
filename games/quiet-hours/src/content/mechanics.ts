import { idsOf, table } from "@demos/core";
import type { ActId, MechanicId } from "./acts.ts";
import type { EmotionalState } from "./palette.ts";

export type NpcId = "tomas" | "hale" | "hector" | "nora" | "elinor" | "calum";

export type SceneStance = "honest" | "avoidant" | "split" | "reconciled";

export interface ChoiceEffect {
  readonly id: string;
  readonly stance: SceneStance;
  readonly truthsDelta: number;
  readonly debtsDelta: number;
  readonly hoursBorrowedDelta: number;
  readonly halvesReunited?: boolean;
  readonly roomRemembered?: string;
  readonly npcId: NpcId;
  readonly emotionAfter: EmotionalState;
}

export interface MechanicMeta {
  readonly number: number;
  readonly actId: ActId;
  readonly title: string;
  readonly location: string;
  readonly emotion: EmotionalState;
  readonly npcId: NpcId;
  readonly effects: readonly ChoiceEffect[];
}

const continueOn = (emotionAfter: EmotionalState, room: string): readonly ChoiceEffect[] => [
  {
    id: "continue",
    stance: "honest",
    truthsDelta: 1,
    debtsDelta: 0,
    hoursBorrowedDelta: 0,
    roomRemembered: room,
    npcId: "nora",
    emotionAfter,
  },
];

export const MECHANICS = table<MechanicId, MechanicMeta>({
  unquiet_bed: {
    number: 1,
    actId: "act1",
    title: "The Unquiet Bed",
    location: "Bedroom · night",
    emotion: "overbooked",
    npcId: "nora",
    effects: continueOn("overbooked", "bedroom"),
  },
  crowded_table: {
    number: 2,
    actId: "act2",
    title: "The Crowded Table",
    location: "Kitchen · night",
    emotion: "overbooked",
    npcId: "nora",
    effects: continueOn("dissociated", "kitchen"),
  },
  dark_hall: {
    number: 3,
    actId: "act3",
    title: "The Dark Hall",
    location: "Hall · night",
    emotion: "dissociated",
    npcId: "nora",
    effects: continueOn("unspoken_storm", "hall"),
  },
  storm_pane: {
    number: 4,
    actId: "act4",
    title: "The Storm Pane",
    location: "Window · rain",
    emotion: "unspoken_storm",
    npcId: "nora",
    effects: continueOn("grounded", "storm"),
  },
  open_door: {
    number: 5,
    actId: "act5",
    title: "The Open Door",
    location: "Step · dawn",
    emotion: "grounded",
    npcId: "nora",
    effects: continueOn("grounded", "dawn"),
  },
});

export const MECHANIC_IDS: readonly MechanicId[] = idsOf(MECHANICS);
