import type { EncounterId } from "../../content/travel.ts";
import { breach } from "./breach.ts";
import { derelict } from "./derelict.ts";
import { distress } from "./distress.ts";
import { interdiction } from "./interdiction.ts";
import { patrol } from "./patrol.ts";
import { syndicate } from "./syndicate.ts";
import type { EncounterFactory } from "./types.ts";

export const ENCOUNTER_KINDS: Readonly<Record<EncounterId, EncounterFactory>> = { distress, derelict, interdiction, breach, patrol, syndicate };
