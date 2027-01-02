/** Vocal events driven by behaviour and pain. */
export type VocalEvent =
  | "idle"
  | "alert"
  | "flee"
  | "threat"
  | "attack"
  | "painLight"
  | "painHeavy"
  | "distress"
  | "death"
  | "herd";

export const VOCAL_EVENTS: readonly VocalEvent[] = ["idle", "alert", "flee", "threat", "attack", "painLight", "painHeavy", "distress", "death", "herd"];

/** Maps a behaviour mood onto the call an animal makes while in that mood. */
export function moodVocal(mood: string): VocalEvent | null {
  if (mood === "rest" || mood === "graze" || mood === "roam" || mood === "feed") return "idle";
  if (mood === "alert") return "alert";
  if (mood === "flee") return "flee";
  if (mood === "stalk") return "threat";
  if (mood === "attack") return "attack";
  return null;
}

/** Pain scales with damage and remaining health. */
export function painVocal(amount: number, hp: number, maxHp: number): VocalEvent {
  const ratio = hp / Math.max(1, maxHp);
  if (ratio < 0.32) return "distress";
  if (amount >= Math.max(8, maxHp * 0.18)) return "painHeavy";
  return "painLight";
}

export function vocalSound(speciesId: string, event: VocalEvent): string {
  return `wild-${speciesId}-${event}`;
}

export function vocalGain(event: VocalEvent, mobile: boolean): number {
  const base = event === "idle" ? 0.5 : event === "distress" ? 0.92 : event === "death" || event === "painHeavy" ? 1.05 : event === "painLight" || event === "alert" ? 0.88 : event === "flee" ? 0.74 : 0.56;
  return mobile ? base * 0.82 : base;
}
