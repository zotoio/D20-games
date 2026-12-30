import type { EndingId } from "../content/index.ts";

export interface EndingCopy {
  readonly title: string;
  readonly subtitle: string;
  readonly summary: string;
  readonly paragraphs: readonly string[];
  readonly closingLine: string;
}

export const ENDING_COPY: Readonly<Record<EndingId, EndingCopy>> = {
  dawn: {
    title: "Morning",
    subtitle: "The night is behind you",
    summary:
      "You walked one sleepless night through a small coastal home. Each room asked for one small act, and dawn arrived without asking you to finish every worry.",
    paragraphs: [
      "The bedroom window is quiet. The kitchen table is clear enough. Three hall windows still hold a warm neighbouring glow, and the rain has left the glass.",
      "On the step the air is cooler and gold. The house behind you is not perfect. It is simply morning, and you are still here.",
    ],
    closingLine: "“The kettle can wait. Come see the light.”",
  },
};

export function buildEndingMemoryNotes(_flags?: {
  readonly truthsSpoken?: number;
  readonly debtsSettled?: number;
  readonly halvesReunited?: boolean;
  readonly hoursBorrowed?: number;
  readonly roomsRemembered?: readonly string[];
  readonly noraRewinds?: number;
}): readonly string[] {
  return ["The night asked for small acts, and morning came."];
}
