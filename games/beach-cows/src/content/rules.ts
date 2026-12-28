import { z } from "zod";

/** Every tunable constant for Beach Cows, with explicit units. */
export const RULES = {
  /** Beach half-width along X, in metres (total width = 36 m). */
  beachHalfX: 18,
  /** Northern edge of the farmyard along Z, in metres. */
  farmMinZ: -38,
  /** Southern edge of the farmyard / start of the coastal path, in metres. */
  farmMaxZ: -24,
  /** Northern dune/grass boundary along Z, in metres (also end of coastal path). */
  duneMinZ: -13.5,
  /** Southern edge of the grassy dune strip, in metres. */
  duneMaxZ: -8.5,
  /** Boundary between dry sand and wet tide zone along Z, in metres. */
  dryMaxZ: 3.5,
  /** Southernmost playable shoreline at low tide, in metres. */
  shoreMaxZ: 11.5,
  /** Outer water edge rendered south of the beach, in metres. */
  waterOuterZ: 20,

  /** Exit gate centre on the beach (north edge), in metres. */
  gateX: 0,
  gateZ: -11.6,
  /** Half-width of the marked exit gate opening, in metres. */
  gateHalfWidth: 3.4,
  /** Radius within which a cow counts as "at the gate", in metres. */
  gateCowRadius: 3.8,
  /** Radius within which the player counts as leading cows through the gate, in metres. */
  gatePlayerRadius: 4.2,
  /** Minimum cows that must reach the open gate with the player to leave and win. */
  minCowsAtGateToWin: 2,

  /** Fixed simulation timestep, in seconds (60 Hz). */
  fixedStepSeconds: 1 / 60,
  /** Beach contest duration after arrival (until high tide forces a leave-or-lose), in seconds. */
  roundSeconds: 110,
  /** Grace window before rival farmers begin aiming shotguns on the beach, in seconds. */
  firstShotgunGraceSeconds: 6.5,

  /** Player eye height for first-person camera, in metres. */
  eyeHeight: 1.62,
  /** Mouse look sensitivity, in radians per pixel. */
  lookSensitivity: 0.0022,
  /** Maximum look pitch up/down clamp, in radians. */
  maxPitch: 1.25,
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
  /** Extended toss-feed distance when pressing E near a cow, in metres. */
  tossFeedRadius: 5.2,
  /** Half-angle of the first-person toss aim cone for preferring cows ahead, in radians. */
  tossAimHalfAngle: 0.85,
  /** Minimum total player feedings required before the exit gate can open. */
  minFeedsToWin: 8,
  /** Minimum feedings each individual cow must receive from the player before the gate can open. */
  minFeedsPerCow: 2,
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
  /** Bonus score for escorting the herd through the exit gate, in points. */
  gateEscapeBonus: 40,

  /** Full tide cycle period (low -> high surge -> low), in seconds. */
  tideCycleSeconds: 18,
  /** Water line Z at low tide, in metres. */
  tideLowZ: 11.4,
  /** Water line Z at peak high tide surge, in metres. */
  tideHighZ: 4.1,
  /** Margin inland from water line that sweeps away wash-risk food, in metres. */
  tideWashMargin: 0.55,

  /** Maximum simultaneous uncollected food items on the beach. */
  maxFoodOnBeach: 11,
  /** Interval between dry/dune normal food spawns, in seconds. */
  dryFoodSpawnSeconds: 1.7,
  /** Number of fresh seaweed clumps washed ashore each receding tide. */
  seaweedBatchCount: 3,

  /** Number of active seagulls during the beach contest. */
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
  /** Fractional hunger restoration when a competing rival feeds a cow. */
  rivalFeedHungerFactor: 0.4,
  /** Fractional contest points rivals earn when they feed a cow (keeps beating them achievable). */
  rivalScoreFactor: 0.55,

  /** Intro: seconds of farmyard tutorial before gulls can raid (after first feed, or soft timeout). */
  introFarmSoftSeconds: 28,
  /** Intro: seconds of gull raid / chase before forcing the coastal path chapter. */
  introRaidSeconds: 12,
  /** Intro: seconds allowed on the coastal path before auto-advancing to the beach. */
  introPathSeconds: 22,
  /** Intro: brief rival announcement dwell on beach arrival, in seconds. */
  introArriveSeconds: 3.2,
  /** Ending vignette duration before the win card, in seconds. */
  endingSeconds: 5.5,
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
