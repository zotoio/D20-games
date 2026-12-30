import { MECHANICS, type MechanicId, STORAGE_KEYS } from "../content/index.ts";
import {
  type GameSettings,
  type NarrativeState,
  SettingsSchema,
  defaultSettings,
  safeParseNarrativeState,
  safeParseSettings,
} from "../world/index.ts";

export function loadSavedState(): NarrativeState | null {
  try {
    return safeParseNarrativeState(localStorage.getItem(STORAGE_KEYS.save));
  } catch {
    return null;
  }
}

export function persistState(state: NarrativeState): void {
  try {
    localStorage.setItem(STORAGE_KEYS.save, JSON.stringify(state));
  } catch {
    // storage unavailable
  }
}

export function clearSavedState(): void {
  try {
    localStorage.removeItem(STORAGE_KEYS.save);
  } catch {
    // ignore
  }
}

export function loadSettings(prefersReducedMotion: boolean): GameSettings {
  try {
    return safeParseSettings(localStorage.getItem(STORAGE_KEYS.settings), prefersReducedMotion);
  } catch {
    return defaultSettings(prefersReducedMotion);
  }
}

/** True only when storage holds settings that pass the schema and name a graphics quality. */
export function hasSavedGraphicsQuality(): boolean {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.settings);
    if (!raw) return false;
    const parsed: unknown = JSON.parse(raw);
    if (!SettingsSchema.safeParse(parsed).success) return false;
    return typeof parsed === "object" && parsed !== null && Object.hasOwn(parsed, "graphicsQuality");
  } catch {
    return false;
  }
}

export function persistSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

export function loadSeenHelpChapters(): Set<MechanicId> {
  const out = new Set<MechanicId>();
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.seenHelp);
    if (!raw) return out;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return out;
    for (const item of parsed) {
      if (typeof item === "string" && item in MECHANICS) {
        out.add(item as MechanicId);
      }
    }
  } catch {
    // storage unavailable or corrupt
  }
  return out;
}

export function persistSeenHelpChapters(ids: Iterable<MechanicId>): void {
  try {
    localStorage.setItem(STORAGE_KEYS.seenHelp, JSON.stringify([...ids]));
  } catch {
    // ignore
  }
}

export function clearSeenHelpChapters(): void {
  try {
    localStorage.removeItem(STORAGE_KEYS.seenHelp);
  } catch {
    // ignore
  }
}
