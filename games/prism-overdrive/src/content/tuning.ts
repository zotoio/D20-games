/** Every number worth tuning, with its unit. Read by the rules and by the bots. */
export const RACE = { laps: 3, countdown: 3.2, gridGap: 9, gridLane: 4.4 } as const;

export const HOVER = {
  /** Ride height, m. */
  height: 0.85,
  /** Spring and damping of the cushion, per second squared and per second. */
  spring: 150,
  damping: 17,
  /** Within this far of the ride height the road still holds the craft, m. */
  reach: 0.9,
  /** Pull towards the road inside that reach, m/s². */
  suction: 34,
  gravity: 25,
} as const;

export const DRIVE = {
  brake: 46,
  /** How fast speed above the limit bleeds off, per second. */
  drag: 0.85,
  coast: 0.28,
  /** How much of the road's own bend the craft follows without being told. */
  assist: 0.55,
  /** How hard it straightens up when the stick is centred, per second. */
  settle: 1.5,
  /** Slip that turns back into speed instead of being lost. */
  recover: 0.55,
  maxYaw: 1.15,
} as const;

export const DRIFT = {
  minSpeed: 30,
  grip: 3.6,
  hop: 3.4,
  /** Share of the craft's drift turn it makes by itself, and what the stick adds or takes away. */
  bias: 0.42,
  range: 0.5,
  assist: 0.4,
  /** Share of top speed kept while sideways. */
  pace: 0.965,
} as const;

/** What a drift has built up when it is let go. Charge is in seconds of a good drift. */
export const TIERS = [
  { name: "Cyan", charge: 0.6, boost: 0.55, power: 9, gauge: 0.07, colour: 0x3df0ff },
  { name: "Magenta", charge: 1.25, boost: 0.95, power: 13, gauge: 0.14, colour: 0xff3fc0 },
  { name: "Solar Gold", charge: 2.1, boost: 1.4, power: 17, gauge: 0.24, colour: 0xffc02e },
  { name: "Prismatic", charge: 3.1, boost: 1.9, power: 22, gauge: 0.42, colour: 0xffffff },
] as const;
export const tierOf = (charge: number): number => TIERS.reduce((n, t, i) => (charge >= t.charge ? i + 1 : n), 0);

export const OVERDRIVE = {
  /** Least gauge that can be spent. */
  need: 0.35,
  power: 21,
  push: 26,
} as const;

export const GAINS = { crystal: 0.055, barrier: 0.14, ring: 0.12, draft: 0.075, roll: 0.09, landing: 0.03, pad: 0.02 } as const;

/** What the player's own loop earns. */
export const GROOVE = {
  /** `grooveQuality` at which the gauge starts to fill, and at which it fills fastest. Pressing at random stays near the first. */
  from: 0.32,
  full: 0.7,
  /** Share of the gauge a second. */
  rate: 0.07,
} as const;

export const PAD = { boost: 0.8, power: 15, halfWidth: 2.4, halfLength: 5 } as const;
export const RING = { boost: 1.5, power: 19, radius: 4.6, warp: 1.6 } as const;
export const RAMP = { length: 15, height: 2.4, halfWidth: 4.6, minLift: 9, maxLift: 15 } as const;
export const AIR = {
  /** How hard the stick pushes across the road in flight, m/s². */
  nudge: 5,
  /** Share of gravity a full nose-up takes away, and the pull of a full dive. */
  glide: 0.52,
  dive: 26,
  /** Radians per second. */
  roll: 6.4,
  /** How far from level a landing may be and still count as clean, in radians. */
  clean: 0.45,
  landBoost: 0.5,
  landPower: 9,
} as const;
export const DRAFT = { near: 5, far: 34, side: 2.6, build: 1.1, power: 8 } as const;
export const SMASH = { barrierSpeed: 46, crystalLoss: 0.012, respawn: 9, shardLife: 3.4, maxShards: 60, perCrystal: 7, perBarrier: 14 } as const;
export const WALL = { scrape: 0.55, hit: 7, loss: 0.16 } as const;
/** Half size of every craft's collider, m. */
export const BODY = { x: 1.35, y: 0.38, z: 2.2 } as const;

/** Keeps the pack together. Metres behind or ahead of the player at which the help is full, and the share of pace that buys. */
export const PACK = { gap: 140, help: 0.075, hold: 0.07 } as const;
