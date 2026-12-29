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
  readonly shortLine: string;
}

export const CHAPTER_HELP = table<MechanicId, ChapterHelpMeta>({
  unquiet_bed: {
    gesture: "hold",
    objectGlyph: "pocket_watch",
    goalGlyph: "warm_window",
    objectLabel: "Bedroom window",
    goalLabel: "Settled glass",
    shortLine: "Follow the breeze to the window, then hold to breathe.",
  },
  crowded_table: {
    gesture: "tap",
    objectGlyph: "cafe_table",
    goalGlyph: "open_space",
    objectLabel: "Crowded table",
    goalLabel: "Clear lamp",
    shortLine: "Tap each glowing piece and set it on the waiting shelf.",
  },
  dark_hall: {
    gesture: "tap",
    objectGlyph: "street_signs",
    goalGlyph: "steady_row",
    objectLabel: "Dark windows",
    goalLabel: "Three lit panes",
    shortLine: "Walk the hall and tap each dark window to light it.",
  },
  storm_pane: {
    gesture: "hold",
    objectGlyph: "storm_clouds",
    goalGlyph: "clear_sun",
    objectLabel: "Rain on glass",
    goalLabel: "Clear pane",
    shortLine: "Stand at the pane and hold to breathe with the slow ring.",
  },
  open_door: {
    gesture: "tap",
    objectGlyph: "split_doors",
    goalGlyph: "dawn_constellation",
    objectLabel: "Open door",
    goalLabel: "Dawn step",
    shortLine: "Follow the breeze through the open door into morning.",
  },
});
