import { z } from "zod";
import { StateSchema, type State } from "./state.ts";

const VERSION = 1;
/** Far more than a real save needs. Anything longer is not one. */
const MAX_BYTES = 400_000;
const FileSchema = z.strictObject({ game: z.literal("helios-drift"), version: z.literal(VERSION), saved: z.number().finite().min(0), state: StateSchema });

export type SaveFile = z.infer<typeof FileSchema>;
export type ParsedSave = { ok: true; file: SaveFile } | { ok: false; reason: string };

export const writeSave = (state: State, saved: number): string => JSON.stringify({ game: "helios-drift", version: VERSION, saved, state } satisfies SaveFile);

/** Reads a save from storage or a file. Neither is trusted: a save that does not match exactly is refused. */
export function parseSave(text: string): ParsedSave {
  if (text.length > MAX_BYTES) return { ok: false, reason: "That file is too large to be a save." };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: "That file is not a save." };
  }
  const r = FileSchema.safeParse(raw);
  if (r.success) return { ok: true, file: r.data };
  const first = r.error.issues[0];
  return { ok: false, reason: `That save is damaged or from another version${first?.path.length ? ` (${first.path.slice(0, 4).join(".")})` : ""}.` };
}
