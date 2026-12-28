import { STORAGE_KEYS } from "../content/index.ts";
import {
  type GameSettings,
  type NarrativeState,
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

export function persistSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
  } catch {
    // ignore
  }
}
