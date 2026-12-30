import { table } from "@demos/core";
import type { ActId, MechanicId } from "./acts.ts";

export type GestureHintKind = "tap" | "drag" | "trace" | "dial" | "hold";

export interface ActVisualMeta {
  readonly shortTitle: string;
  readonly motif: "carry" | "say" | "shape" | "keep" | "home";
}

export const ACT_VISUALS = table<ActId, ActVisualMeta>({
  act1: { shortTitle: "Settle", motif: "carry" },
  act2: { shortTitle: "Set Down", motif: "say" },
  act3: { shortTitle: "Reach Out", motif: "shape" },
  act4: { shortTitle: "Breathe", motif: "keep" },
  act5: { shortTitle: "Dawn", motif: "home" },
});

export interface ChoiceVisualMeta {
  readonly shortLabel: string;
  readonly icon: string;
}

export interface ChapterVisualMeta {
  readonly goalIcon: string;
  readonly goalShort: string;
  readonly doneShort: string;
  readonly gesture: GestureHintKind;
  readonly npcKind: "tomas" | "hale" | "hector" | "nora" | "elinor" | "calum";
  readonly minimalActions?: readonly string[];
  readonly showFeaturedDialogue?: boolean;
  readonly choices: Readonly<Record<string, ChoiceVisualMeta>>;
}

export const CHAPTER_VISUALS = table<MechanicId, ChapterVisualMeta>({
  unquiet_bed: {
    goalIcon: "○",
    goalShort: "Follow the breeze",
    doneShort: "Room settled",
    gesture: "hold",
    npcKind: "nora",
    choices: { continue: { shortLabel: "Continue", icon: "→" } },
  },
  crowded_table: {
    goalIcon: "□",
    goalShort: "Set down what can wait",
    doneShort: "Table clear",
    gesture: "tap",
    npcKind: "nora",
    choices: { continue: { shortLabel: "Continue", icon: "→" } },
  },
  dark_hall: {
    goalIcon: "▣",
    goalShort: "Light a window",
    doneShort: "Hall lit",
    gesture: "tap",
    npcKind: "nora",
    choices: { continue: { shortLabel: "Continue", icon: "→" } },
  },
  storm_pane: {
    goalIcon: "◌",
    goalShort: "Breathe with the rain",
    doneShort: "Rain eased",
    gesture: "hold",
    npcKind: "nora",
    choices: { continue: { shortLabel: "Continue", icon: "→" } },
  },
  open_door: {
    goalIcon: "☀",
    goalShort: "Walk into morning",
    doneShort: "Dawn",
    gesture: "tap",
    npcKind: "nora",
    choices: { continue: { shortLabel: "Continue", icon: "→" } },
  },
});
