import { z } from "zod";

/** Every tunable constant for the Beach Cows grey box, with explicit units. */
export const RULES = {
  /** Beach half-width along X, in metres (total width = 36 m). */
  beachHalfX: 18,
  /** Northern dune/grass boundary along Z, in metres. */
  duneMinZ: -13.5,
  /** Southern edge of the grassy dune strip, in metres. */
  duneMaxZ: -8.5,
  /** Boundary between dry sand and wet tide zone along Z, in metres. */
  dryMaxZ: 3.5,
  /** Southernmost playable shoreline at low tide, in metres. */
  shoreMaxZ: 11.5,
  /** Outer water edge rendered south of the beach, in metres. */
  waterOuterZ: 20,

  /** Fixed simulation timestep, in seconds (60 Hz). */
  fixedStepSeconds: 1 / 60,
  /** Total duration of one beach shift round, in seconds. */
  roundSeconds: 75,
  /** Grace window before rival farmers begin aiming shotguns, in seconds. */
  firstShotgunGraceSeconds: 4.5,

  /** Player base walking speed, in m/s. */
  playerSpeed: 8.6,
  /** Player dodge-dash speed, in m/s. */
  dashSpeed: 18.5,
  /** Player dodge-dash duration, in seconds. */
  dashSeconds: 0.22,
  /** Cooldown between dodge-dashes, in seconds. */
  dashCooldownSeconds: 0.85,
  /** Player body radius for collisions and pickup, in metres. */
  playerRadius: 0.65,
  /** Maximum number of food items the player can carry at once. */
  playerCarryLimit: 2,
  /** Starting player hearts (lost to rival shotgun hits). */
  playerMaxHearts: 3,
  /** Post-hit invulnerability duration, in seconds. */
  playerInvulnSeconds: 1.45,
  /** Knockback speed impulse applied on a shotgun hit, in m/s. */
  knockbackSpeed: 13.5,
  /** Exponential damping rate for knockback velocity, in 1/s. */
  knockbackDecay: 7.5,

  /** Automatic pickup distance from player/rival to food, in metres. */
  pickupRadius: 1.55,
  /** Automatic close-range feed distance to a cow, in metres. */
  autoFeedRadius: 2.35,
  /** Extended toss-feed distance when pressing E/Space near a cow, in metres. */
  tossFeedRadius: 4.8,
  /** Minimum player feedings required to win when the round timer completes. */
  minFeedsToWin: 8,
  /** Maximum number of cows allowed to wander off before losing immediately (lose if >= 2). */
  maxCowsLostBeforeLose: 2,

  /** Hunger value below which feeding grants a rescue bonus (out of 100). */
  hungryRescueThreshold: 32,
  /** Bonus score for rescuing a very hungry cow, in points. */
  hungryRescueBonus: 6,
  /** Bonus score when a defensive cow chases away a seagull, in points. */
  cowChaseBonus: 5,
  /** Bonus score per cow still on the beach when winning a round, in points. */
  cowKeptEndBonus: 12,
  /** Bonus score per remaining heart when winning a round, in points. */
  heartEndBonus: 8,

  /** Full tide cycle period (low -> high surge -> low), in seconds. */
  tideCycleSeconds: 17,
  /** Water line Z at low tide, in metres. */
  tideLowZ: 11.4,
  /** Water line Z at peak high tide surge, in metres. */
  tideHighZ: 4.1,
  /** Margin inland from water line that sweeps away wash-risk food, in metres. */
  tideWashMargin: 0.55,

  /** Maximum simultaneous uncollected food items on the beach. */
  maxFoodOnBeach: 11,
  /** Interval between dry/dune normal food spawns, in seconds. */
  dryFoodSpawnSeconds: 2.2,
  /** Number of fresh seaweed clumps washed ashore each receding tide. */
  seaweedBatchCount: 3,

  /** Number of active seagulls patrolling the beach. */
  seagullCount: 3,
  /** Seagull patrol cruise speed, in m/s. */
  seagullCruiseSpeed: 7.4,
  /** Seagull swoop speed when diving for food, in m/s. */
  seagullSwoopSpeed: 9.2,
  /** Seagull flee speed when chased by a defensive cow, in m/s. */
  seagullFleeSpeed: 13.5,
  /** Distance at which a defensive cow scares off a seagull, in metres. */
  cowScareRadius: 2.25,
  /** Cooldown after a seagull steals or flees before diving again, in seconds. */
  seagullCooldownSeconds: 3.4,
  /** Telegraph dwell time over target food before gull grabs it, in seconds. */
  seagullGrabSeconds: 1.05,

  /** Radius around rival farmer where player proximity triggers shotgun aiming, in metres. */
  rivalContestRadius: 8.6,
  /** Fractional hunger restoration when a competing rival feeds a cow (keeps rivals helpful to cow survival while stealing score/quota). */
  rivalFeedHungerFactor: 0.45,
} as const;

export const SAVE_STORAGE_KEY = "beach-cows:v1:save";

/** Strict Zod schema for persisted local best score and preferences. */
export const BeachCowsSaveSchema = z.strictObject({
  version: z.literal(1),
  bestScore: z.number().int().min(0).max(1_000_000),
  muted: z.boolean(),
  reducedMotion: z.boolean(),
});

export type BeachCowsSave = z.infer<typeof BeachCowsSaveSchema>;

export const DEFAULT_SAVE: BeachCowsSave = {
  version: 1,
  bestScore: 0,
  muted: false,
  reducedMotion: false,
};
