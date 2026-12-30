/** Data-driven Final Mower Wave bursts so simulation code never hardcodes spawn counts. */
export interface FinalWaveBurst {
  readonly delaySec: number;
  readonly mulchers: number;
  readonly trimmers: number;
}

export const FINAL_WAVE_BURSTS: readonly FinalWaveBurst[] = [
  { delaySec: 0, mulchers: 1, trimmers: 2 },
  { delaySec: 9, mulchers: 0, trimmers: 1 },
];
