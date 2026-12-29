import { z } from "zod";
import { QUALITY_OVERRIDES, QUALITY_PRESETS, type QualityOverride, type QualityPresetId } from "./types.ts";

export const QualityPresetSchema = z.enum(QUALITY_PRESETS);
export const QualityOverrideSchema = z.enum(QUALITY_OVERRIDES);

const PersistedOverrideSchema = z.strictObject({
  version: z.literal(1),
  override: QualityOverrideSchema,
});

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Strict parser for persisted quality overrides; returns "auto" on any invalid payload. */
export function parseQualityOverride(raw: unknown): QualityOverride {
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed.startsWith("{")) {
      try {
        const parsed = PersistedOverrideSchema.safeParse(JSON.parse(trimmed));
        return parsed.success ? parsed.data.override : "auto";
      } catch {
        return "auto";
      }
    }
    const legacy = trimmed.toLowerCase();
    if (legacy === "standard") return "medium";
    const direct = QualityOverrideSchema.safeParse(legacy);
    return direct.success ? direct.data : "auto";
  }
  const direct = QualityOverrideSchema.safeParse(raw);
  return direct.success ? direct.data : "auto";
}

export function normalizePresetId(raw: unknown, fallback: QualityPresetId = "ultra"): QualityPresetId {
  if (typeof raw === "string") {
    const lower = raw.trim().toLowerCase();
    if (lower === "standard") return "medium";
    const parsed = QualityPresetSchema.safeParse(lower);
    return parsed.success ? parsed.data : fallback;
  }
  return fallback;
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

export function loadQualityOverride(storageKey: string, storage: StorageLike | null = defaultStorage()): QualityOverride {
  if (!storage) return "auto";
  try {
    const raw = storage.getItem(storageKey);
    return raw === null ? "auto" : parseQualityOverride(raw);
  } catch {
    return "auto";
  }
}

export function saveQualityOverride(
  storageKey: string,
  override: QualityOverride,
  storage: StorageLike | null = defaultStorage(),
): boolean {
  const checked = QualityOverrideSchema.safeParse(override);
  if (!checked.success || !storage) return false;
  try {
    storage.setItem(storageKey, JSON.stringify({ version: 1, override: checked.data }));
    return true;
  } catch {
    return false;
  }
}
