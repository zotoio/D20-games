import type { MechanicId } from "../content/index.ts";
import type { DialogueLine } from "./voices.ts";

export interface ChoiceCopy {
  readonly label: string;
  readonly detail: string;
  readonly npcNote: string;
  readonly journalLine: string;
}

export interface SceneNarrative {
  readonly verb: string;
  readonly opening: string;
  readonly splitOpening?: string;
  readonly dialogue: readonly DialogueLine[];
  readonly splitDialogue?: readonly DialogueLine[];
  readonly objective: string;
  readonly controlsHint: string;
  readonly choices: Readonly<Record<string, ChoiceCopy>>;
}

const continueChoice = (journalLine: string): Readonly<Record<string, ChoiceCopy>> => ({
  continue: {
    label: "Continue",
    detail: "The house is a little quieter. Dawn is still ahead.",
    npcNote: "The night moved one room closer to morning.",
    journalLine,
  },
});

export const SCENE_NARRATIVE: Readonly<Record<MechanicId, SceneNarrative>> = {
  unquiet_bed: {
    verb: "Walk to the window and breathe",
    opening: "The bed will not settle. A warm breeze leans toward the dark glass.",
    dialogue: [{ speaker: "mara", text: "The thoughts can wait by the window." }],
    objective: "Follow the breeze to the window.",
    controlsHint: "WASD or thumbstick to walk · Hold to breathe",
    choices: continueChoice("Bedroom: followed the breeze and let the room settle."),
  },
  crowded_table: {
    verb: "Set unfinished things on the waiting shelf",
    opening: "The kitchen table still holds the day. The lamp is dim until something is put down.",
    dialogue: [{ speaker: "mara", text: "These can wait until morning." }],
    objective: "Set down what can wait.",
    controlsHint: "Tap a glowing piece, then the shelf",
    choices: continueChoice("Kitchen: set the day on the waiting shelf."),
  },
  dark_hall: {
    verb: "Light three hall windows",
    opening: "The hall is dark. Across the lane, another window is already awake.",
    dialogue: [{ speaker: "mara", text: "A little light is enough to answer." }],
    objective: "Light a window for someone awake.",
    controlsHint: "Walk the hall · Tap each dark window",
    choices: continueChoice("Hall: lit three windows for whoever else was awake."),
  },
  storm_pane: {
    verb: "Breathe with the rain until it eases",
    opening: "Rain keeps striking the same pane. A slow ring waits on the glass.",
    dialogue: [{ speaker: "mara", text: "The weather can be loud and still pass." }],
    objective: "Breathe, and let the rain ease.",
    controlsHint: "Stand at the pane · Hold to breathe",
    choices: continueChoice("Storm pane: breathed until the rain thinned."),
  },
  open_door: {
    verb: "Walk through the open door into dawn",
    opening: "The door is already ajar. Gold light and the breeze spill inward.",
    dialogue: [{ speaker: "mara", text: "Morning is here. I am still here." }],
    objective: "Walk into the morning.",
    controlsHint: "Follow the breeze through the door",
    choices: continueChoice("Step: walked into the morning."),
  },
};
