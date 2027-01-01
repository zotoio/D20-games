import table from "./ally-barks.json";
import { BARK_CATEGORIES, type AllySpeaker, type BarkCategory } from "./betrayal.ts";

export const ALLY_BARKS = table as Record<AllySpeaker, Record<BarkCategory, readonly string[]>>;

export function barkLines(speaker: AllySpeaker, category: BarkCategory): readonly string[] {
  return ALLY_BARKS[speaker][category];
}

export function barkLine(speaker: AllySpeaker, category: BarkCategory, index: number): string {
  const lines = barkLines(speaker, category);
  return lines[((index % lines.length) + lines.length) % lines.length]!;
}

export function barkCount(): number {
  let n = 0;
  for (const speaker of Object.values(ALLY_BARKS)) {
    for (const category of BARK_CATEGORIES) n += speaker[category].length;
  }
  return n;
}
