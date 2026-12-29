import { table } from "@demos/core";
import type { MechanicId } from "./acts.ts";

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
    whyFraming: "Grounded eye-level presence walking through the night house.",
  },
  fp_intimate: {
    label: "Intimate First-Person",
    basePos: [0, 1.48, 1.15],
    baseYaw: 0,
    basePitch: -0.02,
    fovDesktop: 58,
    fovPortrait: 74,
    fpPresence: 1.0,
    whyFraming: "Close enough to see the window, table, or door as a reachable goal.",
  },
  fp_seated: {
    label: "Seated First-Person",
    basePos: [0, 1.22, 1.05],
    baseYaw: 0,
    basePitch: -0.06,
    fovDesktop: 56,
    fovPortrait: 72,
    fpPresence: 0.9,
    whyFraming: "Low seated view from the edge of the bed.",
  },
  fp_lookup: {
    label: "Lookup First-Person",
    basePos: [0, 1.58, 1.45],
    baseYaw: 0,
    basePitch: 0.04,
    fovDesktop: 64,
    fovPortrait: 80,
    fpPresence: 0.94,
    whyFraming: "Looking toward rain and high hall windows.",
  },
  fp_overlook: {
    label: "Parapet First-Person",
    basePos: [0, 1.88, 2.35],
    baseYaw: 0,
    basePitch: -0.1,
    fovDesktop: 62,
    fovPortrait: 78,
    fpPresence: 0.92,
    whyFraming: "Standing at the open door looking into dawn.",
  },
});

export interface ChapterCameraArc {
  readonly profile: CameraArcProfile;
  readonly posOffset?: readonly [number, number, number];
  readonly pitchOffset?: number;
}

export const CHAPTER_CAMERA_ARC = table<MechanicId, ChapterCameraArc>({
  unquiet_bed: { profile: "fp_seated", posOffset: [0, 0.08, 0.4] },
  crowded_table: { profile: "fp_intimate", posOffset: [0, 0.1, 0.45] },
  dark_hall: { profile: "fp_standing", posOffset: [0, 0.06, 0.7] },
  storm_pane: { profile: "fp_lookup", posOffset: [0, 0.08, 0.55], pitchOffset: 0.02 },
  open_door: { profile: "fp_overlook", posOffset: [0, 0.1, 0.7], pitchOffset: 0.04 },
});
