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
  power: 15,
  push: 26,
  /** How much longer than its craft's own figure it lasts, and the longest it can be kept going, in seconds. */
  stretch: 2.1,
  most: 20,
  /** Seconds a good loop gives back for each second that passes, and what a gate gives. */
  sustain: 0.4,
  gate: 0.8,
} as const;

/** The road that a boost or a portal opens. Lengths in metres. */
export const RIFT = {
  /** Where it starts ahead of the player, and how far ahead it is always finished. */
  lead: 40,
  ahead: 520,
  /** Shortest and longest stretch between two turns of it. */
  chunk: [165, 215],
  /** Chunks that stay in one dimension. */
  stay: 2,
  /** Sharpest it may bend, 1/m, and the furthest it may stray from the road it left. */
  bend: 0.0145,
  far: 72,
  high: 28,
  /** Longest the way back may take, and the road after it that is the old one again. */
  home: 420,
  landing: 80,
  /** Share of a lap it may cover, and how far from the flag it must be over. */
  most: 0.62,
  flag: 140,
  /** Shortest and longest space between two rows of things. */
  row: [62, 92],
  /** Metres over which other laws take hold. */
  blend: 110,
  /** Seconds for the road to swing out. */
  grow: 0.7,
  /** Room always left past an obstacle, m. */
  gap: 7,
  /** Speed kept when driving through a pillar. */
  pillar: 0.8,
} as const;

/** Flying without a floor: speeds up and down in m/s, and heights in m. */
export const FLIGHT = { climb: 17, cruise: 5, ceiling: 15 } as const;
/** The dark line of a gravity well. Distances from it in m, and the push for skimming it. */
export const WELL = { core: 1.5, rim: 5.2, wander: 6, power: 15, drag: 1.4 } as const;

/** The gun. Kinetic: it works on things, on what is thrown at you, and on whoever has come back angry. */
export const GUN = {
  /** Seconds between two shots. */
  every: 0.17,
  speed: 190,
  life: 0.85,
  most: 28,
  /** Metres to the side within which a shot finds a target, and how far it looks for one. */
  reach: 2.6,
  see: 95,
  /** Speed a rival keeps when hit. */
  sting: 0.97,
} as const;

/** Powers of the mind. They work on rivals who are calm, and on nothing else. */
export const MIND = {
  start: 0.5,
  /** Share a second, what a good loop adds to that, and what each crystal gives. */
  rest: 0.028,
  groove: 0.05,
  crystal: 0.05,
  /** Reach is the range and what the shop adds, which is nothing for whoever has not got the power. */
  push: { cost: 0.3, range: 45, behind: 25, speed: 260, throw: 30, lift: 10 },
  missile: { cost: 0.5, range: 105, behind: 0, speed: 130, life: 4, lift: 0 },
} as const;
export const PORTAL = { ahead: 26, radius: 6, life: 6.5, pull: 0.45, stay: 9, most: 4 } as const;

/** What becomes of a craft that was hurled or swallowed. Seconds, unless it says otherwise. */
export const FATE = { tumble: 1.15, wreck: 1.5, away: 2.6, back: 60, grace: 2 } as const;

/** Someone who came back stronger. They warn, then throw darts, and only the gun or a ram calms them. */
export const WRATH = {
  lasts: 18,
  /** Calm before the first warning, and the warning itself. */
  brood: 2.2,
  warn: 1.7,
  volleys: 2,
  /** Share of pace each time they have been wronged adds, and how often that counts. */
  pace: 0.035,
  catch: 0.12,
  most: 3,
  /** Metres behind at which that pace helps. */
  near: 60,
  range: 230,
  /** Hits that calm them. */
  hits: 2,
  ram: 5,
} as const;
export const DART = { closing: 46, homing: 6.5, life: 6, most: 8, radius: 1.9, slow: 0.45, gauge: 0.12, grace: 2.5 } as const;

/** The craft as a kaleidoscope. Echoes are drawn, fire and pick up crystals. They cannot be hit. */
export const SPLIT = {
  most: 6,
  /** Seconds to open and to close, and how long it stays at most. */
  open: 0.5,
  close: 0.7,
  lasts: 7,
  /** Least seconds between two of them, and the chance that a drop sets one off outside a rift. */
  rest: 9,
  chance: 0.35,
  size: 0.6,
} as const;

/** What a race pays. A bonus star is for things worth telling someone about. */
export const PAYS = {
  crystal: { points: 5, bonus: 0 },
  barrier: { points: 20, bonus: 0 },
  pillar: { points: 5, bonus: 0 },
  gate: { points: 15, bonus: 0 },
  overtake: { points: 15, bonus: 0 },
  drop: { points: 80, bonus: 0 },
  hurled: { points: 100, bonus: 0 },
  swallowed: { points: 120, bonus: 0 },
  follow: { points: 150, bonus: 1 },
  dart: { points: 40, bonus: 0 },
  calm: { points: 120, bonus: 1 },
  /** For the first three places, and for each of the others. */
  place: [{ points: 500, bonus: 2 }, { points: 350, bonus: 1 }, { points: 250, bonus: 0 }, { points: 100, bonus: 0 }],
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
