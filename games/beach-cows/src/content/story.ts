/** Playable story chapters for Beach Cows (farm breakfast -> beach contest -> Golden Bell). */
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
    prompt: "Pick up hay, feed a cow (E), and brush their coat (F) to boost friendship & value before the Seaside Fair!",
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
    prompt: "Rival farmers arrive with shotguns — feed, brush for gloss & lineage, and win the Golden Bell!",
  },
  beach_play: {
    id: "beach_play",
    title: "Golden Bell Contest",
    prompt: "Feed each cow at least twice (8 feeds total), brush for high value & calves, and beat the rivals.",
  },
  gate_open: {
    id: "gate_open",
    title: "Farm Truck Arrived",
    prompt: "The marked gate is open! Lead your glossy herd to the north gate before high tide.",
  },
  ending: {
    id: "ending",
    title: "Golden Bell!",
    prompt: "Your prized herd wins the Golden Bell — and a cow chases off a sneaky seagull!",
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
