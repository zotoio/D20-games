import { idsOf, table, type Table } from "@demos/core";

export type SubsystemId = "reactor" | "engines" | "shields" | "weapons" | "sensors" | "life";

export interface SubsystemDef {
  name: string;
  /** What a fault does, in the words the console uses. */
  fault: string;
  /** Seconds of work to put it right. */
  repair: number;
  /** How likely a hit is to break this one. */
  weight: number;
}

export const SUBSYSTEMS: Table<SubsystemId, SubsystemDef> = table<SubsystemId, SubsystemDef>({
  reactor: { name: "Reactor", fault: "Output halved. The capacitor refills slowly.", repair: 5, weight: 1 },
  engines: { name: "Drives", fault: "One drive out. Thrust down by 40%.", repair: 5, weight: 2 },
  shields: { name: "Shields", fault: "Coil open. Shields will not recharge.", repair: 4, weight: 2 },
  weapons: { name: "Weapons", fault: "Feed jammed. Guns fire at half rate.", repair: 4, weight: 2 },
  sensors: { name: "Sensors", fault: "Array dark. No scans, short radar.", repair: 3, weight: 2 },
  life: { name: "Life support", fault: "Scrubbers down. Air is running out.", repair: 4, weight: 1 },
});
export const SUBSYSTEM_IDS = idsOf(SUBSYSTEMS);

/** Systems that share the power pips. */
export const POWERED = ["engines", "shields", "weapons"] as const;
export type PoweredId = (typeof POWERED)[number];
