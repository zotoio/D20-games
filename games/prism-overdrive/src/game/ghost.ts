import { z } from "zod";
import { CIRCUIT_IDS } from "../content/circuits.ts";
import { CRAFT_IDS } from "../content/crafts.ts";

/** Seconds between two points of a recorded lap. */
export const GHOST_STEP = 0.1;
const MOST = 3000;

/** A recorded lap: metres along, metres across, height and heading, four numbers a point. Strict, as it comes back from storage. */
export const LapSchema = z.strictObject({
  version: z.literal(1),
  circuit: z.enum(CIRCUIT_IDS as [string, ...string[]]),
  craft: z.enum(CRAFT_IDS as [string, ...string[]]),
  seed: z.number().int().min(0).max(4294967295),
  time: z.number().positive().max(3600),
  path: z.array(z.number().finite()).max(MOST * 4).refine((p) => p.length % 4 === 0 && p.length > 0, "four numbers a point"),
});
export type Lap = z.infer<typeof LapSchema>;

/** Where the ghost is `t` seconds into its lap, or null once it is home. */
export function ghostAt(lap: Lap, t: number): { s: number; x: number; y: number; yaw: number } | null {
  const f = t / GHOST_STEP;
  const i = Math.floor(f);
  if (t < 0 || (i + 1) * 4 >= lap.path.length) return null;
  const at = (c: number) => lap.path[i * 4 + c]! + (lap.path[(i + 1) * 4 + c]! - lap.path[i * 4 + c]!) * (f - i);
  return { s: at(0), x: at(1), y: at(2), yaw: at(3) };
}

/** Writes down a lap as it is driven. */
export class Recorder {
  private path: number[] = [];

  start(): void {
    this.path = [];
  }

  note(t: number, s: number, x: number, y: number, yaw: number): void {
    const due = this.path.length / 4;
    if (due < MOST && t >= due * GHOST_STEP) this.path.push(...[s, x, y, yaw].map((v) => Math.round(v * 100) / 100));
  }

  take(): number[] {
    return this.path;
  }
}
