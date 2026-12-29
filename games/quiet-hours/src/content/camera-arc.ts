import { table } from "@demos/core";
import type { MechanicId } from "./acts.ts";

/**
 * Authored first-person camera framing profiles across Saltmere's 5 Acts.
 * Mara is ALWAYS in true 3D first-person with her swinging brass lantern and charcoal holder
 * visible in the foreground; subtle eye-height, lean-in, pitch, and FOV shifts express each
 * chapter's emotional weight without ever breaking first-person immersion.
 */
export type CameraArcProfile =
  | "fp_standing"
  | "fp_intimate"
  | "fp_seated"
  | "fp_lookup"
  | "fp_overlook";

export interface CameraProfileDef {
  readonly label: string;
  readonly basePos: readonly [number, number, number];
  readonly baseYaw: number;
  readonly basePitch: number;
  readonly fovDesktop: number;
  readonly fovPortrait: number;
  /** Always high (0.88–1.0) so Mara's lantern & charcoal hand stay present in first person. */
  readonly fpPresence: number;
  readonly whyFraming: string;
}

export const CAMERA_PROFILES = table<CameraArcProfile, CameraProfileDef>({
  fp_standing: {
    label: "Standing First-Person",
    basePos: [0, 1.62, 1.8],
    baseYaw: 0,
    basePitch: -0.04,
    fovDesktop: 62,
    fovPortrait: 78,
    fpPresence: 0.96,
    whyFraming: "Grounded eye-level presence walking through Saltmere with lantern in hand.",
  },
  fp_intimate: {
    label: "Close First-Person",
    basePos: [0, 1.56, 1.35],
    baseYaw: 0,
    basePitch: -0.06,
    fovDesktop: 60,
    fovPortrait: 76,
    fpPresence: 1.0,
    whyFraming: "Leaning close inside the room so crowded tasks and small turns feel physical.",
  },
  fp_seated: {
    label: "Seated First-Person",
    basePos: [0, 1.28, -2.55],
    baseYaw: 0,
    basePitch: 0.02,
    fovDesktop: 60,
    fovPortrait: 76,
    fpPresence: 0.9,
    whyFraming: "Sitting eye-level across the kitchen table from Nora to stay present in the moment.",
  },
  fp_lookup: {
    label: "Upward First-Person",
    basePos: [0, 1.55, 2.2],
    baseYaw: 0,
    basePitch: 0.06,
    fovDesktop: 64,
    fovPortrait: 80,
    fpPresence: 0.92,
    whyFraming: "Looking up from the lane or pier toward storm clouds, attic stairs, or the lighthouse beam.",
  },
  fp_overlook: {
    label: "Parapet First-Person",
    basePos: [0, 1.88, 2.35],
    baseYaw: 0,
    basePitch: -0.1,
    fovDesktop: 62,
    fovPortrait: 78,
    fpPresence: 0.92,
    whyFraming: "Standing at a raised stone rail or jetty edge overlooking water, flagstones, or dawn orbits.",
  },
});

export interface ChapterCameraArc {
  readonly profile: CameraArcProfile;
  readonly posOffset?: readonly [number, number, number];
  readonly pitchOffset?: number;
}

export const CHAPTER_CAMERA_ARC = table<MechanicId, ChapterCameraArc>({
  // Act I — Carry Less
  booked_floor: { profile: "fp_intimate", posOffset: [0, 0.14, 0.65], pitchOffset: -0.04 },
  split_shift: { profile: "fp_standing", posOffset: [0, 0.12, 1.1] },
  drifting_stop: { profile: "fp_standing", posOffset: [0, 0.08, 0.95] },
  choir_of_machines: { profile: "fp_standing", posOffset: [0, 0.1, 0.7] },

  // Act II — Say It Plain (standing right in the cobblestone street looking at all 3 cottages/signs)
  misheard_street: { profile: "fp_lookup", posOffset: [0, 0.08, 1.35], pitchOffset: -0.04 },
  wrong_lyric_weather: { profile: "fp_lookup", posOffset: [0, 0.08, 1.65], pitchOffset: 0.02 },
  peeled_number: { profile: "fp_standing", posOffset: [0, 0.08, 1.35] },
  one_digit: { profile: "fp_intimate", posOffset: [0, 0.14, 0.35], pitchOffset: 0.04 },
  missing_stair: { profile: "fp_lookup", posOffset: [-0.2, 0.12, 0.2], pitchOffset: 0.02 },

  // Act III — Find Your Shape
  switchboard_city: { profile: "fp_intimate", posOffset: [0, 0.16, 0.55], pitchOffset: 0.06 },
  you_are_the_smell: { profile: "fp_standing", posOffset: [0, 0.04, 1.05] },
  ink_ground: { profile: "fp_overlook", posOffset: [0, 0.72, 1.35], pitchOffset: -0.18 },
  symmetry_thief: { profile: "fp_overlook", posOffset: [0, -0.08, 0.65], pitchOffset: 0.02 },

  // Act IV — Keep What Matters
  salt_and_silence: { profile: "fp_standing", posOffset: [0, 0.08, 0.85] },
  echo_cartographer: { profile: "fp_standing", posOffset: [0, 0.05, 0.75] },
  tide_ledger: { profile: "fp_standing", posOffset: [0, 0.12, 0.65] },
  unreliable_lighthouse: { profile: "fp_overlook", posOffset: [0, 0.12, 1.05], pitchOffset: 0.04 },

  // Act V — Come Home
  borrowed_hours: { profile: "fp_seated" },
  local_gravity_garden: { profile: "fp_overlook", posOffset: [0, 0.12, 0.85], pitchOffset: 0.06 },
});
