import type { FixtureKind } from "../../../content/fixtures.ts";
import { airlock, cargoterm, crates, roverdock } from "./cargo.ts";
import { copilot, helm } from "./helm.ts";
import { holotable, labbench, plot } from "./lab.ts";
import { bunk, cryopod, galley, locker, medbed, suitrack, table } from "./living.ts";
import { ammo, avionics, corepanel, enginebank, extractor, fuelproc, gunmount, junction, lifesupport, pipes, reactor, refinery } from "./machinery.ts";
import type { FixtureModel } from "./types.ts";

export type { FixtureContext, FixtureModel, ScreenKind } from "./types.ts";

export const FIXTURE_MODELS: Readonly<Record<FixtureKind, FixtureModel>> = {
  helm, copilot, bunk, cryopod, avionics, corepanel, reactor, enginebank, lifesupport, junction, gunmount, ammo, medbed,
  holotable, labbench, refinery, fuelproc, extractor, locker, suitrack, galley, table, crates, cargoterm, airlock, roverdock, pipes, plot,
};
