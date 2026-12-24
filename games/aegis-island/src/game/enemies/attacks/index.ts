import type { Enemy } from "../enemy.ts";
import { Burst } from "./burst.ts";
import { Pounce } from "./pounce.ts";
import type { Attack } from "./types.ts";

export type { Attack } from "./types.ts";

export function createAttack(e: Enemy): Attack {
  const a = e.def.attack;
  switch (a.kind) {
    case "burst":
      return new Burst(e, a);
    case "pounce":
      return new Pounce(e, a);
  }
}
