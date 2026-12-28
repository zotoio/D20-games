import type { MechanicId } from "../../content/index.ts";
import type { MechanicFactory } from "../types.ts";
import { createBookedFloor, createChoirOfMachines, createDriftingStop, createSplitShift } from "./act1.ts";
import {
  createMisheardStreet,
  createMissingStair,
  createOneDigit,
  createPeeledNumber,
  createWrongLyricWeather,
} from "./act2.ts";
import { createInkGround, createSwitchboardCity, createSymmetryThief, createYouAreTheSmell } from "./act3.ts";
import {
  createEchoCartographer,
  createSaltAndSilence,
  createTideLedger,
  createUnreliableLighthouse,
} from "./act4.ts";
import { createBorrowedHours, createLocalGravityGarden } from "./act5.ts";

/** Exhaustive registry of all 19 playable mechanics. Missing a key is a compile error. */
export const MECHANIC_REGISTRY: Readonly<Record<MechanicId, MechanicFactory>> = {
  booked_floor: createBookedFloor,
  split_shift: createSplitShift,
  drifting_stop: createDriftingStop,
  choir_of_machines: createChoirOfMachines,
  misheard_street: createMisheardStreet,
  wrong_lyric_weather: createWrongLyricWeather,
  peeled_number: createPeeledNumber,
  one_digit: createOneDigit,
  missing_stair: createMissingStair,
  switchboard_city: createSwitchboardCity,
  you_are_the_smell: createYouAreTheSmell,
  ink_ground: createInkGround,
  symmetry_thief: createSymmetryThief,
  salt_and_silence: createSaltAndSilence,
  echo_cartographer: createEchoCartographer,
  tide_ledger: createTideLedger,
  unreliable_lighthouse: createUnreliableLighthouse,
  borrowed_hours: createBorrowedHours,
  local_gravity_garden: createLocalGravityGarden,
};
