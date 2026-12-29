import { table } from "@demos/core";
import type { MechanicId } from "./acts.ts";

/**
 * Authored camera perspective profiles across Saltmere's 5-Act emotional arc.
 * First-person view is used intentionally for intimate/claustrophobic beats (Act I burnout
 * and Act V's kitchen conversation) rather than forced across all 19 chapters — stepping back
 * into street-stage, elevated diorama, harbour vista, and dawn-orbit views makes the
 * coping perspective itself tangible.
 */
export type CameraArcProfile =
  | "fp_close"
  | "terrace_stage"
  | "diorama_high"
  | "harbour_vista"
  | "seated_table"
  | "dawn_orbit";

export interface CameraProfileDef {
  readonly label: string;
  readonly basePos: readonly [number, number, number];
  readonly baseYaw: number;
  readonly basePitch: number;
  readonly fovDesktop: number;
  readonly fovPortrait: number;
  /** 0 = Mara's FP lantern/charcoal hands tucked below frame; 1 = full intimate FP presence. */
  readonly fpPresence: number;
  readonly whyFraming: string;
}

export const CAMERA_PROFILES = table<CameraArcProfile, CameraProfileDef>({
  fp_close: {
    label: "Close First-Person",
    basePos: [0, 1.62, 1.75],
    baseYaw: 0,
    basePitch: -0.05,
    fovDesktop: 62,
    fovPortrait: 78,
    fpPresence: 0.92,
    whyFraming: "Burnout presses close; staying inside Mara's view makes clearing space physical.",
  },
  terrace_stage: {
    label: "Terrace Stage Pullback",
    basePos: [0, 2.35, 3.6],
    baseYaw: 0,
    basePitch: -0.1,
    fovDesktop: 56,
    fovPortrait: 76,
    fpPresence: 0.0,
    whyFraming: "Stepping back a pace lets you read all three signs, clouds, or doors side-by-side.",
  },
  diorama_high: {
    label: "Elevated Diorama",
    basePos: [0.35, 4.15, 4.4],
    baseYaw: 0.04,
    basePitch: -0.32,
    fovDesktop: 54,
    fovPortrait: 74,
    fpPresence: 0.0,
    whyFraming: "Dissociation hovers slightly outside the scene while you reconnect lines and ground.",
  },
  harbour_vista: {
    label: "Open Harbour Vista",
    basePos: [0, 2.65, 4.25],
    baseYaw: 0,
    basePitch: -0.13,
    fovDesktop: 58,
    fovPortrait: 76,
    fpPresence: 0.0,
    whyFraming: "Stepping onto the wide coast puts grief, scarce voice, debt, and attention in honest scale.",
  },
  seated_table: {
    label: "Shared Kitchen Table",
    basePos: [0, 1.5, 1.25],
    baseYaw: 0,
    basePitch: 0.02,
    fovDesktop: 58,
    fovPortrait: 74,
    fpPresence: 0.72,
    whyFraming: "Returning to close eye-level across from Nora keeps you present instead of rewinding.",
  },
  dawn_orbit: {
    label: "Rising Dawn Orbit",
    basePos: [0, 2.85, 4.6],
    baseYaw: 0,
    basePitch: -0.14,
    fovDesktop: 56,
    fovPortrait: 74,
    fpPresence: 0.0,
    whyFraming: "Gently pulling upward reveals small steady habits holding a whole dawn together.",
  },
});

export interface ChapterCameraArc {
  readonly profile: CameraArcProfile;
  readonly posOffset?: readonly [number, number, number];
  readonly pitchOffset?: number;
}

export const CHAPTER_CAMERA_ARC = table<MechanicId, ChapterCameraArc>({
  // Act I — Carry Less: intimate, pressing first-person
  booked_floor: { profile: "fp_close" },
  split_shift: { profile: "fp_close", posOffset: [0, 0.25, 1.0] },
  drifting_stop: { profile: "fp_close", posOffset: [0, 0.15, 0.85] },
  choir_of_machines: { profile: "fp_close", posOffset: [0, 0.1, 0.4] },

  // Act II — Say It Plain: stepped-back street-stage so all 3 cues read cleanly
  misheard_street: { profile: "terrace_stage", posOffset: [0, 0.15, 0.5] },
  wrong_lyric_weather: { profile: "terrace_stage", posOffset: [0, 0.3, 0.55], pitchOffset: 0.05 },
  peeled_number: { profile: "terrace_stage" },
  one_digit: { profile: "terrace_stage", posOffset: [0, -0.35, -0.8], pitchOffset: 0.05 },
  missing_stair: { profile: "terrace_stage", posOffset: [-0.25, 0.2, -0.2], pitchOffset: 0.03 },

  // Act III — Find Your Shape: elevated oblique diorama
  switchboard_city: { profile: "diorama_high", posOffset: [-0.35, -1.65, -0.75], pitchOffset: 0.26 },
  you_are_the_smell: { profile: "diorama_high", posOffset: [0, -0.3, 0.2] },
  ink_ground: { profile: "diorama_high", posOffset: [0, 0.35, 0.45], pitchOffset: -0.04 },
  symmetry_thief: { profile: "diorama_high", posOffset: [0, -0.8, 0.1], pitchOffset: 0.08 },

  // Act IV — Keep What Matters: wide open harbour vista
  salt_and_silence: { profile: "harbour_vista" },
  echo_cartographer: { profile: "harbour_vista", posOffset: [0, 0.2, 0.1] },
  tide_ledger: { profile: "harbour_vista", posOffset: [0, -0.25, -0.2] },
  unreliable_lighthouse: { profile: "harbour_vista", posOffset: [0, 0.1, 0.35], pitchOffset: 0.04 },

  // Act V — Come Home: intimate kitchen table -> rising dawn constellation
  borrowed_hours: { profile: "seated_table" },
  local_gravity_garden: { profile: "dawn_orbit" },
});
