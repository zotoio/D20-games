import { table } from "@demos/core";
import type { MechanicId } from "./acts.ts";

export interface ChapterMeaningMeta {
  readonly experience: string;
  readonly whyMechanic: string;
  readonly hopefulMessage: string;
  readonly completionLine: string;
  readonly sketchContrast: {
    readonly beforeFeel: string;
    readonly copingAction: string;
    readonly afterReframe: string;
  };
}

export const CHAPTER_MEANINGS = table<MechanicId, ChapterMeaningMeta>({
  unquiet_bed: {
    experience: "Racing thoughts that will not let the room settle",
    whyMechanic: "Walking to the window and breathing is the first coping act that needs no tools.",
    hopefulMessage: "You do not have to finish every thought. You can let the room settle.",
    completionLine: "The room can settle.",
    sketchContrast: {
      beforeFeel: "Restless charcoal lines crowd the bed and the dark glass.",
      copingAction: "Follow the breeze to the window and breathe.",
      afterReframe: "The sketch of the window completes in warmer light.",
    },
  },
  crowded_table: {
    experience: "An overfull day with too many unfinished things",
    whyMechanic: "Setting one object down is a physical way to let the rest wait until morning.",
    hopefulMessage: "Rest is allowed before everything is done.",
    completionLine: "The rest can wait.",
    sketchContrast: {
      beforeFeel: "Cups and papers crowd the table under a dim lamp.",
      copingAction: "Set each glowing piece on the waiting shelf.",
      afterReframe: "The table lamp brightens over a clear surface.",
    },
  },
  dark_hall: {
    experience: "Feeling alone in a quiet house",
    whyMechanic: "Lighting a window is a small reach outward, with no speech required.",
    hopefulMessage: "Someone else is awake too. A little light is enough to answer.",
    completionLine: "A little light answers.",
    sketchContrast: {
      beforeFeel: "The hall is dark; the windows are blank.",
      copingAction: "Light three windows along the hall.",
      afterReframe: "Each lit pane shows a warm neighbouring glow.",
    },
  },
  storm_pane: {
    experience: "The same worry striking again and again",
    whyMechanic: "Matching breath to a slow ring lets the body lead while the weather passes.",
    hopefulMessage: "The storm can be loud and still pass.",
    completionLine: "The rain can pass.",
    sketchContrast: {
      beforeFeel: "Rain hammers the glass in hard charcoal strokes.",
      copingAction: "Stand at the pane and breathe with the slow ring.",
      afterReframe: "The glass clears and the night beyond is still.",
    },
  },
  open_door: {
    experience: "Tired hope after a long night",
    whyMechanic: "Walking outside ends the journey by arriving, not by solving another worry.",
    hopefulMessage: "You made it through the night. Morning is here, and you are still here.",
    completionLine: "Morning is here.",
    sketchContrast: {
      beforeFeel: "The door is ajar; gold light spills inward.",
      copingAction: "Follow the breeze onto the step.",
      afterReframe: "Dawn completes the last charcoal sketch.",
    },
  },
});
