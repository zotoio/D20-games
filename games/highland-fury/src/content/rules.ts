/** Deterministic 60 Hz gameplay rules & tuning for Highland Fury. */
export const RULES = {
  dt: 1 / 60,

  // World coordinate zones (North = negative Z, Ocean = positive Z)
  farmMinZ: -39.5,
  farmMaxZ: -28.0,
  farmHalfX: 12.0,
  pathHalfX: 6.2,
  pastureMinZ: -14.5,
  pastureMaxZ: 3.5,
  dryMaxZ: 9.5,
  shoreMaxZ: 15.8,
  beachHalfX: 17.5,

  // Central Coastal Pasture Heart
  centralX: 0,
  centralZ: -5.2,
  centralRadius: 2.35,
  centralMaxHp: 100,

  // North Exit Gate & Fair Truck
  gateX: 0,
  gateZ: -14.2,
  gateHalfWidth: 3.2,
  gateEscortRadius: 4.4,
  minCowsToEscort: 2,

  // Player Movement & First-Person Feel
  eyeHeight: 1.65,
  playerSpeed: 7.4,
  calmSpeedScale: 0.78,
  dashSpeed: 14.2,
  dashDuration: 0.24,
  dashCooldown: 1.1,
  invulnOnHit: 1.15,
  maxHearts: 5,
  maxCarryFood: 3,
  maxCarrySeeds: 3,
  pickupRadius: 1.9,
  calmPickupBonus: 1.25,
  feedRange: 4.2,
  brushRange: 3.6,
  brushCooldown: 0.45,
  plantRange: 2.3,

  // Brushing & Lineage / Pedigree Economy
  brushGroomStep: 0.36,
  brushFriendlinessGain: 22,
  brushScoreBonus: 14,
  fluffComboWindowSec: 4.4,
  fluffComboMax: 5,
  glamourTierBonus: 12,
  angerPuffScale: 0.22,
  ragePuffScale: 0.34,
  groomPuffScale: 0.14,
  maxFriendliness: 100,
  groomDecayPerSec: 0.0025,
  hungerDecayPerSec: 0.95,
  starveWanderLimit: 0,
  minAliveCows: 2,

  // Meadow Restoration & Win Objectives
  patchesGoal: 8,
  minBrushedCowsGoal: 2,
  minFairValueGoal: 145,
  tideDeadlineSec: 175,
  tidePeriodSec: 18,
  tideLowZ: 13.6,
  tideHighZ: 8.6,

  // Anger & Highland Rage Charge
  maxAnger: 100,
  rageChargeCost: 35,
  rageChargeSpeed: 16.8,
  rageChargeDuration: 0.48,
  rageChargeRadius: 2.35,
  rageCooldown: 1.25,
  calmAngerDecayPerSec: 30,
  passiveAngerDecayPerSec: 2.2,
  closeDodgeRadius: 3.5,
  closeDodgeAnger: 26,
  witnessShredAnger: 12,
  hitAngerGain: 24,
  tauntRange: 10.5,
  tauntCooldown: 1.4,
  tauntAngerGain: 14,

  // Spawners & Pacing
  foodSpawnInterval: 4.6,
  maxBeachFoods: 9,
  seedSpawnInterval: 6.0,
  maxBeachSeeds: 7,
  mowerSpawnInterval: 11.5,
  maxActiveMowers: 3,
  gullCount: 3,
  gullSpeed: 5.6,
  cowGullChaseRadius: 6.4,
  finalWaveTrimmers: 2,
  finalWaveMulchers: 1,

  // Starting rival baseline so player must genuinely brush/feed/restore to beat them
  rivalStartingScore: 55,

  // Weird Campaign, Herd Moo Shockwave & Lineage Bloom rules
  mooShockwaveMinBrushed: 3,
  mooShockwaveCooldown: 11.5,
  mooShockwaveRadius: 15.5,
  mooShockwaveVisualSec: 1.05,
  maxHerdSize: 7,
  endlessWaveDurationSec: 24,
  tideAnomalyDurationSec: 18,
  tideAnomalyCooldownSec: 12,
} as const;
