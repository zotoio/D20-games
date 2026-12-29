import { idsOf, table } from "@demos/core";
import type { EmotionalState } from "./palette.ts";

export type ActId = "act1" | "act2" | "act3" | "act4" | "act5";

export type MechanicId =
  | "booked_floor"
  | "split_shift"
  | "drifting_stop"
  | "choir_of_machines"
  | "misheard_street"
  | "wrong_lyric_weather"
  | "peeled_number"
  | "one_digit"
  | "missing_stair"
  | "switchboard_city"
  | "you_are_the_smell"
  | "ink_ground"
  | "symmetry_thief"
  | "salt_and_silence"
  | "echo_cartographer"
  | "tide_ledger"
  | "unreliable_lighthouse"
  | "borrowed_hours"
  | "local_gravity_garden";

export interface ActDef {
  readonly number: number;
  readonly roman: string;
  readonly title: string;
  readonly district: string;
  readonly defaultEmotion: EmotionalState;
  readonly scenes: readonly MechanicId[];
}

export const ACTS = table<ActId, ActDef>({
  act1: {
    number: 1,
    roman: "Act I",
    title: "The Overbooked District",
    district: "Harbour Road & The Printworks",
    defaultEmotion: "overbooked",
    scenes: ["booked_floor", "split_shift", "drifting_stop", "choir_of_machines"],
  },
  act2: {
    number: 2,
    roman: "Act II",
    title: "The Misread Terrace",
    district: "Salt Terrace & No. 14",
    defaultEmotion: "unspoken_storm",
    scenes: ["misheard_street", "wrong_lyric_weather", "peeled_number", "one_digit", "missing_stair"],
  },
  act3: {
    number: 3,
    roman: "Act III",
    title: "The Fogged Exchange",
    district: "Coastal Switchboard & Municipal Archive",
    defaultEmotion: "dissociated",
    scenes: ["switchboard_city", "you_are_the_smell", "ink_ground", "symmetry_thief"],
  },
  act4: {
    number: 4,
    roman: "Act IV",
    title: "The Salt Flats & Harbour",
    district: "Saltmere Head, Sea-Caves & Quay",
    defaultEmotion: "unspoken_storm",
    scenes: ["salt_and_silence", "echo_cartographer", "tide_ledger", "unreliable_lighthouse"],
  },
  act5: {
    number: 5,
    roman: "Act V",
    title: "The Quiet Orbit",
    district: "No. 14 Kitchen & Rooftop Garden",
    defaultEmotion: "grounded",
    scenes: ["borrowed_hours", "local_gravity_garden"],
  },
});

export const ACT_IDS: readonly ActId[] = idsOf(ACTS);

export const SCENE_ORDER: readonly MechanicId[] = ACT_IDS.flatMap((actId) => ACTS[actId].scenes);
