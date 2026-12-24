import { table, type Table } from "@demos/core";
import type { SubsystemId } from "./faults.ts";

export type FixtureKind =
  | "helm" | "copilot" | "bunk" | "cryopod" | "avionics" | "corepanel" | "reactor" | "enginebank" | "lifesupport" | "junction" | "gunmount" | "ammo" | "medbed"
  | "holotable" | "labbench" | "refinery" | "fuelproc" | "extractor" | "locker" | "suitrack" | "galley" | "table" | "crates" | "cargoterm" | "airlock" | "roverdock" | "pipes" | "plot";

/** What using a fixture does. Each one is handled in game/systems/boarding.ts. */
export type UseId = "helm" | "rest" | "cryo" | "repair" | "power" | "rearm" | "heal" | "scan" | "refine" | "suit" | "cargo" | "airlock" | "rover";

export interface FixtureDef {
  name: string;
  /** Footprint before turning: width along x, depth along z, and height. */
  size: readonly [number, number, number];
  use?: UseId;
  /** Shown as "E: <prompt>". */
  prompt?: string;
  /** Faults that can be worked on here. */
  fixes?: readonly SubsystemId[];
  /** Hangs on a wall and takes no floor. */
  hung?: boolean;
}

const ROWS: Record<FixtureKind, FixtureDef> = {
  helm: { name: "Pilot's seat", size: [0.7, 0.7, 1.2], use: "helm", prompt: "Take the helm" },
  copilot: { name: "Second seat", size: [0.7, 0.7, 1.2] },
  bunk: { name: "Bunk", size: [0.8, 2, 0.6], use: "rest", prompt: "Rest and save" },
  cryopod: { name: "Cryo-pod", size: [0.85, 2.1, 1], use: "cryo", prompt: "Enter cryosleep" },
  avionics: { name: "Avionics panel", size: [1.2, 0.3, 1.9], use: "repair", prompt: "Open the avionics panel", fixes: ["sensors", "shields", "weapons"] },
  corepanel: { name: "Core access", size: [1.2, 0.35, 1.9], use: "repair", prompt: "Open core access", fixes: ["reactor", "engines", "life"] },
  reactor: { name: "Reactor", size: [3, 3, 4.6], use: "repair", prompt: "Service the reactor", fixes: ["reactor"] },
  enginebank: { name: "Drive controls", size: [2.2, 0.7, 2], use: "repair", prompt: "Service the drives", fixes: ["engines"] },
  lifesupport: { name: "Life support", size: [1.6, 0.6, 2], use: "repair", prompt: "Service life support", fixes: ["life"] },
  junction: { name: "Power junction", size: [1.8, 0.4, 2.1], use: "power", prompt: "Route power", fixes: ["shields", "weapons", "sensors"] },
  gunmount: { name: "Gun breech", size: [1.6, 0.6, 1.7], use: "repair", prompt: "Clear the feed", fixes: ["weapons"] },
  ammo: { name: "Ammunition locker", size: [1.2, 0.45, 2], use: "rearm", prompt: "Load overcharged cells" },
  medbed: { name: "Medical bed", size: [0.9, 2.1, 0.9], use: "heal", prompt: "Treat wounds" },
  holotable: { name: "Holo-scanner", size: [2, 2, 1], use: "scan", prompt: "Run the scanner" },
  labbench: { name: "Lab bench", size: [2.2, 0.7, 1.1] },
  refinery: { name: "Ore refinery", size: [2.4, 1.1, 2.2], use: "refine", prompt: "Refine cargo" },
  fuelproc: { name: "Fuel processor", size: [1.4, 1, 2.2], use: "refine", prompt: "Crack fuel" },
  extractor: { name: "Extractor control", size: [1.8, 0.6, 1.3], use: "repair", prompt: "Service the extractors", fixes: ["weapons", "sensors", "shields"] },
  locker: { name: "Locker", size: [0.9, 0.5, 2] },
  suitrack: { name: "Suit rack", size: [1.3, 0.5, 2], use: "suit", prompt: "Recharge the suit" },
  galley: { name: "Galley", size: [2.4, 0.65, 2] },
  table: { name: "Mess table", size: [1.8, 0.9, 0.78] },
  crates: { name: "Cargo", size: [1, 1, 1] },
  cargoterm: { name: "Cargo terminal", size: [0.7, 0.35, 1.3], use: "cargo", prompt: "Check the manifest" },
  airlock: { name: "Airlock panel", size: [0.3, 0.12, 0.4], use: "airlock", prompt: "Cycle the airlock", hung: true },
  roverdock: { name: "Rover bay", size: [0.6, 0.4, 1.2], use: "rover", prompt: "Deploy the rover" },
  pipes: { name: "Pipework", size: [0.5, 3, 2.4] },
  plot: { name: "Tactical plot", size: [1.4, 1, 0.95] },
};

export const FIXTURES: Table<FixtureKind, FixtureDef> = table<FixtureKind, FixtureDef>(ROWS);
