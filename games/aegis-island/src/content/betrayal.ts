/** Friendly-fire grudge thresholds for allied Chaos Bots. */
export const GRUDGE = {
  /** First counted hit: flinch and an angry warning. */
  warnHits: 1,
  /** Second counted hit: threat bark and a brief aim as a last warning. */
  threatHits: 2,
  /** Third counted hit inside the decay window: the ally turns hostile. */
  hostileHits: 3,
  /**
   * One landed hit at or above this damage turns them hostile immediately.
   * 120 sits above a rifle hit, including a headshot and a fully tuned rifle,
   * and below the rail and arc. A 38-damage rifle hit is a warning, not a turn.
   */
  heavyDamage: 120,
  /** Hits fade at this rate so spaced accidents cool off. */
  decayPerSec: 1 / 14,
  /** Counted hits stay at full weight this long so a short burst of fire still stacks. */
  decayDelay: 12,
  /** Pellets from one trigger pull count as a single hit. */
  volleyWindow: 0.28,
  /** Splash at or below this damage is treated as an accident and ignored. */
  splashIgnoreBelow: 8,
  /** Extra splash inside this window after a counted splash is ignored. */
  splashGrace: 0.45,
  /** Seconds a threatened ally keeps the player in their sights. */
  warnAimSec: 1.5,
  /** Hunt ends if the player stays farther than this... */
  escapeDist: 200,
  /** ...for this many seconds. */
  escapeSec: 42,
  /** Other allies inside this range hear the betrayal and shout, but stay loyal. */
  witnessRange: 42,
} as const;

export const BARK_CATEGORIES = ["warning", "threat", "turn", "hunt", "spotted", "lost", "pain", "death", "shock"] as const;
export type BarkCategory = (typeof BARK_CATEGORIES)[number];

export const ALLY_SPEAKERS = ["halloran", "imre", "quist", "tolu", "vesna", "sefton"] as const;
export type AllySpeaker = (typeof ALLY_SPEAKERS)[number];

export const speakerOfAlly = (name: string): AllySpeaker => {
  const id = name.trim().toLowerCase();
  return (ALLY_SPEAKERS as readonly string[]).includes(id) ? (id as AllySpeaker) : "halloran";
};

export const barkClipId = (speaker: string, category: BarkCategory, index: number): string => `bark:${speaker}:${category}:${index}`;
