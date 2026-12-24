/** Numbers that belong to the whole game rather than to one row of a table. Metres, seconds and tonnes unless a name says otherwise. */
export const RULES = {
  time: {
    /** Ship seconds per real second. Nothing but a crossing compresses time. */
    autopilot: 3600,
    cryo: 43_200,
    /** Seconds spent lying down or getting up again. */
    cryoCycle: 3,
  },
  travel: {
    /** Effective exhaust velocity of a fusion torch, m/s. */
    exhaust: 4.2e6,
    /** Drop out of the crossing this far from a body's surface, as a share of its radius. */
    arrival: 0.42,
    /** Supplies used by one awake person in a day, and asleep. */
    supplyPerDay: 1,
    supplyAsleep: 0.08,
    /** Days ahead the planner looks for a cheaper window. */
    window: 60,
  },
  flight: {
    /** Speed limit close to the ground, and how fast it rises with altitude. */
    lowSpeed: 110,
    perMetre: 0.06,
    landingSpeed: 9,
    /** Hardest touchdown that does no damage, and the hardest you walk away from. */
    softTouch: 7,
    hardTouch: 32,
    maxSlope: 0.42,
    fuelPerSecond: 0.0009,
    boost: 1.9,
  },
  walk: { speed: 3.4, sprint: 6.2, jump: 4.6, radius: 0.28, height: 1.78, eye: 1.64, step: 0.42, accel: 14 },
  eva: { speed: 9, accel: 5 },
  suit: { oxygen: 600, jet: 3.2, jetForce: 13, jetRefill: 0.55, carry: 24, health: 100 },
  rover: { speed: 21, accel: 9, turn: 1.5, capacity: 80, health: 160 },
  /** One crate holds this many units, and one unit weighs this much. */
  cargo: { unitsPerCrate: 8, tonnesPerUnit: 0.25 },
  power: { pips: 6, perSystem: 4, junctionBonus: 2 },
  rescue: { fee: 0.12, minimum: 200 },
  start: { credits: 1800, body: "vitrea", station: "harrow", ship: "dart" },
} as const;

/** One gigametre in metres. Orbits are written in Gm, which is a million kilometres. */
export const GM = 1e9;
export const DAY = 86_400;
