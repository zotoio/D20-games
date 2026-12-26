import { clamp } from "@demos/core";

export interface Dot {
  x: number;
  y: number;
}

/** What one look at the player's hands says. */
export interface Reading {
  /** -1 left to 1 right. */
  steer: number;
  pinch: boolean;
  fist: boolean;
}

/** Numbers of the hand model's points. */
const [WRIST, THUMB, INDEX, MIDDLE] = [0, 4, 8, 9];
const TIPS = [8, 12, 16, 20];
/** Tilt for full lock, in radians, and the share of it round the middle that does nothing. */
const FULL = 0.72;
const DEAD = 0.12;
/** A pinch starts under the first and ends over the second, in lengths of the palm, so it does not flicker between. */
const PINCH = { on: 0.3, off: 0.45 };

/** Drops the middle of a stick's travel and stretches what is left back over the whole range. */
export function deadZone(v: number, dead: number): number {
  const a = Math.abs(v);
  return a <= dead || !Number.isFinite(v) ? 0 : clamp(Math.sign(v) * ((a - dead) / (1 - dead)), -1, 1);
}

const apart = (a: Dot, b: Dot, aspect: number) => Math.hypot((a.x - b.x) * aspect, a.y - b.y);

/**
 * Reads one hand held up like a joystick, or two held out like a wheel. Points run 0 to 1 over the camera's picture,
 * which is not mirrored, so the player's right is on its left.
 */
export function readHands(hands: readonly (readonly Dot[])[], aspect: number, was: Pick<Reading, "pinch">): Reading | null {
  const seen = hands.filter((h) => h.length >= 21 && h.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)));
  const hand = seen[0];
  if (!hand) return null;
  let tilt: number;
  const other = seen[1];
  if (other) {
    // The player's right hand is the one further left in the picture. Right hand down is a turn to the right.
    const [right, left] = hand[WRIST]!.x < other[WRIST]!.x ? [hand, other] : [other, hand];
    tilt = Math.atan2(right[WRIST]!.y - left[WRIST]!.y, Math.max(0.05, (left[WRIST]!.x - right[WRIST]!.x) * aspect));
  } else {
    const [w, k] = [hand[WRIST]!, hand[MIDDLE]!];
    tilt = Math.atan2(-(k.x - w.x) * aspect, w.y - k.y);
  }
  const pinched = (h: readonly Dot[]) => {
    const palm = apart(h[WRIST]!, h[MIDDLE]!, aspect);
    return palm > 0.02 && apart(h[THUMB]!, h[INDEX]!, aspect) / palm < (was.pinch ? PINCH.off : PINCH.on);
  };
  // In a fist, every fingertip is closer to the wrist than the knuckle in the middle of that finger.
  const closed = (h: readonly Dot[]) => TIPS.every((t) => apart(h[t]!, h[WRIST]!, aspect) < apart(h[t - 2]!, h[WRIST]!, aspect));
  const fist = seen.some(closed);
  return { steer: deadZone(clamp(tilt / FULL, -1, 1), DEAD), pinch: !fist && seen.some(pinched), fist };
}
