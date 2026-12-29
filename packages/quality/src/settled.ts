import { z } from "zod";
import { QualityPresetSchema, type StorageLike } from "./persist.ts";
import type { QualityPresetId } from "./types.ts";

const SettledSchema = z.strictObject({
  version: z.literal(1),
  fingerprint: z.string().min(1),
  preset: QualityPresetSchema,
  stepIndex: z.number().int().min(0).max(7),
});

export interface SettledLevel {
  fingerprint: string;
  preset: QualityPresetId;
  stepIndex: number;
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

/** Loads the settled Auto level for this device fingerprint. */
export function loadSettledLevel(
  storageKey: string,
  fingerprint: string,
  storage: StorageLike | null = defaultStorage(),
): SettledLevel | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(storageKey);
    if (!raw) return null;
    const parsed = SettledSchema.safeParse(JSON.parse(raw));
    if (!parsed.success || parsed.data.fingerprint !== fingerprint) return null;
    return { fingerprint: parsed.data.fingerprint, preset: parsed.data.preset, stepIndex: parsed.data.stepIndex };
  } catch {
    return null;
  }
}

/** Stores the settled Auto level for the next load of the same device. */
export function saveSettledLevel(
  storageKey: string,
  level: SettledLevel,
  storage: StorageLike | null = defaultStorage(),
): boolean {
  const checked = SettledSchema.safeParse({ version: 1, ...level });
  if (!checked.success || !storage) return false;
  try {
    storage.setItem(storageKey, JSON.stringify(checked.data));
    return true;
  } catch {
    return false;
  }
}
