import path from "node:path";

export const root = path.resolve(import.meta.dirname, "../..");
export const tmp = path.join(root, "artifacts/tmp/intro");
/** Pictures a second in the finished files. The cue sheet counts at 60. */
export const RATE = 30;
/** Frames of the cue sheet left for the last echo to die away. */
export const TAIL = 24;
