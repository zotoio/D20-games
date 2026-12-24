import { idsOf, table, type Table } from "@demos/core";

export type ProfileId = "drift" | "cruise" | "sprint";

export interface ProfileDef {
  name: string;
  /** Share of the crossing spent under thrust, half to speed up and half to slow down. */
  burn: number;
  note: string;
}

export const PROFILES: Table<ProfileId, ProfileDef> = table<ProfileId, ProfileDef>({
  drift: { name: "Economy transfer", burn: 0.05, note: "Two short burns and a long coast. Cheap on fuel, hard on supplies." },
  cruise: { name: "Standard burn", burn: 0.25, note: "The working compromise." },
  sprint: { name: "Constant burn", burn: 1, note: "Torch lit the whole way, flipping at the middle." },
});
export const PROFILE_IDS = idsOf(PROFILES);

export type EncounterId = "distress" | "derelict" | "interdiction" | "breach" | "patrol" | "syndicate";

export interface EncounterDef {
  name: string;
  /** How often it comes up, and the lowest lane risk it appears on. */
  weight: number;
  risk: number;
  /** The computer's wake-up line. */
  alert: string;
  /** Can be flown past without stopping. */
  optional: boolean;
  severity: "info" | "warn" | "alarm";
}

export const ENCOUNTERS: Table<EncounterId, EncounterDef> = table<EncounterId, EncounterDef>({
  distress: { name: "Distress call", weight: 3, risk: 0, alert: "Mayday on the open band. A hauler is losing pressure close to our track.", optional: true, severity: "info" },
  derelict: { name: "Drifting derelict", weight: 3, risk: 0, alert: "Cold hull ahead, no transponder. It is drifting with the lane.", optional: true, severity: "info" },
  interdiction: { name: "Pirate interdiction", weight: 3, risk: 0.2, alert: "Drives lighting up across the lane. They have matched our burn.", optional: false, severity: "alarm" },
  breach: { name: "Micrometeoroid strike", weight: 2, risk: 0, alert: "Hull breach. Pressure is dropping and something has shorted.", optional: false, severity: "alarm" },
  patrol: { name: "Rogue drone patrol", weight: 2, risk: 0.25, alert: "Old perimeter drones have woken up. They think this is still their border.", optional: false, severity: "warn" },
  syndicate: { name: "Syndicate corvette", weight: 2, risk: 0.4, alert: "Syndicate corvette on an intercept course, shields up.", optional: false, severity: "alarm" },
});
export const ENCOUNTER_IDS = idsOf(ENCOUNTERS);
