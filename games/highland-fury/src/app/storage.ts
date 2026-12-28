import { z } from "zod";

const STORAGE_KEY = "highland-fury.save.v1";

export const SaveSchema = z
  .object({
    bestFairValue: z.number().int().min(0).max(1_000_000).default(0),
    bestScore: z.number().int().min(0).max(1_000_000).default(0),
    muted: z.boolean().default(false),
    reducedMotion: z.boolean().default(false),
  })
  .strict();

export type SaveData = z.infer<typeof SaveSchema>;

const DEFAULT_SAVE: SaveData = {
  bestFairValue: 0,
  bestScore: 0,
  muted: false,
  reducedMotion: false,
};

export function loadSave(storage?: Pick<Storage, "getItem">): SaveData {
  try {
    const store = storage ?? globalThis.localStorage;
    const raw = store?.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE };
    const parsed = SaveSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : { ...DEFAULT_SAVE };
  } catch {
    return { ...DEFAULT_SAVE };
  }
}

export function writeSave(data: SaveData, storage?: Pick<Storage, "setItem">): void {
  try {
    const checked = SaveSchema.parse(data);
    const store = storage ?? globalThis.localStorage;
    store?.setItem(STORAGE_KEY, JSON.stringify(checked));
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}
