import { table } from "@demos/core";
import type { ActId, MechanicId } from "./acts.ts";

export type GestureHintKind = "tap" | "drag" | "trace" | "dial" | "hold";

export interface ActVisualMeta {
  readonly shortTitle: string;
  readonly motif: "carry" | "say" | "shape" | "keep" | "home";
}

export const ACT_VISUALS = table<ActId, ActVisualMeta>({
  act1: { shortTitle: "Carry Less", motif: "carry" },
  act2: { shortTitle: "Say It Plain", motif: "say" },
  act3: { shortTitle: "Find Your Shape", motif: "shape" },
  act4: { shortTitle: "Keep What Matters", motif: "keep" },
  act5: { shortTitle: "Come Home", motif: "home" },
});

export interface ChoiceVisualMeta {
  readonly shortLabel: string;
  readonly icon: string;
}

export interface ChapterVisualMeta {
  readonly goalIcon: string;
  readonly goalShort: string; // 2-4 words max for minimal mode
  readonly doneShort: string; // 2-3 words max when chapter lantern lights
  readonly gesture: GestureHintKind;
  readonly npcKind: "tomas" | "hale" | "hector" | "nora" | "elinor" | "calum";
  /** Scene action ids without a direct canvas pointer equivalent (always shown on touch in minimal mode). */
  readonly minimalActions?: readonly string[];
  /** Show the live featured dialogue line even in minimal mode (e.g. Nora's rewind memory). */
  readonly showFeaturedDialogue?: boolean;
  readonly choices: Readonly<Record<string, ChoiceVisualMeta>>;
}

export const CHAPTER_VISUALS = table<MechanicId, ChapterVisualMeta>({
  booked_floor: {
    goalIcon: "○",
    goalShort: "Clear 3 tables",
    doneShort: "Room to breathe",
    gesture: "tap",
    npcKind: "tomas",
    choices: {
      honest_gaps: { shortLabel: "Leave space", icon: "○" },
      cram_every_seat: { shortLabel: "Fill every seat", icon: "■" },
    },
  },
  split_shift: {
    goalIcon: "⇄",
    goalShort: "Merge or finish",
    doneShort: "One coat again",
    gesture: "tap",
    npcKind: "tomas",
    minimalActions: ["switch_half", "work_active", "cancel_clash"],
    choices: {
      reunite_shift: { shortLabel: "Merge halves", icon: "◉" },
      keep_split: { shortLabel: "Stay split", icon: "◐" },
    },
  },
  drifting_stop: {
    goalIcon: "◔",
    goalShort: "Set bus to 22:10",
    doneShort: "Back on kerb",
    gesture: "dial",
    npcKind: "hale",
    choices: {
      honest_timetable: { shortLabel: "Post 22:10", icon: "●" },
      comforting_lie: { shortLabel: "Keep early", icon: "◌" },
    },
  },
  choir_of_machines: {
    goalIcon: "♪",
    goalShort: "Tap the beat",
    doneShort: "Choir awakened",
    gesture: "tap",
    npcKind: "hector",
    choices: {
      embrace_choir: { shortLabel: "Keep stray notes", icon: "♪" },
      drill_perfection: { shortLabel: "Strict tempo", icon: "≡" },
    },
  },
  misheard_street: {
    goalIcon: "⌂",
    goalShort: "Flip 3 signs",
    doneShort: "True terrace",
    gesture: "tap",
    npcKind: "nora",
    choices: {
      sing_real_street: { shortLabel: "Real street", icon: "⌂" },
      keep_misheard_charm: { shortLabel: "Keep myth", icon: "☁" },
    },
  },
  wrong_lyric_weather: {
    goalIcon: "☂",
    goalShort: "Shift 3 clouds",
    doneShort: "Sky shifts",
    gesture: "tap",
    npcKind: "nora",
    choices: {
      clear_the_squall: { shortLabel: "Clear sky", icon: "☼" },
      flood_for_cellar: { shortLabel: "Float key", icon: "≈" },
    },
  },
  peeled_number: {
    goalIcon: "№",
    goalShort: "Return brass 14",
    doneShort: "Home is 14",
    gesture: "tap",
    npcKind: "nora",
    choices: {
      restore_fourteen: { shortLabel: "Restore 14", icon: "⌂" },
      swap_homes: { shortLabel: "Trade doors", icon: "⇄" },
    },
  },
  one_digit: {
    goalIcon: "⟳",
    goalShort: "Roll to 4162",
    doneShort: "Safe inland",
    gesture: "dial",
    npcKind: "nora",
    choices: {
      steady_postcode: { shortLabel: "Inland 4162", icon: "⌂" },
      edge_of_sea: { shortLabel: "Cliff 4189", icon: "≈" },
    },
  },
  missing_stair: {
    goalIcon: "▟",
    goalShort: "Creak step 4",
    doneShort: "Attic opened",
    gesture: "tap",
    npcKind: "nora",
    choices: {
      let_nora_notice: { shortLabel: "Show Nora", icon: "✦" },
      only_strangers_fall: { shortLabel: "Hide it", icon: "◇" },
    },
  },
  switchboard_city: {
    goalIcon: "⌖",
    goalShort: "Match 4 cords",
    doneShort: "Lines clear",
    gesture: "tap",
    npcKind: "elinor",
    choices: {
      honest_patch: { shortLabel: "Direct lines", icon: "═" },
      detour_patch: { shortLabel: "Keep detour", icon: "╳" },
    },
  },
  you_are_the_smell: {
    goalIcon: "≈",
    goalShort: "Drift to window",
    doneShort: "Inside warm",
    gesture: "drag",
    npcKind: "elinor",
    choices: {
      enter_kitchen_seen: { shortLabel: "Enter warm", icon: "♨" },
      fade_in_rain: { shortLabel: "Stay outside", icon: "⋮" },
    },
  },
  ink_ground: {
    goalIcon: "✎",
    goalShort: "Draw floor right",
    doneShort: "Study reached",
    gesture: "trace",
    npcKind: "elinor",
    minimalActions: ["toggle_erase"],
    choices: {
      draw_to_study: { shortLabel: "Keep bridge", icon: "─" },
      erase_around_it: { shortLabel: "Erase door", icon: "◌" },
    },
  },
  symmetry_thief: {
    goalIcon: "◇",
    goalShort: "Lift 2 reflections",
    doneShort: "Bridge mended",
    gesture: "tap",
    npcKind: "calum",
    choices: {
      accept_flawed_reflection: { shortLabel: "Keep bridge", icon: "⌒" },
      protect_the_mirror: { shortLabel: "Keep mirror", icon: "═" },
    },
  },
  salt_and_silence: {
    goalIcon: "◦",
    goalShort: "Grow reeds right",
    doneShort: "Crossed gently",
    gesture: "tap",
    npcKind: "calum",
    choices: {
      measured_voice: { shortLabel: "Save voice", icon: "◦" },
      empty_the_well: { shortLabel: "Pour all out", icon: "●" },
    },
  },
  echo_cartographer: {
    goalIcon: "◎",
    goalShort: "Light 3 cairns",
    doneShort: "Cave mapped",
    gesture: "tap",
    npcKind: "calum",
    choices: {
      map_every_cairn: { shortLabel: "Keep map", icon: "◎" },
      hug_the_dark: { shortLabel: "Leave quiet", icon: "·" },
    },
  },
  tide_ledger: {
    goalIcon: "≈",
    goalShort: "Lower red tallies",
    doneShort: "Tide calm",
    gesture: "dial",
    npcKind: "calum",
    choices: {
      settle_the_ledger: { shortLabel: "Square tide", icon: "═" },
      defer_the_debt: { shortLabel: "Defer debt", icon: "▲" },
    },
  },
  unreliable_lighthouse: {
    goalIcon: "☼",
    goalShort: "Light ferry home",
    doneShort: "Ferry docked",
    gesture: "drag",
    npcKind: "calum",
    minimalActions: ["toggle_beam"],
    choices: {
      bring_one_home: { shortLabel: "Guide one", icon: "☼" },
      hold_whole_harbour: { shortLabel: "Widen lens", icon: "◌" },
    },
  },
  borrowed_hours: {
    goalIcon: "◷",
    goalShort: "Speak 3 beats",
    doneShort: "Table shared",
    gesture: "hold",
    npcKind: "nora",
    showFeaturedDialogue: true,
    minimalActions: ["answer_candid", "answer_guarded", "rewind_15m"],
    choices: {
      stay_in_present_talk: { shortLabel: "Stay here", icon: "☕" },
      leave_words_unfinished: { shortLabel: "Step away", icon: "↗" },
      rewind_until_safe: { shortLabel: "Wind back", icon: "↺" },
    },
  },
  local_gravity_garden: {
    goalIcon: "✦",
    goalShort: "Place 3 orbits",
    doneShort: "Dawn ready",
    gesture: "tap",
    npcKind: "nora",
    minimalActions: ["pick_stone", "pick_rain", "pick_seed", "launch_stable"],
    choices: {
      harvest_constellation: { shortLabel: "Greet dawn", icon: "☼" },
    },
  },
});
