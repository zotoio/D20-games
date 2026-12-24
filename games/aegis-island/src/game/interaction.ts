export interface Prompt {
  /** Empty when nothing would happen. */
  key: string;
  text: string;
  use: () => void;
}

/** Offers something at a point. `make` only runs for the best candidate so far, and may still decline. */
export type Offer = (x: number, y: number, z: number, reach: number, make: () => Prompt | null) => void;
