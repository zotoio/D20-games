import { Vector3 } from "three";
import { BIOMES, type BiomeDef } from "../content/biomes/index.ts";
import { BODIES, type BodyId } from "../content/bodies.ts";
import { STATIONS, STATION_IDS, type StationId } from "../content/stations.ts";
import { rockField, type Rock } from "../world/asteroids.ts";
import { Grove } from "../world/grove.ts";
import { Planet } from "../world/planet.ts";
import { latLon, norm, tangents, type V3 } from "../world/vec.ts";

/** A station: the spot ships dock at, and the bulk of the thing behind it. */
export interface Port {
  id: StationId;
  pos: Vector3;
  up: Vector3;
  /** From the dock towards the station. */
  toward: Vector3;
  core: Vector3;
  /** Radius nothing may enter. */
  r: number;
  surface: boolean;
}

/** A dead ship. `yaw` turns it about the up of the place. */
export interface Hulk {
  id: string;
  pos: Vector3;
  up: Vector3;
  yaw: number;
  /** Long axis in metres. */
  length: number;
  name: string;
}

/** A hull lying where it fell. */
export interface Fallen {
  pos: Vector3;
  up: Vector3;
  /** Along its length. */
  axis: Vector3;
  length: number;
}

const BELT_SUN = norm({ x: 0.72, y: 0.34, z: 0.6 });
const UP = new Vector3(0, 1, 0);

/**
 * Where the ship is. Worlds use metres from their centre and stand still while the sun goes round. Belts and the
 * dark between worlds use metres from an arbitrary origin.
 */
export class Place {
  readonly kind: "world" | "belt" | "lane";
  readonly body: BodyId | null;
  readonly biome: BiomeDef | null;
  readonly planet: Planet | null = null;
  readonly grove: Grove | null = null;
  readonly rocks: Rock[] = [];
  readonly ports: Port[] = [];
  readonly hulks: Hulk[] = [];
  readonly fallen: Fallen[] = [];
  private laneSun: V3;

  /** Pass null for the space between worlds, with the way to the star. */
  constructor(body: BodyId | null, seed: number, density: number, laneSun: V3 = BELT_SUN) {
    this.body = body;
    this.laneSun = laneSun;
    const def = body ? BODIES[body] : null;
    this.biome = def?.biome ? BIOMES[def.biome] : null;
    this.kind = !def ? "lane" : def.radius > 0 ? "world" : "belt";
    if (!body || !def?.biome) return;
    if (this.kind === "world") {
      this.planet = new Planet(body, seed);
      this.grove = new Grove(this.planet, density);
      for (const s of this.planet.sites) if (s.kind === "wreck") this.fallen.push(this.lay(s.dir, s.radius));
    }
    for (const id of STATION_IDS) if (STATIONS[id].body === body) this.ports.push(this.port(id));
    if (this.kind === "belt") {
      const clear = this.ports.map((p) => ({ pos: { x: p.core.x, y: p.core.y, z: p.core.z }, r: 620 }));
      for (let i = 0; i < def.wrecks; i++) {
        const a = i * 2.3 + 0.8;
        const pos = new Vector3(Math.cos(a) * (2100 + i * 900), (i - 1) * 240, Math.sin(a) * (2100 + i * 900));
        this.hulks.push({ id: `hulk${i}`, pos, up: UP.clone(), yaw: a * 3, length: 46, name: "Wreck" });
        clear.push({ pos: { x: pos.x, y: pos.y, z: pos.z }, r: 150 });
      }
      this.rocks.push(...rockField(seed, `ring-${body}`, def.biome, 420, 7000, clear));
    }
  }

  private lay(d: V3, turn: number): Fallen {
    const t = tangents(d);
    const up = new Vector3(d.x, d.y, d.z);
    const a = turn * 7 + d.x * 90;
    const axis = new Vector3(t.east.x, t.east.y, t.east.z).multiplyScalar(Math.cos(a)).addScaledVector(new Vector3(t.north.x, t.north.y, t.north.z), Math.sin(a));
    return { pos: up.clone().multiplyScalar(this.planet!.radius + this.planet!.height(d)), up, axis, length: 20 };
  }

  private port(id: StationId): Port {
    const { site } = STATIONS[id];
    if (!this.planet) {
      const toward = new Vector3(0, 0, -1);
      return { id, pos: new Vector3(0, 0, 210), up: UP.clone(), toward, core: new Vector3(), r: 150, surface: false };
    }
    const d = latLon(site.lat, site.lon);
    const t = tangents(d);
    const up = new Vector3(d.x, d.y, d.z);
    const toward = new Vector3(t.north.x, t.north.y, t.north.z);
    const pos = up.clone().multiplyScalar(this.planet.radius + (site.surface ? this.planet.height(d) : site.altitude));
    return { id, pos, up, toward, core: pos.clone().addScaledVector(toward, site.surface ? 130 : 210), r: site.surface ? 72 : 150, surface: site.surface };
  }

  /** No weight and nothing underfoot. */
  get weightless(): boolean {
    return this.planet === null;
  }

  up(p: V3, out: Vector3): Vector3 {
    return this.planet ? out.set(p.x, p.y, p.z).normalize() : out.copy(UP);
  }

  /** Metres above the ground, or infinity where there is none. */
  altitude(p: V3): number {
    if (!this.planet) return Infinity;
    const r = Math.hypot(p.x, p.y, p.z);
    return r - this.planet.radius - this.planet.height({ x: p.x / r, y: p.y / r, z: p.z / r });
  }

  /** Air here compared with the ground. 0 in space. */
  air(p: V3): number {
    if (!this.planet || !this.biome) return 0;
    const h = Math.hypot(p.x, p.y, p.z) - this.planet.radius;
    return this.biome.air.density * Math.exp(-Math.max(0, h) / this.biome.air.scale);
  }

  /** Tells the dark between worlds where in the system it is, so the star stays where it should. */
  drift(from: V3): void {
    if (this.kind === "lane") this.laneSun = norm({ x: -from.x, y: -from.y, z: -from.z });
  }

  /** Unit vector towards the star. */
  sun(time: number): V3 {
    return this.planet ? norm(this.planet.sunAt(time)) : this.laneSun;
  }
}
