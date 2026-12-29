import { idsOf, table } from "@demos/core";
import type { EmotionalState } from "./palette.ts";

export type EndingId = "shared_harbour" | "honest_morning" | "borrowed_loop" | "quiet_fracture";

export interface EndingMeta {
  readonly order: number;
  readonly emotion: EmotionalState;
  readonly accentMunsell: string;
}

export const ENDINGS = table<EndingId, EndingMeta>({
  shared_harbour: {
    order: 1,
    emotion: "grounded",
    accentMunsell: "5GY 5.4/5.2",
  },
  honest_morning: {
    order: 2,
    emotion: "grounded",
    accentMunsell: "2.5YR 5.6/5.4",
  },
  borrowed_loop: {
    order: 3,
    emotion: "dissociated",
    accentMunsell: "5BG 5.2/4.4",
  },
  quiet_fracture: {
    order: 4,
    emotion: "unspoken_storm",
    accentMunsell: "5PB 4.2/5.0",
  },
});

export const ENDING_IDS: readonly EndingId[] = idsOf(ENDINGS);
