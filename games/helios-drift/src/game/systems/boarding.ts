import { Vector3 } from "three";
import { BODIES } from "../../content/bodies.ts";
import { COMMODITIES } from "../../content/commodities.ts";
import { SUBSYSTEMS, type SubsystemId } from "../../content/faults.ts";
import type { UseId } from "../../content/fixtures.ts";
import { RULES } from "../../content/rules.ts";
import { STATIONS } from "../../content/stations.ts";
import { roomAt, type Spot } from "../../world/interior.ts";
import { put } from "../stats.ts";
import type { Game } from "../game.ts";
import type { System } from "./system.ts";

export interface Focus {
  /** Changes when the thing in view does. */
  id: string;
  prompt: string;
  act: () => void;
  /** Seconds the key has to be held, for work. */
  hold?: number;
  spot?: Spot;
}

const REACH = 1.75;
const local = new Vector3();
const eye = new Vector3();
const dir = new Vector3();

/** What the pilot can put a hand on, inside the ship and out. */
export class Boarding implements System {
  private readonly game: Game;
  focus: Focus | null = null;
  /** 0 to 1 while a job that takes time is being held. */
  work = 0;
  private ran = false;

  constructor(game: Game) {
    this.game = game;
  }

  enter(): void {
    this.focus = null;
    this.work = 0;
  }

  update(dt: number): void {
    const { controls, crew, sys } = this.game;
    const next = sys.transit.sleeping ? null : this.look();
    if (next?.id !== this.focus?.id) this.work = 0;
    this.focus = next;
    if (controls.take("seat")) this.seatKey();
    if (!controls.held("use")) {
      this.ran = false;
      this.work = Math.max(0, this.work - dt * 2);
    }
    if (next && controls.held("use") && !this.ran) {
      if (!next.hold) {
        this.ran = true;
        next.act();
      } else {
        this.work += dt / next.hold;
        if (this.work >= 1) {
          this.ran = true;
          this.work = 0;
          next.act();
        }
      }
    }
    if (controls.take("lamp")) {
      this.game.ship.lamp = !this.game.ship.lamp;
      this.game.bus.emit("sound", { name: "switch" });
    }
    if (crew.aboard && !sys.transit.sleeping) this.keys();
  }

  /** Shortcuts that work from anywhere aboard. */
  private keys(): void {
    const { controls, state, bus } = this.game;
    if (controls.take("nav")) bus.emit("open", "nav");
    if (controls.take("cargo")) bus.emit("open", "cargo");
    const p = state.ship.power;
    for (const [key, id] of [["powerEngines", "engines"], ["powerShields", "shields"], ["powerWeapons", "weapons"]] as const) if (controls.take(key)) this.route(id, 1);
    if (controls.take("powerEven")) {
      p.engines = p.shields = p.weapons = 2;
      bus.emit("sound", { name: "switch" });
    }
  }

  /** Pips the reactor can feed. A ship with a junction room carries more. */
  get budget(): number {
    return RULES.power.pips + (this.game.ship.hull.spots.some((s) => s.def.use === "power") ? RULES.power.junctionBonus : 0);
  }

  /** Moves power towards one system, taking it from whichever has most. */
  route(id: "engines" | "shields" | "weapons", by: 1 | -1): void {
    const p = this.game.state.ship.power;
    if (by < 0) {
      if (p[id] > 0) p[id]--;
    } else {
      if (p[id] >= RULES.power.perSystem) return;
      if (p.engines + p.shields + p.weapons >= this.budget) {
        const from = (["engines", "shields", "weapons"] as const).filter((x) => x !== id && p[x] > 0).sort((a, b) => p[b] - p[a])[0];
        if (!from) return;
        p[from]--;
      }
      p[id]++;
    }
    this.game.bus.emit("sound", { name: "switch" });
  }

  private seatKey(): void {
    const { crew, sys } = this.game;
    if (crew.mode === "seat") sys.walking.standUp();
    else if (crew.mode === "walk") {
      const helm = this.game.ship.hull.spots.find((s) => s.def.use === "helm")!;
      if (Math.hypot(crew.pos.x - helm.reach.x, crew.pos.z - helm.reach.z) < 2.4 && Math.abs(crew.pos.y - helm.y) < 1) sys.walking.sitDown();
    }
  }

  private look(): Focus | null {
    const { crew, ship, state, sys } = this.game;
    if (crew.mode === "seat") {
      if (state.docked) return { id: "dock", prompt: `Open ${STATIONS[state.station].name}`, act: () => this.game.bus.emit("open", "station") };
      const { near } = sys.docking;
      if (!near) return null;
      return {
        id: `dock-${near.id}`,
        prompt: `Dock at ${STATIONS[near.id].name}`,
        act: () => {
          const no = sys.docking.refusal();
          if (no) this.game.say(no, "warn");
          else sys.docking.dock(near.id);
        },
      };
    }
    if (crew.mode === "walk") return this.fixture();
    if (crew.mode === "rover") return sys.rover.home ? { id: "stow", prompt: "Drive aboard and unload", act: () => sys.rover.stow() } : null;
    if (sys.rover.out && crew.mode === "foot" && crew.pos.distanceTo(sys.rover.pos) < 3.6) return { id: "rover", prompt: "Get in the rover", act: () => sys.rover.mount() };
    // The ramp can be worked from outside.
    const r = ship.hull.ramp;
    ship.toLocal(crew.pos, local);
    if (Math.hypot(local.x - r.x - r.dx * 2, local.z - r.z - r.dz * 2) < 4.5 && ship.ramp < 0.5) return { id: "ramp", prompt: "Lower the ramp", act: () => this.ramp(true) };
    return null;
  }

  private fixture(): Focus | null {
    const { crew, ship } = this.game;
    eye.set(crew.pos.x, crew.pos.y + RULES.walk.eye, crew.pos.z);
    dir.set(-Math.sin(crew.yaw) * Math.cos(crew.pitch), Math.sin(crew.pitch), -Math.cos(crew.yaw) * Math.cos(crew.pitch));
    let best: Spot | null = null;
    let least = Infinity;
    // Nothing can be reached through a wall.
    const room = roomAt(ship.def, crew.pos);
    for (const s of ship.hull.spots) {
      if (!s.def.use || s.room !== room) continue;
      const dx = s.reach.x - eye.x;
      const dy = s.reach.y - eye.y;
      const dz = s.reach.z - eye.z;
      const flat = Math.hypot(dx, dz);
      if (flat > REACH || Math.abs(dy) > 1.7) continue;
      const far = Math.hypot(dx, dy, dz) || 1;
      const facing = (dx * dir.x + dy * dir.y + dz * dir.z) / far;
      if (facing < 0.35 && flat > 0.6) continue;
      const score = flat - facing * 1.5;
      if (score < least) {
        least = score;
        best = s;
      }
    }
    return best ? this.uses[best.def.use!](best) : null;
  }

  private simple(s: Spot, act: () => void, prompt = s.def.prompt!): Focus {
    return { id: s.id, prompt, act, spot: s };
  }

  private tell(no: string | null): void {
    if (!no) return;
    this.game.say(no, "warn");
    this.game.bus.emit("sound", { name: "deny" });
  }

  /** Everything a fixture can do. */
  private readonly uses: Readonly<Record<UseId, (s: Spot) => Focus>> = {
    helm: (s) => this.simple(s, () => this.game.sys.walking.sitDown()),
    rest: (s) => this.simple(s, () => this.rest()),
    cryo: (s) => this.simple(s, () => this.tell(this.game.sys.transit.sleep())),
    repair: (s) => this.mend(s),
    power: (s) => this.simple(s, () => this.game.bus.emit("open", "power")),
    rearm: (s) => this.simple(s, () => this.rearm()),
    heal: (s) =>
      this.simple(s, () => {
        this.game.state.pilot.health = RULES.suit.health;
        this.game.bus.emit("sound", { name: "repair" });
        this.game.say("Patched up.", "good");
      }),
    scan: (s) => this.simple(s, () => this.game.sys.scanner.start(true)),
    refine: (s) => this.simple(s, () => this.game.bus.emit("open", "refine")),
    suit: (s) =>
      this.simple(s, () => {
        this.game.state.pilot.oxygen = RULES.suit.oxygen;
        this.game.crew.jet = RULES.suit.jet;
        this.game.bus.emit("sound", { name: "airlock" });
        this.game.say("Suit charged and full.", "good");
      }),
    cargo: (s) => this.simple(s, () => this.game.bus.emit("open", "cargo")),
    airlock: (s) => this.simple(s, () => this.ramp(!this.game.ship.rampDown), this.game.ship.rampDown ? "Raise the ramp" : "Cycle the airlock"),
    rover: (s) => this.simple(s, () => (this.game.sys.rover.out ? this.tell(this.game.sys.rover.home ? null : "Drive it back to the ramp first.") : this.tell(this.game.sys.rover.deploy()))),
  };

  private mend(s: Spot): Focus {
    const { state, sys } = this.game;
    const id = (s.def.fixes ?? []).find((f) => state.ship.faults.includes(f)) as SubsystemId | undefined;
    if (!id) return this.simple(s, () => this.game.say(`${(s.def.fixes ?? []).map((f) => SUBSYSTEMS[f].name).join(", ")}: nominal.`), `${s.def.name}: nominal`);
    return { id: `${s.id}-${id}`, prompt: `Hold to repair ${SUBSYSTEMS[id].name.toLowerCase()}`, hold: SUBSYSTEMS[id].repair, act: () => sys.damage.mend(id), spot: s };
  }

  /** Why the ramp will not open, or null. */
  private sealed(): string | null {
    const { state, ship, sys, place } = this.game;
    if (state.docked) return "The dock is sealed to the lock.";
    if (sys.transit.moving) return "Not at this speed.";
    if (ship.landed) return null;
    if (!place.weightless) return "Land first.";
    if (ship.vel.length() > 12) return "Bring her to a stop first.";
    return null;
  }

  ramp(open: boolean): void {
    const { ship, bus } = this.game;
    if (open) {
      const no = this.sealed();
      if (no) {
        this.tell(no);
        return;
      }
    }
    ship.rampDown = open;
    bus.emit("sound", { name: "airlock" });
  }

  private rearm(): void {
    const { state, bus } = this.game;
    const pay = ([["components", 1], ["scrap", 5]] as const).find(([c, n]) => (state.ship.cargo[c] ?? 0) >= n);
    if (state.ship.charged > 60) {
      this.tell("The feed is already hot.");
      return;
    }
    if (!pay) {
      this.tell("Needs 1 component or 5 scrap from the hold.");
      return;
    }
    put(state.ship.cargo, pay[0], -pay[1]);
    state.ship.charged = 120;
    bus.emit("sound", { name: "repair" });
    this.game.say(`120 overcharged rounds, for ${pay[1]} ${COMMODITIES[pay[0]].name.toLowerCase()}.`, "good");
  }

  /** Sleeps until it is light outside, or for a watch when there is no outside. */
  private rest(): void {
    const { state, sys, ship, place, bus } = this.game;
    if (sys.enemies.hunting > 0) {
      this.tell("Not with company outside.");
      return;
    }
    if (sys.transit.moving) {
      this.tell("The bunk is for shore. Use the cryo-pod on a crossing.");
      return;
    }
    let seconds = 6 * 3600;
    const p = place.planet;
    if (p && ship.landed && !p.locked) {
      const d = ship.pos.clone().normalize();
      const day = BODIES[p.id].day;
      for (seconds = 60; seconds < day; seconds += 20) {
        const s = place.sun(state.time + seconds);
        const later = place.sun(state.time + seconds + 60);
        const h = d.dot(s as Vector3);
        if (h > 0.3 && d.dot(later as Vector3) > h) break;
      }
    }
    sys.clock.pass(seconds);
    state.pilot.health = RULES.suit.health;
    bus.emit("sound", { name: "chime" });
    this.game.say(p && ship.landed ? "Slept until morning. Saved." : "Slept a watch. Saved.", "good");
    bus.emit("checkpoint", null);
  }
}
