export const BANDS = 16;

/** What the music is doing right now. Everything runs 0 to 1. The audio writes it and the picture reads it. */
export interface Beat {
  /** 1 on the beat, falling away. */
  pulse: number;
  bass: number;
  mid: number;
  high: number;
  /** Loudness from the lowest notes to the highest. */
  bands: Float32Array;
}

export const stillBeat = (): Beat => ({ pulse: 0, bass: 0, mid: 0, high: 0, bands: new Float32Array(BANDS) });
