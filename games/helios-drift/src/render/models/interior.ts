import { hash2 } from "@demos/core";
import * as THREE from "three";
import { PAINT, SIGNAL } from "../../content/palette.ts";
import type { RoomDef, RoomLook, ShipDef } from "../../content/ships/index.ts";
import type { Hull, WallPiece } from "../../world/interior.ts";
import { Kit, type P3 } from "../kit.ts";
import type { Library } from "../materials.ts";
import { FIXTURE_MODELS, type ScreenKind } from "./fixtures/index.ts";

interface Look {
  wall: number;
  panel: number;
  trim: number;
  floor: number;
  ceiling: number;
  /** Metres between seams. */
  pitch: number;
  style: "padded" | "plate" | "rib" | "clean";
}
const LOOKS: Readonly<Record<RoomLook, Look>> = {
  cockpit: { wall: 0x2b2d2f, panel: 0x4c4b47, trim: 0x232527, floor: 0x35373a, ceiling: 0x3a3b3c, pitch: 0.8, style: "plate" },
  living: { wall: 0x5a5248, panel: 0xa3957e, trim: 0x4b4238, floor: 0x5d4a39, ceiling: 0x8c8375, pitch: 0.95, style: "padded" },
  industrial: { wall: 0x3c4042, panel: 0x74756f, trim: 0x35393b, floor: 0x43474a, ceiling: 0x565a5b, pitch: 1.15, style: "plate" },
  medical: { wall: 0x7b7f7d, panel: 0xc6c8c2, trim: 0x5d6d70, floor: 0x7f8786, ceiling: 0xb4b6b0, pitch: 1.1, style: "clean" },
  lab: { wall: 0x6e6c66, panel: 0xc2bcac, trim: 0x8a6a34, floor: 0x5f615e, ceiling: 0xa9a598, pitch: 1.2, style: "clean" },
  hold: { wall: 0x42453f, panel: 0x7f7a68, trim: 0x4a4d4e, floor: 0x4b4d4b, ceiling: 0x4c4f4e, pitch: 1.6, style: "rib" },
  combat: { wall: 0x2f3438, panel: 0x59626a, trim: 0x2a2e31, floor: 0x3b3f42, ceiling: 0x444a4e, pitch: 1.05, style: "plate" },
};

/** A strip light and the room it lights, in ship space. */
export interface RoomLight {
  a: THREE.Vector3;
  b: THREE.Vector3;
  lo: THREE.Vector3;
  hi: THREE.Vector3;
  color: THREE.Color;
  power: number;
}

export interface InteriorModel {
  group: THREE.Group;
  screens: { kind: ScreenKind; mesh: THREE.Mesh }[];
  lights: RoomLight[];
  /** One per slot, shown as the hold fills. */
  crates: THREE.InstancedMesh;
  /** 0 shut, 1 down. */
  setRamp(t: number): void;
  dispose(): void;
}

const TURN: Record<WallPiece["side"], number> = { fore: 0, aft: Math.PI, port: Math.PI / 2, starboard: -Math.PI / 2 };

/** Puts `build` in a frame on the wall: x along it, y up from the piece's foot, z into the room. */
function onWall(k: Kit, p: WallPiece, build: (w: number, h: number) => void): void {
  const mid = (p.u0 + p.u1) / 2;
  const pos: P3 = p.side === "fore" || p.side === "aft" ? [mid, p.v0, p.at] : [p.at, p.v0, mid];
  k.at(pos, [0, TURN[p.side], 0], () => build(p.u1 - p.u0, p.v1 - p.v0));
}

function wall(k: Kit, p: WallPiece, room: RoomDef, seed: number): void {
  const L = LOOKS[room.look];
  const foot = p.v0 - room.y < 0.05;
  const top = room.y + room.h - p.v1 < 0.05;
  onWall(k, p, (w, h) => {
    k.of("dark").box(w, h, 0.05, L.wall, [0, h / 2, -0.03], undefined, 0);
    const y0 = foot ? 0.16 : 0.015;
    const y1 = h - (top && h > 1 ? 0.13 : 0.015);
    if (foot) {
      k.of("rubber").box(w, 0.13, 0.038, L.trim, [0, 0.065, 0.014], undefined, 0.012);
      // Recessed glowing baseboard deck guide strip for rich low-level interior light contrast.
      const guideCol = room.look === "living" || room.look === "lab" ? 0xffb86a : 0x56c8f2;
      if (w > 1.2) {
        k.of("lit", room.look === "cockpit" ? 0.55 : 1.15).box(w - 0.35, 0.018, 0.012, guideCol, [0, 0.135, 0.028], undefined, 0);
      }
    }
    if (top && h > 1) {
      k.of("dark").box(w, 0.14, 0.12, L.trim, [0, h - 0.07, 0.045], undefined, 0.024);
      // Angled 45-degree chamfered upper bulkhead structural hull cove along ceiling junction.
      k.of("paint").box(w, 0.24, 0.18, L.wall, [0, h - 0.16, 0.08], [Math.PI / 4, 0, 0], 0.015);
    }
    if (y1 - y0 < 0.06 || w < 0.05) return;
    const n = Math.max(1, Math.round(w / L.pitch));
    const pw = w / n;
    const full = y1 - y0 > 1.35;
    const rows: [number, number, boolean][] = full ? [[y0, y0 + 0.72, false], [y0 + 0.82, Math.min(y1, y0 + 2.1), true]] : [[y0, y1, true]];
    if (full && y1 - y0 > 2.4) for (let y = y0 + 2.13; y < y1 - 0.3; y += 1.5) rows.push([y, Math.min(y1, y + 1.47), true]);
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + (i + 0.5) * pw;
      for (const [a, b, upper] of rows) {
        const r = hash2(i * 7 + Math.round(p.at * 10), Math.round(a * 10) + Math.round(p.u0 * 10), seed);
        const ph = b - a;
        const shade = 0.9 + r * 0.18;
        const c = new THREE.Color(upper ? L.panel : L.wall).multiplyScalar(upper ? shade : shade * 1.32).getHex();
        if (L.style === "padded" && upper) {
          // Quilted padded acoustic cabin wall cushions with recessed stitching rails.
          k.of("cloth").box(pw - 0.032, ph - 0.024, 0.065, c, [x, a + ph / 2, 0.024], undefined, 0.03);
          k.of("dark").box(pw - 0.08, 0.018, 0.018, L.trim, [x, a + ph * 0.5, 0.056], undefined, 0.004);
        } else if (L.style === "clean") {
          k.of("gloss").box(pw - 0.02, ph - 0.02, 0.036, c, [x, a + ph / 2, 0.014], undefined, 0.014);
        } else {
          k.of("paint").box(pw - 0.024, ph - 0.024, 0.04, c, [x, a + ph / 2, 0.015], undefined, 0.014);
        }
        if (pw < 0.48 || ph < 0.48 || L.style === "padded") continue;
        // Dense sci-fi wall dressing: recessed glowing telemetry monitors, louvered vents, service hatches, valve manifolds & signage.
        if (r > 0.80) {
          k.of("dark").box(pw * 0.56, 0.24, 0.02, PAINT.ink, [x, a + ph * 0.6, 0.036], undefined, 0.004);
          for (let j = 0; j < 5; j++) k.of("chrome").box(pw * 0.52, 0.016, 0.022, L.trim, [x, a + ph * 0.6 - 0.085 + j * 0.042, 0.042], [0.5, 0, 0], 0);
        } else if (r > 0.62 && upper) {
          // Recessed glowing diagnostic telemetry screen with status bars & chrome bezel!
          const mw = Math.min(pw * 0.62, 0.56);
          const mh = Math.min(ph * 0.42, 0.36);
          const my = a + ph * 0.56;
          k.of("dark").box(mw + 0.06, mh + 0.06, 0.032, PAINT.graphite, [x, my, 0.036], undefined, 0.008);
          k.of("chrome").box(mw + 0.02, mh + 0.02, 0.012, PAINT.steel, [x, my, 0.048], undefined, 0.004);
          k.of("dark").box(mw - 0.02, mh - 0.02, 0.01, PAINT.ink, [x, my, 0.052], undefined, 0);
          k.of("lit", 2.2)
            .box(mw * 0.62, 0.022, 0.008, SIGNAL.instrument, [x - mw * 0.1, my + mh * 0.22, 0.058], undefined, 0)
            .box(mw * 0.48, 0.016, 0.008, 0x56d8ff, [x - mw * 0.14, my + mh * 0.04, 0.058], undefined, 0)
            .box(mw * 0.72, 0.014, 0.008, SIGNAL.friendly, [x - mw * 0.04, my - mh * 0.12, 0.058], undefined, 0)
            .box(mw * 0.28, 0.018, 0.008, SIGNAL.resource, [x + mw * 0.22, my - mh * 0.26, 0.058], undefined, 0);
        } else if (r > 0.46) {
          // Bolted access hatch with handle, hazard stripe & brass pressure valve wheel!
          k.of("paint").box(pw * 0.5, Math.min(0.46, ph * 0.52), 0.026, L.trim, [x, a + ph * 0.5, 0.036], undefined, 0.009);
          k.of("chrome").box(0.1, 0.022, 0.026, PAINT.steel, [x, a + ph * 0.36, 0.054], undefined, 0.005);
          k.of("gloss").box(pw * 0.42, 0.036, 0.008, PAINT.ochre, [x, a + ph * 0.76, 0.044], undefined, 0);
          if (r > 0.54) {
            k.of("brass").torus(0.055, 0.01, PAINT.brass, [x + pw * 0.18, a + ph * 0.52, 0.068], undefined, 14, 6);
          }
        } else if (r > 0.34) {
          k.of("gloss").box(pw * 0.36, 0.055, 0.008, PAINT.ochre, [x - pw * 0.18, b - 0.12, 0.034], undefined, 0);
          k.of("lit", 1.8).box(0.07, 0.016, 0.012, SIGNAL.instrument, [x + pw * 0.26, b - 0.12, 0.036], undefined, 0);
        }
      }
      // Sculpted vertical bulkhead rib pillars framing every wall bay (breaks flat boxy walls!).
      if (full && (L.style === "rib" || i % 2 === 0)) {
        const ribW = L.style === "rib" ? 0.16 : 0.10;
        const ribD = L.style === "rib" ? 0.18 : 0.11;
        k.of("dark").box(ribW, h, ribD, L.trim, [x - pw / 2, h / 2, ribD * 0.42], undefined, 0.024);
        k.of("chrome").box(ribW * 0.32, h - 0.36, 0.018, PAINT.steel, [x - pw / 2, h / 2, ribD * 0.88], undefined, 0.004);
      }
    }
    if (full) {
      k.of("dark").box(w, 0.085, 0.06, L.trim, [0, y0 + 0.77, 0.028], undefined, 0.018);
      if (L.style === "clean" || L.style === "padded") {
        k.of("chrome").rod([-w / 2 + 0.06, y0 + 0.77, 0.085], [w / 2 - 0.06, y0 + 0.77, 0.085], 0.016, PAINT.steel, 10);
      } else if (w > 1.4) {
        k.of("chrome").rod([-w / 2, h - 0.22, 0.085], [w / 2, h - 0.22, 0.085], 0.028, PAINT.steel, 10)
          .of("brass").rod([-w / 2, h - 0.30, 0.072], [w / 2, h - 0.30, 0.072], 0.019, PAINT.brass, 10);
      }
    }
  });
}

function floor(k: Kit, r: RoomDef): void {
  const L = LOOKS[r.look];
  const [w, d] = [r.x[1] - r.x[0], r.z[1] - r.z[0]];
  const [cx, cz] = [(r.x[0] + r.x[1]) / 2, (r.z[0] + r.z[1]) / 2];
  k.of("dark").box(w, 0.1, d, L.wall, [cx, r.y - 0.065, cz], undefined, 0);
  const nx = Math.max(1, Math.round(w / 1.15));
  const nz = Math.max(1, Math.round(d / 1.15));
  // Satin aerospace deck plating with recessed metallic runners (avoids wet mirror-tile glare).
  const deckFinish = r.look === "living" ? "cloth" : "paint";
  k.of(deckFinish);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const s = 0.92 + hash2(i, j, 41) * 0.16;
    k.box(w / nx - 0.014, 0.03, d / nz - 0.014, new THREE.Color(L.floor).multiplyScalar(s).getHex(), [r.x[0] + ((i + 0.5) * w) / nx, r.y - 0.015, r.z[0] + ((j + 0.5) * d) / nz], undefined, 0.007);
  }
  if (r.look === "hold" || r.look === "industrial") {
    k.of("gloss");
    for (const s of [-1, 1]) if (w > 4) k.box(0.07, 0.004, d - 0.3, PAINT.warn, [cx + s * (w * 0.13 + 0.55), r.y + 0.001, cz], undefined, 0);
  } else if (d > 2.2) {
    k.of("chrome");
    for (const s of [-1, 1]) k.box(0.032, 0.005, d - 0.45, PAINT.steel, [cx + s * Math.min(w * 0.32, 0.88), r.y + 0.002, cz], undefined, 0);
  }
}

function ceiling(k: Kit, r: RoomDef, name: string, h: Hull): void {
  const L = LOOKS[r.look];
  const y = r.y + r.h;
  const hole = h.panes.find((p) => p.room === name && p.roof)?.roof;
  const plate = (x0: number, x1: number, z0: number, z1: number) => {
    if (x1 - x0 > 0.02 && z1 - z0 > 0.02) k.of("paint").box(x1 - x0, 0.08, z1 - z0, L.ceiling, [(x0 + x1) / 2, y + 0.04, (z0 + z1) / 2], undefined, 0);
  };
  if (hole) {
    plate(r.x[0], r.x[1], r.z[0], hole.z0);
    plate(r.x[0], r.x[1], hole.z1, r.z[1]);
    plate(r.x[0], hole.x0, hole.z0, hole.z1);
    plate(hole.x1, r.x[1], hole.z0, hole.z1);
    k.of("dark");
    const frame = 0.09;
    for (const x of [hole.x0, hole.x1]) k.box(frame, 0.16, hole.z1 - hole.z0 + frame, L.trim, [x, y, (hole.z0 + hole.z1) / 2]);
    for (const z of [hole.z0, hole.z1]) k.box(hole.x1 - hole.x0 + frame, 0.16, frame, L.trim, [(hole.x0 + hole.x1) / 2, y, z]);
    const n = Math.max(1, Math.round((hole.x1 - hole.x0) / 1.3));
    for (let i = 1; i < n; i++) k.box(0.07, 0.13, hole.z1 - hole.z0, L.trim, [hole.x0 + ((hole.x1 - hole.x0) * i) / n, y, (hole.z0 + hole.z1) / 2]);
  } else plate(r.x[0], r.x[1], r.z[0], r.z[1]);
  k.of("dark");
  const w = r.x[1] - r.x[0];
  const deep = r.h > 4 ? 0.34 : 0.09;
  for (let z = r.z[0] + 0.7; z < r.z[1] - 0.2; z += r.h > 4 ? 2.4 : 1.25) if (!hole || z < hole.z0 - 0.1 || z > hole.z1 + 0.1) k.box(w, deep, deep * 0.8, L.trim, [(r.x[0] + r.x[1]) / 2, y - deep / 2, z], undefined, 0.02);
  if (r.look === "industrial" || r.look === "combat" || r.look === "hold") {
    k.of("chrome").rod([r.x[0] + 0.24, y - 0.12, r.z[0]], [r.x[0] + 0.24, y - 0.12, r.z[1]], 0.045, PAINT.steel, 10);
    k.of("brass").rod([r.x[0] + 0.38, y - 0.12, r.z[0]], [r.x[0] + 0.38, y - 0.12, r.z[1]], 0.03, PAINT.brass, 10);
    k.of("metal").rod([r.x[0] + 0.5, y - 0.12, r.z[0]], [r.x[0] + 0.5, y - 0.12, r.z[1]], 0.055, 0x6b7074, 10);
  }
}

/** The fittings are drawn here. The same numbers light the room, in the shader. */
function lamps(k: Kit, r: RoomDef, hole: { z0: number; z1: number } | undefined): RoomLight[] {
  const [w, d] = [r.x[1] - r.x[0], r.z[1] - r.z[0]];
  const y = r.y + r.h - (r.h > 4 ? 0.5 : 0.1);
  const z0 = hole ? Math.min(r.z[1] - 0.6, hole.z1 + 0.2) : r.z[0] + Math.min(0.5, d * 0.16);
  const z1 = r.z[1] - Math.min(0.5, d * 0.16);
  const rows = w > 5 ? [-0.24, 0.24] : [0];
  const cx = (r.x[0] + r.x[1]) / 2;
  for (const o of rows) {
    const n = Math.max(1, Math.round((z1 - z0) / 2.2));
    for (let i = 0; i < n; i++) {
      const l = (z1 - z0) / n - 0.25;
      const z = z0 + ((i + 0.5) * (z1 - z0)) / n;
      const lx = cx + o * w;
      // Recessed diffuser troffer with brushed chrome reflector rails and cross-louvers prevents glare blowout.
      k.of("dark").box(0.26, 0.065, l + 0.12, PAINT.graphite, [lx, y + 0.032, z], undefined, 0.015);
      k.of("chrome");
      for (const s of [-1, 1]) k.box(0.02, 0.042, l + 0.06, PAINT.steel, [lx + s * 0.095, y + 0.002, z], undefined, 0.006);
      const ribs = Math.max(2, Math.round(l / 0.42));
      for (let j = 1; j < ribs; j++) k.box(0.17, 0.022, 0.016, PAINT.slate, [lx, y - 0.006, z - l / 2 + (l * j) / ribs], undefined, 0.003);
      k.of("lit", r.look === "cockpit" ? 0.42 : 1.05).box(0.125, 0.016, l, r.light, [lx, y + 0.002, z], undefined, 0.004);
    }
  }
  const c = new THREE.Color(r.light).multiplyScalar(r.look === "cockpit" ? 0.42 : r.look === "combat" ? 0.72 : 0.92);
  const fall = 0.72 + (r.h * 0.56) ** 2 + (w * 0.18) ** 2;
  return rows.map((o) => ({
    a: new THREE.Vector3(cx + o * w, y - 0.12, z0),
    b: new THREE.Vector3(cx + o * w, y - 0.12, z1),
    lo: new THREE.Vector3(r.x[0], r.y, r.z[0]),
    hi: new THREE.Vector3(r.x[1], r.y + r.h, r.z[1]),
    color: c.clone().multiplyScalar(rows.length > 1 ? 0.62 : 1),
    power: 2.25 * fall,
  }));
}

function windows(k: Kit, h: Hull, glass: THREE.BufferGeometry[]): void {
  for (const p of h.panes) {
    if (p.roof) {
      const { x0, x1, z0, z1, y } = p.roof;
      glass.push(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(Math.PI / 2).translate((x0 + x1) / 2, y + 0.02, (z0 + z1) / 2));
      continue;
    }
    onWall(k, p, (w, hh) => {
      k.of("dark");
      for (const y of [0, hh]) k.box(w + 0.1, 0.075, 0.17, PAINT.slate, [0, y, -0.02], undefined, 0.018);
      for (const x of [-w / 2, w / 2]) k.box(0.075, hh, 0.17, PAINT.slate, [x, hh / 2, -0.02], undefined, 0.018);
      const n = Math.max(1, Math.round(w / 1.55));
      for (let i = 1; i < n; i++) k.box(0.058, hh, 0.14, PAINT.slate, [-w / 2 + (w * i) / n, hh / 2, -0.02], undefined, 0.016);
      // Machined chrome inner reveal catches rim highlights so canopy bars read cleanly against space.
      k.of("chrome");
      for (const y of [0.038, hh - 0.038]) k.box(w - 0.02, 0.014, 0.024, PAINT.steel, [0, y, 0.055], undefined, 0.003);
      for (const x of [-w / 2 + 0.038, w / 2 - 0.038]) k.box(0.014, hh - 0.06, 0.024, PAINT.steel, [x, hh / 2, 0.055], undefined, 0.003);
      for (let i = 1; i < n; i++) k.box(0.015, hh - 0.06, 0.024, PAINT.steel, [-w / 2 + (w * i) / n, hh / 2, 0.048], undefined, 0.003);
    });
    const g = new THREE.PlaneGeometry(p.u1 - p.u0, p.v1 - p.v0).rotateY(TURN[p.side]);
    const mid = (p.u0 + p.u1) / 2;
    const flat = p.side === "fore" || p.side === "aft";
    glass.push(g.translate(flat ? mid : p.at, (p.v0 + p.v1) / 2, flat ? p.at : mid));
  }
}

function doorways(k: Kit, h: Hull): void {
  for (const d of h.doorways) {
    const across = d.side === "fore" || d.side === "aft";
    k.at([d.x, d.y, d.z], [0, across ? 0 : Math.PI / 2, 0], () => {
      const t = d.gap + 0.16;
      k.of("dark");
      for (const s of [-1, 1]) {
        k.box(0.11, d.h + 0.08, t, PAINT.slate, [s * (d.w / 2 + 0.035), d.h / 2, 0], undefined, 0.025);
        k.of("chrome").box(0.022, d.h - 0.12, t + 0.022, PAINT.steel, [s * (d.w / 2 - 0.015), d.h / 2, 0], undefined, 0.004).of("dark");
      }
      k.box(d.w + 0.18, 0.11, t, PAINT.slate, [0, d.h + 0.035, 0], undefined, 0.025);
      k.of("chrome").box(d.w, 0.03, t, PAINT.steel, [0, -0.012, 0], undefined, 0.006);
      k.of("lit", 1.35).box(d.w * 0.44, 0.016, t + 0.012, SIGNAL.instrument, [0, d.h + 0.052, 0], undefined, 0);
    });
  }
}

function decks(k: Kit, ship: ShipDef): void {
  for (const d of ship.interior.decks) {
    const [w, l] = [d.x[1] - d.x[0], d.z[1] - d.z[0]];
    const [cx, cz] = [(d.x[0] + d.x[1]) / 2, (d.z[0] + d.z[1]) / 2];
    if (d.look === "stairs") {
      const rise = Math.abs(d.y[1] - d.y[0]);
      const n = Math.round(rise / 0.2);
      const zUp = d.along === "z";
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        const y = d.y[0] + (d.y[1] - d.y[0]) * t;
        k.of("chrome").box(zUp ? w - 0.06 : l / n + 0.06, 0.04, zUp ? l / n + 0.06 : l - 0.06, 0x6a7278, zUp ? [cx, y, d.z[0] + t * l] : [d.x[0] + t * w, y, cz], undefined, 0.008);
      }
      k.of("dark");
      for (const s of [-1, 1]) {
        const x = cx + s * (w / 2 - 0.02);
        k.box(0.05, 0.24, Math.hypot(l, rise), PAINT.slate, [x, (d.y[0] + d.y[1]) / 2 - 0.05, cz], [-Math.atan2(d.y[1] - d.y[0], l), 0, 0]);
        k.of("gloss").rod([x, d.y[0] + 0.95, d.z[0]], [x, d.y[1] + 0.95, d.z[1]], 0.024, PAINT.ochre, 10).of("dark");
      }
      continue;
    }
    const y = d.y[0];
    // Grating: bars both ways over beams.
    k.of("metal");
    for (let x = d.x[0] + 0.1; x < d.x[1]; x += 0.16) k.box(0.03, 0.03, l, 0x585e62, [x, y - 0.018, cz], undefined, 0);
    for (let z = d.z[0] + 0.15; z < d.z[1]; z += 0.45) k.box(w, 0.035, 0.03, 0x4a5054, [cx, y - 0.03, z], undefined, 0);
    k.of("dark");
    for (const x of d.x) k.box(0.08, 0.16, l, PAINT.slate, [x + (x < cx ? 0.04 : -0.04), y - 0.09, cz], undefined, 0.02);
    for (const z of d.z) k.box(w, 0.16, 0.08, PAINT.slate, [cx, y - 0.09, z + (z < cz ? 0.04 : -0.04)], undefined, 0.02);
  }
  for (const r of ship.interior.rails) {
    const [a, b] = [r.from, r.to];
    k.of("gloss").rod([a[0], r.y + 1.05, a[1]], [b[0], r.y + 1.05, b[1]], 0.027, PAINT.ochre, 10);
    k.of("chrome").rod([a[0], r.y + 0.55, a[1]], [b[0], r.y + 0.55, b[1]], 0.017, PAINT.steel, 10);
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.5));
    for (let i = 0; i <= n; i++) {
      const x = a[0] + ((b[0] - a[0]) * i) / n;
      const z = a[1] + ((b[1] - a[1]) * i) / n;
      k.rod([x, r.y - 0.05, z], [x, r.y + 1.05, z], 0.022, PAINT.steel, 10);
    }
  }
}

function crateGeometry(s: number): THREE.BufferGeometry {
  const k = new Kit();
  k.of("paint").box(s - 0.06, s - 0.06, s - 0.06, 0xffffff, [0, 0, 0], undefined, 0.02);
  k.of("dark");
  for (const x of [-1, 1]) for (const y of [-1, 1]) {
    const o = (s - 0.1) / 2;
    k.box(0.1, 0.1, s - 0.01, 0x8c9196, [x * o, y * o, 0], undefined, 0.02).box(s - 0.01, 0.1, 0.1, 0x8c9196, [0, x * o, y * o], undefined, 0.02).box(0.1, s - 0.01, 0.1, 0x8c9196, [x * o, 0, y * o], undefined, 0.02);
  }
  for (const [r, z] of [[0, s / 2], [Math.PI, -s / 2]] as const) k.of("lit", 0.35).box(s * 0.3, s * 0.12, 0.01, 0xffffff, [0, s * 0.12, z - Math.sign(z) * 0.024], [0, r, 0], 0);
  return k.build();
}

/** Everything inside a ship, from its floor plan. */
export function buildInterior(ship: ShipDef, hull: Hull, lib: Library): InteriorModel {
  const group = new THREE.Group();
  const walls = new Kit();
  const fit = new Kit();
  const glass: THREE.BufferGeometry[] = [];
  const lights: RoomLight[] = [];
  const screens: InteriorModel["screens"] = [];
  const rooms = ship.interior.rooms;
  const plane = new THREE.PlaneGeometry(1, 1);

  hull.walls.forEach((p, i) => wall(walls, p, rooms[p.room]!, i));
  for (const [name, r] of Object.entries(rooms)) {
    floor(walls, r);
    ceiling(walls, r, name, hull);
    lights.push(...lamps(fit, r, hull.panes.find((p) => p.room === name && p.roof)?.roof));
  }
  windows(walls, hull, glass);
  doorways(walls, hull);
  decks(walls, ship);
  const sizes = new Map(hull.spots.map((s) => [s, s.def.size]));
  for (const s of hull.spots) {
    const rot = (s.turn * Math.PI) / 2;
    fit.at([s.x, s.y, s.z], [0, rot, 0], () => {
      FIXTURE_MODELS[s.kind](fit, sizes.get(s)!, {
        room: rooms[s.room]!,
        at: s,
        screen: (kind, w, h, pos, r = [0, 0, 0]) => {
          const m = new THREE.Mesh(plane);
          const o = new THREE.Object3D();
          o.position.set(s.x, s.y, s.z);
          o.rotation.y = rot;
          m.position.set(...pos);
          m.rotation.set(...r);
          m.scale.set(w, h, 1);
          o.add(m);
          o.updateMatrixWorld(true);
          // Flattened, so the display hangs straight off the ship.
          m.matrix.copy(m.matrixWorld);
          m.matrixAutoUpdate = false;
          group.add(m);
          screens.push({ kind, mesh: m });

          // Anti-glare reflective protective glass cover mounted 4mm proud of every MFD screen.
          const cover = new THREE.Mesh(plane, lib.mfdGlass);
          const co = new THREE.Object3D();
          co.position.set(s.x, s.y, s.z);
          co.rotation.y = rot;
          cover.position.set(...pos);
          cover.rotation.set(...r);
          cover.translateZ(0.004);
          cover.scale.set(w * 1.008, h * 1.008, 1);
          co.add(cover);
          co.updateMatrixWorld(true);
          cover.matrix.copy(cover.matrixWorld);
          cover.matrixAutoUpdate = false;
          cover.renderOrder = 22;
          group.add(cover);
        },
      });
    });
  }

  const mesh = (k: Kit, m: THREE.Material) => {
    const o = new THREE.Mesh(k.build(), m);
    o.receiveShadow = true;
    group.add(o);
    return o;
  };
  const shell = mesh(walls, lib.wall);
  shell.castShadow = true;
  mesh(fit, lib.fitting).castShadow = true;
  const panes = glass.map((g) => {
    const m = new THREE.Mesh(g, lib.glass);
    m.renderOrder = 20;
    group.add(m);
    return m;
  });

  const crates = new THREE.InstancedMesh(crateGeometry(ship.crateSize), lib.fitting, Math.max(1, hull.slots.length));
  crates.frustumCulled = false;
  crates.receiveShadow = true;
  const m4 = new THREE.Matrix4();
  hull.slots.forEach((s, i) => {
    crates.setMatrixAt(i, m4.makeTranslation(s.x, s.y, s.z));
    crates.setColorAt(i, new THREE.Color(1, 1, 1));
  });
  crates.count = 0;
  group.add(crates);

  // The ramp is the door: it hinges down, then a second leaf slides out to the ground.
  const r = hull.ramp;
  const hinge = new THREE.Group();
  hinge.position.set(r.x + r.dx * 0.12, r.y, r.z + r.dz * 0.12);
  hinge.rotation.y = Math.atan2(r.dx, r.dz);
  const leaf = (w: number, l: number, inner: boolean) => {
    const k = new Kit();
    k.of("dark").box(w, 0.1, l, PAINT.slate, [0, -0.05, l / 2], undefined, 0.02);
    k.of("chrome");
    for (let z = 0.2; z < l - 0.05; z += 0.32) k.box(w - 0.3, 0.02, 0.05, PAINT.steel, [0, 0.005, z], undefined, 0.004);
    k.of("paint");
    for (const s of [-1, 1]) k.box(0.07, 0.014, l - 0.1, PAINT.warn, [s * (w / 2 - 0.08), 0.004, l / 2], undefined, 0);
    if (inner) for (const s of [-1, 1]) k.of("lit", 2.2).box(0.03, 0.015, l - 0.4, SIGNAL.instrument, [s * (w / 2 - 0.02), 0.004, l / 2], undefined, 0);
    const m = new THREE.Mesh(k.build(), lib.prop);
    m.castShadow = m.receiveShadow = true;
    return m;
  };
  const full = Math.hypot(r.length, r.drop);
  const first = leaf(r.w - 0.04, r.h, true);
  const second = leaf(r.w - 0.2, full - r.h + 0.5, false);
  second.position.y = -0.1;
  hinge.add(first, second);
  group.add(hinge);
  const down = Math.atan2(r.drop, r.length);
  const setRamp = (t: number) => {
    const swing = Math.min(1, t / 0.7);
    const slide = Math.max(0, (t - 0.55) / 0.45);
    hinge.rotation.set(-Math.PI / 2 + (Math.PI / 2 + down) * (swing * swing * (3 - 2 * swing)), Math.atan2(r.dx, r.dz), 0, "YXZ");
    second.position.z = Math.max(0.02, r.h - 0.5 - (1 - slide) * (full - r.h));
    second.visible = t > 0.5;
  };
  setRamp(0);

  return {
    group,
    screens,
    lights,
    crates,
    setRamp,
    dispose: () => {
      group.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
      for (const p of panes) p.geometry.dispose();
      crates.dispose();
      plane.dispose();
    },
  };
}
