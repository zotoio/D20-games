/** Playable story chapters for Beach Cows (farm breakfast → beach contest → Golden Bell). */
export type Chapter =
  | "farm_feed"
  | "gull_raid"
  | "coast_path"
  | "beach_arrive"
  | "beach_play"
  | "gate_open"
  | "ending";

export interface ChapterBeat {
  readonly id: Chapter;
  readonly title: string;
  readonly prompt: string;
}

/** Ordered narrative beats the player walks through before and during the contest. */
export const CHAPTERS = {
  farm_feed: {
    id: "farm_feed",
    title: "Farm Breakfast",
    prompt: "Pick up hay and feed a cow — you're heading to the Seaside Fair for the Golden Bell!",
  },
  gull_raid: {
    id: "gull_raid",
    title: "Seagull Raid!",
    prompt: "Seagulls stole the hay! Follow the cows through the open gate as they chase the thieves.",
  },
  coast_path: {
    id: "coast_path",
    title: "Coastal Path",
    prompt: "Dash (Space) down the path and grab seaweed washed up on the rocks.",
  },
  beach_arrive: {
    id: "beach_arrive",
    title: "Seaside Fair Beach",
    prompt: "Rival farmers arrive with shotguns — the Golden Bell contest is on!",
  },
  beach_play: {
    id: "beach_play",
    title: "Golden Bell Contest",
    prompt: "Feed each cow at least twice (8 feeds total) and beat the rivals' score.",
  },
  gate_open: {
    id: "gate_open",
    title: "Farm Truck Arrived",
    prompt: "The marked gate is open! Lead your cows to the north gate before high tide.",
  },
  ending: {
    id: "ending",
    title: "Golden Bell!",
    prompt: "Your herd wins the Golden Bell — and a cow chases off a sneaky seagull!",
  },
} as const satisfies Record<Chapter, ChapterBeat>;

export const CHAPTER_ORDER: readonly Chapter[] = [
  "farm_feed",
  "gull_raid",
  "coast_path",
  "beach_arrive",
  "beach_play",
  "gate_open",
  "ending",
];
