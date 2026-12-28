import type { MechanicId } from "../content/index.ts";
import { SCENE_NARRATIVE } from "./scenes.ts";
import type { DialogueLine } from "./voices.ts";

export interface SceneDensityCopy {
  /** Crisp 1-line poetic caption shown in Minimal mode. */
  readonly minimalCaption: string;
  /** Whisper-short diegetic affordance tucked softly in the sketchbook margin before first interaction. */
  readonly marginWhisper: string;
  /** Concise 1-line choice labels for Minimal mode, preserving full agency & clarity. */
  readonly shortChoices: Readonly<Record<string, string>>;
}

export const SCENE_DENSITY_COPY: Readonly<Record<MechanicId, SceneDensityCopy>> = {
  booked_floor: {
    minimalCaption: "In Tomas's diner, unbooked booths open straight to sea-air — hold every square, or leave honest gaps.",
    marginWhisper: "click booths to release or hold",
    shortChoices: {
      honest_gaps: "Leave three honest gaps",
      cram_every_seat: "Initial every booth solid",
    },
  },
  split_shift: {
    minimalCaption: "Two slips stamped 21:00 split Mara's coat in two — work both rooms, or cross out the clash.",
    marginWhisper: "click either room · tab switches halves",
    shortChoices: {
      reunite_shift: "Cross out the duplicate shift",
      keep_split: "Keep both halves out tonight",
    },
  },
  drifting_stop: {
    minimalCaption: "Optimistic timetables slide Stop 7 down Harbour Road toward Mrs. Hale's hydrangeas.",
    marginWhisper: "click left/right to roll timetable",
    shortChoices: {
      honest_timetable: "Post the real 22:10 bus",
      comforting_lie: "Keep the softer 21:40 board",
    },
  },
  choir_of_machines: {
    minimalCaption: "Every missed beat on Hector's night presses sprouts a stray horn or buoy-bell in the iron.",
    marginWhisper: "click press lanes or press A S D F",
    shortChoices: {
      embrace_choir: "Let the stray choir finish",
      drill_perfection: "Clamp the rollers to 4/4",
    },
  },
  misheard_street: {
    minimalCaption: "Salt Terrace shifts between a gilded misheard chorus and the real salt-pitted stone beneath.",
    marginWhisper: "click any verse banner to flip",
    shortChoices: {
      sing_real_street: "Hold the real terrace verses",
      keep_misheard_charm: "Leave the gilded chorus up",
    },
  },
  wrong_lyric_weather: {
    minimalCaption: "The sky obeys the chorus — thin the downpour, or flood the gutter to float the cellar key.",
    marginWhisper: "click chorus lines to steer rain",
    shortChoices: {
      clear_the_squall: "Clear the squall off the slates",
      flood_for_cellar: "Flood the gutter for the key",
    },
  },
  peeled_number: {
    minimalCaption: "Loose brass numerals let terrace doors quietly trade hallways, tea tins, and old debts.",
    marginWhisper: "click two doors to peel & swap",
    shortChoices: {
      restore_fourteen: "Press brass 14 back home",
      swap_homes: "Borrow No. 15 for the night",
    },
  },
  one_digit: {
    minimalCaption: "Roll one digit of 4182 to pull the terrace inland toward the bakery or hang it over surf.",
    marginWhisper: "click a postcode tumbler to dial",
    shortChoices: {
      steady_postcode: "Settle inland by the bakery (4162)",
      edge_of_sea: "Leave it perched over surf (4189)",
    },
  },
  missing_stair: {
    minimalCaption: "Everyone in No. 14 hops step four by habit — creak under Nora's heel, or stay silent.",
    marginWhisper: "click step 4 or space to creak",
    shortChoices: {
      let_nora_notice: "Creak beneath Nora's boot",
      only_strangers_fall: "Stay quiet for Nora; catch the inspector",
    },
  },
  switchboard_city: {
    minimalCaption: "Elinor's braided patch cords rearrange the street outside the frosted window in real time.",
    marginWhisper: "click a top jack, then a bottom jack",
    shortChoices: {
      honest_patch: "Wire every line straight home",
      detour_patch: "Keep the muffled detours plugged",
    },
  },
  you_are_the_smell: {
    minimalCaption: "Drift as cedar smoke on alley wind — cling to wet wool past the sill, or thin in the rain.",
    marginWhisper: "drag or arrows to drift east",
    shortChoices: {
      enter_kitchen_seen: "Linger indoors by Nora's kettle",
      fade_in_rain: "Thin out in the alley drizzle",
    },
  },
  ink_ground: {
    minimalCaption: "Charcoal boots lay solid floor in the archive; erasing opens brick walls into Father's study.",
    marginWhisper: "drag to draw floor · space erases",
    shortChoices: {
      draw_to_study: "Sketch across to Father's study",
      erase_around_it: "Seal the doorway and walk on",
    },
  },
  symmetry_thief: {
    minimalCaption: "Pull reflections out of slack harbour water to mend the bridge — each theft scars the mirror.",
    marginWhisper: "click water reflections to pull up",
    shortChoices: {
      accept_flawed_reflection: "Walk the real bridge, leave the scar",
      protect_the_mirror: "Return reflections, keep mirror whole",
    },
  },
  salt_and_silence: {
    minimalCaption: "Quiet words from Mara's glass jar sprout salt-reeds across the dark flats toward Calum's lamp.",
    marginWhisper: "click ahead or space to speak softly",
    shortChoices: {
      measured_voice: "Cross quietly with breath left",
      empty_the_well: "Spend the whole jar shouting",
    },
  },
  echo_cartographer: {
    minimalCaption: "Call out in the chalk dark to sketch cave walls — then step aside before echo-hunters arrive.",
    marginWhisper: "click cave or space to shout echo",
    shortChoices: {
      map_every_cairn: "Chart all three cairns",
      hug_the_dark: "Slip out silently in the dark",
    },
  },
  tide_ledger: {
    minimalCaption: "Balance herring, salt, and salvage with the bay before red ochre climbs the slipway.",
    marginWhisper: "click left/right on rows to balance",
    shortChoices: {
      settle_the_ledger: "Square the ledger with the bay",
      defer_the_debt: "Roll the deficit into winter",
    },
  },
  unreliable_lighthouse: {
    minimalCaption: "In Saltmere fog, hulls stay solid only while lit — guide one ferry cleanly, or strain the lens.",
    marginWhisper: "drag to aim beam · space widens",
    shortChoices: {
      bring_one_home: "Hold steady on the mail ferry",
      hold_whole_harbour: "Widen the lens for all three",
    },
  },
  borrowed_hours: {
    minimalCaption: "Sit across from Nora with a brass pocket watch — you can rewind any answer, yet she remembers.",
    marginWhisper: "click watch to rewind · 1 / 2 replies",
    shortChoices: {
      stay_in_present_talk: "Turn the watch face-down",
      leave_words_unfinished: "Leave the mugs and climb upstairs",
      rewind_until_safe: "Keep rewinding until it feels smooth",
    },
  },
  local_gravity_garden: {
    minimalCaption: "Give beach stone, rainwater, and winter thyme room to orbit Father's rooftop clay lantern.",
    marginWhisper: "click an outer orbit ring to launch",
    shortChoices: {
      harvest_constellation: "Meet first light",
    },
  },
};

export interface BeatPresentation {
  readonly leadText: string;
  readonly dialogue: readonly DialogueLine[];
  readonly showChoiceDetail: boolean;
  readonly canExpand: boolean;
}

/**
 * Resolves the exact caption and dialogue slice for `"minimal" | "balanced" | "full"`.
 * In `"minimal"` mode, preserves live reactive dialogue on scenes where NPC dialogue mutates mid-scene
 * (such as Nora remembering rewinds in Borrowed Hours) while keeping everything else crisp and ethereal.
 */
export function resolveBeatPresentation(
  sceneId: MechanicId,
  density: "minimal" | "balanced" | "full",
  halvesReunited: boolean,
  liveDialogue: readonly DialogueLine[],
  expanded: boolean,
): BeatPresentation {
  const effective = expanded ? "full" : density;
  const narrative = SCENE_NARRATIVE[sceneId];
  const dense = SCENE_DENSITY_COPY[sceneId];
  const fullOpening = !halvesReunited && narrative.splitOpening ? narrative.splitOpening : narrative.opening;

  if (effective === "full") {
    return {
      leadText: fullOpening,
      dialogue: liveDialogue,
      showChoiceDetail: true,
      canExpand: density !== "full",
    };
  }

  if (effective === "balanced") {
    // Core opening + up to 2 crisp dialogue exchanges (or latest 2 live exchanges in Borrowed Hours)
    const slice = liveDialogue.length > 2 ? liveDialogue.slice(-2) : liveDialogue;
    return {
      leadText: fullOpening,
      dialogue: slice,
      showChoiceDetail: false,
      canExpand: true,
    };
  }

  // Minimal (default): single poetic 1-line caption, plus Nora's latest reactive line if dialogue mutated dynamically
  const isDynamicDialogue = liveDialogue !== narrative.dialogue && liveDialogue.length > 0;
  const dynamicTail = isDynamicDialogue ? liveDialogue.slice(-1) : [];
  return {
    leadText: dense.minimalCaption,
    dialogue: dynamicTail,
    showChoiceDetail: false,
    canExpand: true,
  };
}
