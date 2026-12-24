import { CargoScreen } from "./cargo.ts";
import { NavScreen } from "./nav.ts";
import { PauseScreen } from "./pause.ts";
import { PowerScreen } from "./power.ts";
import { RefineScreen } from "./refine.ts";
import { ScanScreen } from "./scan.ts";
import type { Host, PageId, Screen } from "./screen.ts";
import { StationScreen } from "./station.ts";
import { TitleScreen } from "./title.ts";
import { WreckScreen } from "./wreck.ts";

export type { Host, PageId, Screen } from "./screen.ts";

export const PAGES: Readonly<Record<PageId, (h: Host) => Screen>> = {
  title: (h) => new TitleScreen(h),
  pause: (h) => new PauseScreen(h),
  nav: (h) => new NavScreen(h),
  scan: (h) => new ScanScreen(h),
  station: (h) => new StationScreen(h),
  cargo: (h) => new CargoScreen(h),
  power: (h) => new PowerScreen(h),
  refine: (h) => new RefineScreen(h),
  wreck: (h) => new WreckScreen(h),
};
