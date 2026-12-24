/** How one machine stays up, moves vertically and animates. Add one here, then list it in index.ts. */
export interface Chassis {
  /** Height above the ground it is placed at. */
  readonly lift: number;
  /** Height above its base from which it looks for walls. */
  readonly probe: number;
  /** Ignores water and drops. */
  readonly flies: boolean;
  /** Settles its height after the sideways move. */
  move(dt: number): void;
  /** `fwd` and `side` are its speed in its own frame. */
  pose(dt: number, fwd: number, side: number, aimPitch: number): void;
}
