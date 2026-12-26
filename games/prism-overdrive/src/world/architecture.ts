import type { SeededRng } from "@demos/core";
import { SHOULDER, type Clearance } from "./clearance.ts";
import type { Track } from "./track.ts";
import { add, cross, scale, unit, type V3 } from "./vec.ts";
import { collapse, type Grid, type Tile } from "./wfc.ts";

export const MODULES = ["plinth", "shaft", "cap", "spire", "drum", "barLow", "barTop", "shoulder", "span", "walk", "walkEnd", "cluster", "float"] as const;
export type ModuleKind = (typeof MODULES)[number];

export interface Piece {
  kind: ModuleKind;
  p: V3;
  /** Right, up and ahead of the piece. */
  r: V3;
  u: V3;
  t: V3;
  /** Metres it covers across the road. Only spans differ. */
  wide: number;
  /** Which of the 16 music bands moves it. */
  band: number;
  level: number;
}

export const CELL = { across: 9, high: 9, along: 30 } as const;
/** Columns: far left, near left, over the road, near right, far right. */
const COLUMNS = 5;
const LEVELS = 4;
/** The level arches cross at, 18 m up. */
const CROSS = 2;

type Kinds = Readonly<Record<string, ModuleKind | null>>;
/** Which model stands for each tile. Mirrored tiles share one. */
const MODEL: Kinds = { air: null, plinth: "plinth", shaft: "shaft", cap: "cap", spire: "spire", drum: "drum", barLow: "barLow", barTop: "barTop", armL: "shoulder", armR: "shoulder", span: "span", walk: "walk", walkFrom: "walkEnd", walkTo: "walkEnd", cluster: "cluster", float: "float" };

export function tilesFor(a: Track["def"]["architecture"]): Tile[] {
  const d = a.density;
  const t = (id: string, weight: number, xp: string, xn: string, yp: string, yn: string, zp = "", zn = ""): Tile => ({ id, weight: Math.max(1e-3, weight), sockets: [xp, xn, yp, yn, zp, zn] });
  return [
    t("air", 1, "", "", "air", "air"),
    // A tower: something on the ground, any number of shafts, something on top.
    t("plinth", d * 0.75 * a.monolith, "", "", "post", "ground"),
    t("shaft", 0.8, "", "", "post", "post"),
    t("cap", 0.7 * a.monolith, "", "", "air", "post"),
    t("spire", 0.7 * a.crystal, "", "", "air", "post"),
    // An equalizer: bars that only stack on bars.
    t("drum", d * 0.6 * a.equalizer, "", "", "bars", "ground"),
    t("barLow", 0.5, "", "", "bars", "bars"),
    t("barTop", 0.6, "", "", "air", "bars"),
    // An arch: an arm on each side and a span between, or none of them.
    t("armL", 0.9 * a.arch, "beam", "", "air", "post"),
    t("armR", 0.9 * a.arch, "", "beam", "air", "post"),
    t("span", 1.6 * a.arch, "beam", "beam", "air", "air"),
    // A walkway from one tower to the next along the road.
    t("walkFrom", 0.3, "", "", "post", "post", "deck", ""),
    t("walk", 0.22, "", "", "post", "post", "deck", "deck"),
    t("walkTo", 0.3, "", "", "post", "post", "", "deck"),
    t("cluster", d * 0.5 * a.crystal, "", "", "air", "ground"),
    t("float", d * 0.13 * a.float, "", "", "air", "air"),
  ];
}

export interface Architecture {
  pieces: Piece[];
  tiles: readonly Tile[];
  grid: Grid;
  cells: Int8Array;
}

/** Fills the verge with buildings that agree with each other and never reach over the road's own space. */
export function raise(track: Track, clear: Clearance, rng: SeededRng): Architecture {
  const long = Math.floor(track.length / CELL.along);
  const pitch = track.length / long;
  const grid: Grid = { size: [COLUMNS, LEVELS, long], ring: true };
  const tiles = tilesFor(track.def.architecture);
  const slot = (x: number, y: number, z: number): Omit<Piece, "kind"> => {
    const s = (z + 0.5) * pitch;
    const at = track.place(s);
    const upright = track.def.anchor === "ground";
    const t = upright ? unit([at.t[0], 0, at.t[2]]) : at.t;
    const u: V3 = upright ? [0, 1, 0] : at.u;
    const r = upright ? cross(t, u) : at.r;
    const near = track.half + SHOULDER + 8;
    const side = x === 2 ? 0 : (x < 2 ? -1 : 1) * (near + (x === 0 || x === 4 ? 17 : 0));
    return { p: add(add(at.p, scale(r, side)), scale(u, y * CELL.high)), r, u, t, wide: x === 2 ? near * 2 : CELL.across, band: Math.min(15, Math.floor(((z * 5 + x * 3) % 16))), level: y };
  };
  const open = new Uint8Array(COLUMNS * LEVELS * long);
  for (let z = 0; z < long; z++)
    for (let y = 0; y < LEVELS; y++)
      for (let x = 0; x < COLUMNS; x++) {
        const c = slot(x, y, z);
        const balls = x === 2 ? [-0.36, -0.18, 0, 0.18, 0.36].map((k) => add(c.p, add(scale(c.r, c.wide * k), scale(c.u, 6)))) : [add(c.p, scale(c.u, 4.5))];
        if (x === 2 ? y === CROSS && balls.every((b) => clear.clears(b, 2.4)) : balls.every((b) => clear.clears(b, 6.2))) open[x + COLUMNS * (y + LEVELS * z)] = 1;
      }

  const allow = (t: Tile, x: number, y: number, z: number): boolean => {
    if (t.id === "air") return true;
    if (!open[x + COLUMNS * (y + LEVELS * z)]) return false;
    if (t.id === "span") return x === 2;
    if (x === 2) return false;
    if (t.id === "armL") return x === 1 && y === CROSS;
    if (t.id === "armR") return x === 3 && y === CROSS;
    if (t.sockets[3] === "ground") return y === 0;
    if (t.sockets[2] !== "air" && y === LEVELS - 1) return false;
    if (t.id === "float") return y > 0;
    return y > 0;
  };
  const cells = collapse(tiles, grid, allow, rng);
  const pieces: Piece[] = [];
  cells.forEach((tile, i) => {
    const kind = MODEL[tiles[tile]!.id];
    if (!kind) return;
    const [x, y, z] = [i % COLUMNS, Math.floor(i / COLUMNS) % LEVELS, Math.floor(i / (COLUMNS * LEVELS))];
    const piece = { kind, ...slot(x, y, z) };
    // Arms reach towards the road: their right points at it.
    if (tiles[tile]!.id === "armR") Object.assign(piece, { r: scale(piece.r, -1), t: scale(piece.t, -1) });
    if (tiles[tile]!.id === "walkTo") Object.assign(piece, { r: scale(piece.r, -1), t: scale(piece.t, -1) });
    pieces.push(piece);
  });
  return { pieces, tiles, grid, cells };
}
