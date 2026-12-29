import { idsOf, table } from "@demos/core";
import type { EmotionalState } from "./palette.ts";

export type ActId = "act1" | "act2" | "act3" | "act4" | "act5";

export type MechanicId = "unquiet_bed" | "crowded_table" | "dark_hall" | "storm_pane" | "open_door";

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
    roman: "Night I",
    title: "The Unquiet Bed",
    district: "Bedroom · before midnight",
    defaultEmotion: "overbooked",
    scenes: ["unquiet_bed"],
  },
  act2: {
    number: 2,
    roman: "Night II",
    title: "The Crowded Table",
    district: "Kitchen · unfinished day",
    defaultEmotion: "overbooked",
    scenes: ["crowded_table"],
  },
  act3: {
    number: 3,
    roman: "Night III",
    title: "The Dark Hall",
    district: "Hall · other windows",
    defaultEmotion: "dissociated",
    scenes: ["dark_hall"],
  },
  act4: {
    number: 4,
    roman: "Night IV",
    title: "The Storm Pane",
    district: "Rain on the glass",
    defaultEmotion: "unspoken_storm",
    scenes: ["storm_pane"],
  },
  act5: {
    number: 5,
    roman: "Dawn",
    title: "The Open Door",
    district: "Step · morning",
    defaultEmotion: "grounded",
    scenes: ["open_door"],
  },
});

export const ACT_IDS: readonly ActId[] = idsOf(ACTS);

export const SCENE_ORDER: readonly MechanicId[] = ACT_IDS.flatMap((actId) => ACTS[actId].scenes);
