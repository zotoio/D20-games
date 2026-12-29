import { table } from "@demos/core";
import type { MechanicId } from "./acts.ts";
import type { GestureHintKind } from "./visuals.ts";

export type HelpObjectGlyphId =
  | "cafe_table"
  | "split_doors"
  | "bus_shelter"
  | "print_drums"
  | "street_signs"
  | "storm_clouds"
  | "door_plates"
  | "brass_dials"
  | "stair_gap"
  | "patch_board"
  | "scent_wisp"
  | "ink_tiles"
  | "mirror_quay"
  | "voice_jar"
  | "cave_cairn"
  | "tally_rack"
  | "lighthouse_lens"
  | "pocket_watch"
  | "orbit_rings";

export type HelpGoalGlyphId =
  | "open_space"
  | "merged_arch"
  | "kerb_anchor"
  | "choir_wave"
  | "steady_row"
  | "clear_sun"
  | "home_fourteen"
  | "level_inland"
  | "open_attic"
  | "straight_lines"
  | "warm_window"
  | "bridged_study"
  | "solid_bridge"
  | "reed_path"
  | "mapped_cave"
  | "calm_tide"
  | "ferry_pier"
  | "shared_tea"
  | "dawn_constellation";

export interface ChapterHelpMeta {
  readonly gesture: GestureHintKind;
  readonly objectGlyph: HelpObjectGlyphId;
  readonly goalGlyph: HelpGoalGlyphId;
  readonly objectLabel: string;
  readonly goalLabel: string;
  /** At most ONE concise chapter-specific line (shown in balanced/full text density only). */
  readonly shortLine: string;
}

/**
 * Per-chapter visual-first "how to play" metadata for all 19 chapters.
 * Grounded strictly in the implemented mechanics under src/world/mechanics/act1..act5.ts.
 */
export const CHAPTER_HELP = table<MechanicId, ChapterHelpMeta>({
  booked_floor: {
    gesture: "tap",
    objectGlyph: "cafe_table",
    goalGlyph: "open_space",
    objectLabel: "Reserved booths",
    goalLabel: "3 open spaces",
    shortLine: "Tap three reserved booths to open breathing space.",
  },
  split_shift: {
    gesture: "tap",
    objectGlyph: "split_doors",
    goalGlyph: "merged_arch",
    objectLabel: "Two 21:00 rooms",
    goalLabel: "Merged doorway",
    shortLine: "Finish both rooms or tap the center to merge.",
  },
  drifting_stop: {
    gesture: "dial",
    objectGlyph: "bus_shelter",
    goalGlyph: "kerb_anchor",
    objectLabel: "Bus shelter board",
    goalLabel: "Anchored at 22:10",
    shortLine: "Turn the watch or tap the kerb to anchor 22:10.",
  },
  choir_of_machines: {
    gesture: "tap",
    objectGlyph: "print_drums",
    goalGlyph: "choir_wave",
    objectLabel: "Four print lanes",
    goalLabel: "Stray choir hums",
    shortLine: "Tap lanes on the bar or welcome stray notes.",
  },
  misheard_street: {
    gesture: "tap",
    objectGlyph: "street_signs",
    goalGlyph: "steady_row",
    objectLabel: "Crooked signs",
    goalLabel: "3 true cottages",
    shortLine: "Tap each hanging sign to reveal the real street.",
  },
  wrong_lyric_weather: {
    gesture: "tap",
    objectGlyph: "storm_clouds",
    goalGlyph: "clear_sun",
    objectLabel: "Three chorus clouds",
    goalLabel: "Clear or flood",
    shortLine: "Tap each cloud to cycle clear sky, squall, or flood.",
  },
  peeled_number: {
    gesture: "tap",
    objectGlyph: "door_plates",
    goalGlyph: "home_fourteen",
    objectLabel: "Brass doorplates",
    goalLabel: "14 on Solis door",
    shortLine: "Tap one brass plate, then another door to swap.",
  },
  one_digit: {
    gesture: "dial",
    objectGlyph: "brass_dials",
    goalGlyph: "level_inland",
    objectLabel: "Postcode tumblers",
    goalLabel: "Steady 4162",
    shortLine: "Tap above or below a dial to steer toward 4162.",
  },
  missing_stair: {
    gesture: "tap",
    objectGlyph: "stair_gap",
    goalGlyph: "open_attic",
    objectLabel: "Fourth stair gap",
    goalLabel: "Attic unbolted",
    shortLine: "Tap step 4 as someone passes to creak aloud.",
  },
  switchboard_city: {
    gesture: "tap",
    objectGlyph: "patch_board",
    goalGlyph: "straight_lines",
    objectLabel: "Crossed brass jacks",
    goalLabel: "4 straight cords",
    shortLine: "Tap a top jack, then its matching bottom socket.",
  },
  you_are_the_smell: {
    gesture: "drag",
    objectGlyph: "scent_wisp",
    goalGlyph: "warm_window",
    objectLabel: "Drifting scent wisp",
    goalLabel: "Kitchen sill",
    shortLine: "Drag toward the wet dog to slip under Nora's sill.",
  },
  ink_ground: {
    gesture: "trace",
    objectGlyph: "ink_tiles",
    goalGlyph: "bridged_study",
    objectLabel: "Charcoal floor grid",
    goalLabel: "Study reached",
    shortLine: "Trace floor tiles right; toggle Erase to open walls.",
  },
  symmetry_thief: {
    gesture: "tap",
    objectGlyph: "mirror_quay",
    goalGlyph: "solid_bridge",
    objectLabel: "Water reflections",
    goalLabel: "Bridge restored",
    shortLine: "Tap the water reflection columns to lift the bridge.",
  },
  salt_and_silence: {
    gesture: "tap",
    objectGlyph: "voice_jar",
    goalGlyph: "reed_path",
    objectLabel: "Scarce voice jar",
    goalLabel: "Reeds to Calum",
    shortLine: "Tap quietly to grow stepping reeds across the salt.",
  },
  echo_cartographer: {
    gesture: "tap",
    objectGlyph: "cave_cairn",
    goalGlyph: "mapped_cave",
    objectLabel: "Hidden cave cairns",
    goalLabel: "3 cairns lit",
    shortLine: "Tap near dark cairns to send chalk echo rings.",
  },
  tide_ledger: {
    gesture: "dial",
    objectGlyph: "tally_rack",
    goalGlyph: "calm_tide",
    objectLabel: "Red tally racks",
    goalLabel: "Zero bay debt",
    shortLine: "Tap the left side of each rack to lower debt.",
  },
  unreliable_lighthouse: {
    gesture: "drag",
    objectGlyph: "lighthouse_lens",
    goalGlyph: "ferry_pier",
    objectLabel: "Lighthouse beam",
    goalLabel: "Ferry docked",
    shortLine: "Drag the beam onto the mail ferry; toggle lens width.",
  },
  borrowed_hours: {
    gesture: "hold",
    objectGlyph: "pocket_watch",
    goalGlyph: "shared_tea",
    objectLabel: "Pocket watch & tea",
    goalLabel: "3 beats spoken",
    shortLine: "Answer three beats across the table; watch rewinds remember.",
  },
  local_gravity_garden: {
    gesture: "tap",
    objectGlyph: "orbit_rings",
    goalGlyph: "dawn_constellation",
    objectLabel: "Three orbit rings",
    goalLabel: "3 steady orbits",
    shortLine: "Pick stone, rain, or thyme and tap separate outer rings.",
  },
});
