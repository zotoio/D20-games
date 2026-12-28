import { z } from "zod";

export const SaveSchema = z.strictObject({
  version: z.literal(1),
  muted: z.boolean(),
  reducedMotion: z.boolean(),
  bestScore: z.number().int().min(0).max(9_999_999),
});

export type SaveData = z.infer<typeof SaveSchema>;

const STORAGE_KEY = "fury-fluff.save.v1";

export function defaultSave(prefersReducedMotion = false): SaveData {
  return {
    version: 1,
    muted: false,
    reducedMotion: prefersReducedMotion,
    bestScore: 0,
  };
}

export function loadSave(storage: Pick<Storage, "getItem"> | null, prefersReducedMotion = false): SaveData {
  const fallback = defaultSave(prefersReducedMotion);
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = SaveSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : fallback;
  } catch {
    return fallback;
  }
}

export function writeSave(storage: Pick<Storage, "setItem"> | null, data: SaveData): void {
  if (!storage) return;
  try {
    const valid = SaveSchema.parse(data);
    storage.setItem(STORAGE_KEY, JSON.stringify(valid));
  } catch {
    // Ignore private-mode storage quota errors.
  }
}
