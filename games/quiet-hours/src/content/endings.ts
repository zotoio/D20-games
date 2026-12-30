import { idsOf, table } from "@demos/core";
import type { EmotionalState } from "./palette.ts";

export type EndingId = "dawn";

export interface EndingMeta {
  readonly order: number;
  readonly emotion: EmotionalState;
  readonly accentMunsell: string;
}

export const ENDINGS = table<EndingId, EndingMeta>({
  dawn: {
    order: 1,
    emotion: "grounded",
    accentMunsell: "2.5YR 5.6/5.4",
  },
});

export const ENDING_IDS: readonly EndingId[] = idsOf(ENDINGS);
