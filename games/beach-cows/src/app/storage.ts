import { BeachCowsSaveSchema, DEFAULT_SAVE, SAVE_STORAGE_KEY, type BeachCowsSave } from "../content/rules.ts";

/** Reads persisted save data through the strict Zod schema, falling back cleanly on corrupt or unavailable storage. */
export function loadSave(storage: Pick<Storage, "getItem"> | null | undefined = safeStorage()): BeachCowsSave {
  if (!storage) return { ...DEFAULT_SAVE };
  try {
    const raw = storage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE };
    const parsed = BeachCowsSaveSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : { ...DEFAULT_SAVE };
  } catch {
    return { ...DEFAULT_SAVE };
  }
}

/** Writes validated save data to storage without throwing in restricted browser contexts. */
export function writeSave(save: BeachCowsSave, storage: Pick<Storage, "setItem"> | null | undefined = safeStorage()): void {
  if (!storage) return;
  try {
    const valid = BeachCowsSaveSchema.parse(save);
    storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(valid));
  } catch {
    // Ignore storage quota or private-browsing errors.
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}
