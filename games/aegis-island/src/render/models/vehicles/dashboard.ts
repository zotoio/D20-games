import * as THREE from "three";
import type { Vec3 } from "../../../content/units.ts";
import type { Workshop } from "../workshop.ts";

export interface DashTelemetry {
  /** Forward speed in m/s (signed). */
  speed: number;
  /** Top speed reference in m/s for gauge scaling. */
  top: number;
  /** Throttle input [-1..1]. */
  throttle: number;
  /** Boost reserve [0..1]. */
  boost: number;
  /** Hull integrity [0..1]. */
  hp: number;
  /** Heading in radians (0 = -Z north). */
  yaw: number;
  /** Vehicle pitch in radians. */
  pitch: number;
  /** Vehicle roll in radians. */
  roll: number;
  /** Height / hover clearance in metres. */
  alt: number;
  lights: boolean;
  braking: boolean;
  boosting: boolean;
  overWater: boolean;
  active: boolean;
}

export type DashUpdateFn = (t: DashTelemetry) => void;

interface SharedDash {
  mat: THREE.MeshStandardMaterial;
  screenGeo: THREE.BufferGeometry;
  glassGeo: THREE.BufferGeometry;
  update: DashUpdateFn;
}

const CACHE = new WeakMap<Workshop, Map<string, SharedDash>>();

function getCache(w: Workshop): Map<string, SharedDash> {
  let map = CACHE.get(w);
  if (!map) {
    map = new Map();
    CACHE.set(w, map);
  }
  return map;
}

const DEFAULT_TELEMETRY: DashTelemetry = {
  speed: 0,
  top: 28,
  throttle: 0,
  boost: 0.92,
  hp: 1,
  yaw: 0.42,
  pitch: 0,
  roll: 0,
  alt: 0.95,
  lights: true,
  braking: false,
  boosting: false,
  overWater: false,
  active: true,
};

function makeDashUnit(
  w: Workshop,
  key: string,
  texW: number,
  texH: number,
  panelW: number,
  panelH: number,
  draw: (ctx: CanvasRenderingContext2D, t: DashTelemetry, pulse: number) => void,
): SharedDash {
  const cache = getCache(w);
  const existing = cache.get(key);
  if (existing) return existing;

  const canvas = document.createElement("canvas");
  canvas.width = texW;
  canvas.height = texH;
  const ctx = canvas.getContext("2d");
  const tex = w.track(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;

  // Emissive map stays cleanly under the bloom threshold (1.08) so dial numerals and needles stay razor-sharp.
  const mat = w.track(
    new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 1.02,
      roughness: 0.24,
      metalness: 0.08,
    }),
  );

  // Preserve full UVs on PlaneGeometry (Kit strips UVs for triplanar meshes).
  const screenGeo = w.track(new THREE.PlaneGeometry(panelW, panelH));
  const glassGeo = w.track(new THREE.PlaneGeometry(panelW * 1.01, panelH * 1.01, 8, 2));
  const pos = glassGeo.attributes.position!;
  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i) / (panelW * 0.505);
    const ny = pos.getY(i) / (panelH * 0.505);
    const crown = Math.max(0, 1 - nx * nx * 0.72 - ny * ny * 0.35) * 0.009;
    pos.setZ(i, 0.005 + crown);
  }
  glassGeo.computeVertexNormals();

  let lastDraw = -1e9;
  const update: DashUpdateFn = (t) => {
    if (!ctx) return;
    const now = typeof performance !== "undefined" ? performance.now() : 0;
    if (now - lastDraw < 48) return;
    lastDraw = now;
    draw(ctx, t, now * 0.001);
    tex.needsUpdate = true;
  };
  if (ctx) {
    draw(ctx, DEFAULT_TELEMETRY, 0);
    tex.needsUpdate = true;
  }

  const unit: SharedDash = { mat, screenGeo, glassGeo, update };
  cache.set(key, unit);
  return unit;
}

function headingDeg(yaw: number): number {
  const d = ((-yaw * 180) / Math.PI) % 360;
  return (d + 360) % 360;
}

function cardinal(deg: number): string {
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return dirs[Math.round(deg / 45) % 8]!;
}

/** Draws a precision analog automotive gauge with ticks, redline arc, hub, and backlit needle. */
function drawDial(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  frac: number,
  maxVal: number,
  stepCount: number,
  redStart: number,
  label: string,
  unit: string,
  accent: string,
): void {
  const a0 = Math.PI * 0.76;
  const a1 = Math.PI * 2.24;
  const span = a1 - a0;

  // Recessed brushed dark-slate dial face.
  const grad = ctx.createRadialGradient(cx, cy - r * 0.25, r * 0.08, cx, cy, r);
  grad.addColorStop(0, "#121d24");
  grad.addColorStop(0.76, "#080f14");
  grad.addColorStop(1, "#04080b");
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  // Outer machined dial ring & subtle inner track.
  ctx.strokeStyle = "rgba(148, 198, 210, 0.36)";
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.85, a0, a1);
  ctx.strokeStyle = "rgba(120, 175, 192, 0.22)";
  ctx.lineWidth = 6;
  ctx.stroke();

  // Active illuminated sweep arc.
  const clamped = Math.max(0, Math.min(1, frac));
  if (clamped > 0.004) {
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.85, a0, a0 + span * clamped);
    ctx.strokeStyle = clamped >= redStart ? "#ff5232" : accent;
    ctx.lineWidth = 6;
    ctx.stroke();
  }

  // Redline danger zone.
  if (redStart < 1) {
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.93, a0 + span * redStart, a1);
    ctx.strokeStyle = "#e83b28";
    ctx.lineWidth = 3.5;
    ctx.stroke();
  }

  // Major & minor graduation ticks + numerals.
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "700 13px monospace";
  const sub = stepCount * 4;
  for (let i = 0; i <= sub; i++) {
    const u = i / sub;
    const a = a0 + span * u;
    const major = i % 4 === 0;
    const inner = r * (major ? 0.72 : 0.81);
    const outer = r * 0.91;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
    ctx.strokeStyle = u >= redStart ? "#ff5c3d" : major ? "#e5f6f8" : "rgba(170, 212, 220, 0.45)";
    ctx.lineWidth = major ? 2.4 : 1.2;
    ctx.stroke();
    if (major) {
      const val = Math.round((i / sub) * maxVal);
      ctx.fillStyle = u >= redStart ? "#ff7759" : "#cde8ee";
      ctx.fillText(String(val), cx + Math.cos(a) * r * 0.56, cy + Math.sin(a) * r * 0.56);
    }
  }

  // Dial title & digital value readout at bottom.
  ctx.font = "600 11px monospace";
  ctx.fillStyle = "rgba(165, 208, 218, 0.72)";
  ctx.fillText(label, cx, cy - r * 0.22);
  ctx.font = "700 16px monospace";
  ctx.fillStyle = "#eafbff";
  ctx.fillText(unit, cx, cy + r * 0.58);

  // Glowing needle with counterweight tail & brushed hub cap.
  const na = a0 + span * clamped;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(na);
  ctx.beginPath();
  ctx.moveTo(-r * 0.2, -2.5);
  ctx.lineTo(r * 0.78, -1.2);
  ctx.lineTo(r * 0.78, 1.2);
  ctx.lineTo(-r * 0.2, 2.5);
  ctx.closePath();
  ctx.fillStyle = "#ff6830";
  ctx.fill();
  ctx.restore();

  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.13, 0, Math.PI * 2);
  ctx.fillStyle = "#2b3942";
  ctx.fill();
  ctx.strokeStyle = "#9ab6c2";
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawRoverCluster(ctx: CanvasRenderingContext2D, t: DashTelemetry): void {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  ctx.fillStyle = "#060b0f";
  ctx.fillRect(0, 0, W, H);

  // Subtle brushed instrument fascia gridlines.
  ctx.strokeStyle = "rgba(110, 185, 198, 0.14)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(4, 4, W - 8, H - 8);

  const kmh = Math.round(Math.abs(t.speed) * 3.6);
  const speedFrac = Math.min(1, kmh / 140);
  const gear = t.speed < -0.5 ? "R" : kmh < 2 && Math.abs(t.throttle) < 0.08 ? "P" : String(Math.min(4, 1 + Math.floor(kmh / 28)));
  const gearSpan = (kmh % 28) / 28;
  const rpm = gear === "P" ? 0.12 + Math.abs(t.throttle) * 0.2 : Math.min(0.98, 0.22 + gearSpan * 0.66 + (t.boosting ? 0.14 : 0));

  // Left: Analog Speedometer (0..140 km/h).
  drawDial(ctx, 108, 104, 88, speedFrac, 140, 7, 0.84, "SPEED", `${String(kmh).padStart(3, "0")} KM/H`, "#4de8d2");

  // Right: Analog Tachometer (0..8 x1000 RPM).
  drawDial(ctx, W - 108, 104, 88, rpm, 8, 8, 0.78, "RPM x1000", t.boosting ? "BOOST" : `${(rpm * 8).toFixed(1)}K`, "#f4b94a");

  // Center digital driver telemetry column.
  const cx = W * 0.5;
  ctx.fillStyle = "#0a151c";
  ctx.fillRect(cx - 56, 16, 112, 168);
  ctx.strokeStyle = "rgba(86, 224, 206, 0.42)";
  ctx.lineWidth = 1.8;
  ctx.strokeRect(cx - 56, 16, 112, 168);

  // Heading compass strip.
  const deg = Math.round(headingDeg(t.yaw));
  ctx.font = "700 13px monospace";
  ctx.textAlign = "center";
  ctx.fillStyle = "#79eede";
  ctx.fillText(`${cardinal(deg)}  ${String(deg).padStart(3, "0")}°`, cx, 33);

  // Active gear badge.
  ctx.textBaseline = "middle";
  ctx.fillStyle = t.boosting ? "#ff7a33" : "#4de8d2";
  ctx.font = "700 34px monospace";
  ctx.fillText(gear, cx, 72);
  ctx.font = "600 10px monospace";
  ctx.fillStyle = "rgba(180, 220, 228, 0.72)";
  ctx.fillText("GEAR / AWD", cx, 102);

  // Boost capacitor bar.
  ctx.textAlign = "left";
  ctx.fillStyle = "#8fd4de";
  ctx.fillText("BST", cx - 48, 126);
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  ctx.fillRect(cx - 22, 119, 68, 10);
  ctx.fillStyle = t.boosting ? "#7df7ff" : "#44d9c8";
  ctx.fillRect(cx - 22, 119, 68 * Math.max(0, Math.min(1, t.boost)), 10);

  // Hull armor bar.
  ctx.fillStyle = "#8fd4de";
  ctx.fillText("HUL", cx - 48, 146);
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  ctx.fillRect(cx - 22, 139, 68, 10);
  ctx.fillStyle = t.hp < 0.35 ? "#ff4e33" : t.hp < 0.65 ? "#f0ba48" : "#67e892";
  ctx.fillRect(cx - 22, 139, 68 * Math.max(0, Math.min(1, t.hp)), 10);

  // Bottom status annunciator lamps.
  const flags: [string, boolean, string][] = [
    ["LGT", t.lights, "#ffe08a"],
    ["BRK", t.braking, "#ff4b36"],
    ["4WD", true, "#57e8d4"],
  ];
  ctx.textAlign = "center";
  ctx.font = "700 10px monospace";
  flags.forEach(([txt, on, col], i) => {
    const bx = cx - 34 + i * 34;
    ctx.fillStyle = on ? col : "rgba(130, 165, 175, 0.22)";
    ctx.fillRect(bx - 14, 159, 28, 16);
    ctx.fillStyle = on ? "#081216" : "rgba(180, 210, 220, 0.45)";
    ctx.fillText(txt, bx, 168);
  });
}

function drawRoverMfd(ctx: CanvasRenderingContext2D, t: DashTelemetry, pulse: number): void {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  ctx.fillStyle = "#060e12";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "rgba(77, 232, 210, 0.45)";
  ctx.lineWidth = 2;
  ctx.strokeRect(4, 4, W - 8, H - 8);

  // Header bar.
  ctx.fillStyle = "rgba(77, 232, 210, 0.14)";
  ctx.fillRect(6, 6, W - 12, 24);
  ctx.font = "700 13px monospace";
  ctx.fillStyle = "#7cf2e2";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("AEGIS TAC-NAV // MULE", 14, 18);
  ctx.textAlign = "right";
  ctx.fillStyle = "#f2c15a";
  ctx.fillText(`HULL ${Math.round(t.hp * 100)}%`, W - 14, 18);

  // Left: live rotating tactical radar rose.
  const rx = 96;
  const ry = 122;
  const rr = 72;
  ctx.strokeStyle = "rgba(78, 220, 200, 0.34)";
  ctx.lineWidth = 1.4;
  for (const k of [0.35, 0.68, 1]) {
    ctx.beginPath();
    ctx.arc(rx, ry, rr * k, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(rx - rr, ry);
  ctx.lineTo(rx + rr, ry);
  ctx.moveTo(rx, ry - rr);
  ctx.lineTo(rx, ry + rr);
  ctx.stroke();

  // Radar sweep wedge.
  const sweep = (pulse * 1.6) % (Math.PI * 2);
  ctx.beginPath();
  ctx.moveTo(rx, ry);
  ctx.arc(rx, ry, rr, sweep - 0.55, sweep);
  ctx.closePath();
  ctx.fillStyle = "rgba(77, 232, 210, 0.22)";
  ctx.fill();

  // Heading triangle + terrain/contact blips rotated by vehicle yaw.
  ctx.fillStyle = "#ffe58a";
  ctx.beginPath();
  ctx.moveTo(rx, ry - 8);
  ctx.lineTo(rx - 5, ry + 6);
  ctx.lineTo(rx + 5, ry + 6);
  ctx.closePath();
  ctx.fill();
  for (const [ang, dist, col] of [
    [0.7, 0.54, "#5df2e0"],
    [2.3, 0.72, "#f0ba48"],
    [4.4, 0.48, "#5df2e0"],
  ] as const) {
    const a = ang + t.yaw;
    ctx.beginPath();
    ctx.arc(rx + Math.cos(a) * rr * dist, ry + Math.sin(a) * rr * dist, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
  }

  // Right: chassis suspension & thermal diagnostics.
  const dx = 186;
  ctx.fillStyle = "#0b1820";
  ctx.fillRect(dx, 42, 114, 152);
  ctx.strokeStyle = "rgba(110, 190, 200, 0.3)";
  ctx.strokeRect(dx, 42, 114, 152);

  // Stylized rover wireframe & 4 wheels.
  const vx = dx + 57;
  const vy = 104;
  ctx.strokeStyle = t.hp < 0.35 ? "#ff5238" : "#5df2e0";
  ctx.lineWidth = 2;
  ctx.strokeRect(vx - 18, vy - 32, 36, 64);
  for (const [wx, wy] of [[-24, -22], [18, -22], [-24, 10], [18, 10]] as const) {
    ctx.fillStyle = t.braking ? "#ff5d3d" : "#67e892";
    ctx.fillRect(vx + wx, vy + wy, 6, 14);
  }
  ctx.font = "700 11px monospace";
  ctx.textAlign = "center";
  ctx.fillStyle = "#a5dde4";
  ctx.fillText(`PITCH ${(t.pitch * 57.3).toFixed(0)}°`, vx, 160);
  ctx.fillText(`ROLL ${(t.roll * 57.3).toFixed(0)}°`, vx, 178);
}

function drawSkiffMfd(ctx: CanvasRenderingContext2D, t: DashTelemetry, pulse: number): void {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  ctx.fillStyle = "#050b10";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "rgba(86, 232, 224, 0.5)";
  ctx.lineWidth = 2.5;
  ctx.strokeRect(4, 4, W - 8, H - 8);

  // Top compass heading tape across full avionics width.
  ctx.fillStyle = "#09161f";
  ctx.fillRect(8, 8, W - 16, 30);
  const deg = headingDeg(t.yaw);
  ctx.font = "700 14px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let off = -45; off <= 45; off += 15) {
    const d = (Math.round(deg / 15) * 15 + off + 360) % 360;
    const x = W * 0.5 + (off - ((deg % 15) - (deg % 15 > 7.5 ? 15 : 0))) * 4.4;
    if (x > 36 && x < W - 36) {
      ctx.fillStyle = "rgba(140, 220, 232, 0.65)";
      ctx.fillText(d % 90 === 0 ? cardinal(d) : String(d).padStart(3, "0"), x, 23);
    }
  }
  ctx.fillStyle = "#0d2633";
  ctx.fillRect(W * 0.5 - 32, 9, 64, 28);
  ctx.strokeStyle = "#62f4e8";
  ctx.strokeRect(W * 0.5 - 32, 9, 64, 28);
  ctx.fillStyle = "#e8ffff";
  ctx.fillText(`${String(Math.round(deg)).padStart(3, "0")}°`, W * 0.5, 23);

  // Center Primary Flight Display: Artificial Horizon (live pitch & roll!).
  const hx = W * 0.5;
  const hy = 142;
  const hw = 236;
  const hh = 176;
  ctx.save();
  ctx.beginPath();
  ctx.rect(hx - hw * 0.5, hy - hh * 0.5, hw, hh);
  ctx.clip();

  ctx.translate(hx, hy);
  ctx.rotate(-t.roll * 1.4);
  const py = t.pitch * 190;
  // Sky half & terrain/sea half.
  const skyGrad = ctx.createLinearGradient(0, -160 + py, 0, py);
  skyGrad.addColorStop(0, "#0b3d5c");
  skyGrad.addColorStop(1, "#1e7a9c");
  ctx.fillStyle = skyGrad;
  ctx.fillRect(-200, -200 + py, 400, 200);

  const gndGrad = ctx.createLinearGradient(0, py, 0, 160 + py);
  gndGrad.addColorStop(0, t.overWater ? "#0d5266" : "#5e3d24");
  gndGrad.addColorStop(1, t.overWater ? "#06232e" : "#26180d");
  ctx.fillStyle = gndGrad;
  ctx.fillRect(-200, py, 400, 200);

  // Horizon line & pitch ladder bars.
  ctx.strokeStyle = "#d8ffff";
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-140, py);
  ctx.lineTo(140, py);
  ctx.stroke();

  ctx.lineWidth = 1.6;
  ctx.strokeStyle = "rgba(218, 250, 255, 0.72)";
  for (const step of [-20, -10, 10, 20]) {
    const sy = py - step * 3.1;
    const w = Math.abs(step) === 10 ? 34 : 52;
    ctx.beginPath();
    ctx.moveTo(-w, sy);
    ctx.lineTo(-10, sy);
    ctx.moveTo(10, sy);
    ctx.lineTo(w, sy);
    ctx.stroke();
  }
  ctx.restore();

  // Fixed aircraft wings reticle & PFD frame.
  ctx.strokeStyle = "#ffbf48";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(hx - 44, hy);
  ctx.lineTo(hx - 14, hy);
  ctx.lineTo(hx - 14, hy + 8);
  ctx.moveTo(hx + 44, hy);
  ctx.lineTo(hx + 14, hy);
  ctx.lineTo(hx + 14, hy + 8);
  ctx.stroke();
  ctx.fillStyle = "#ffbf48";
  ctx.fillRect(hx - 3, hy - 3, 6, 6);
  ctx.strokeStyle = "rgba(104, 232, 224, 0.6)";
  ctx.lineWidth = 2;
  ctx.strokeRect(hx - hw * 0.5, hy - hh * 0.5, hw, hh);

  // Left bay: Airspeed / Knots readout + Twin Plasma Thruster output bars.
  const lx = 16;
  const kts = Math.round(Math.abs(t.speed) * 1.9438);
  const kmh = Math.round(Math.abs(t.speed) * 3.6);
  ctx.fillStyle = "#08141c";
  ctx.fillRect(lx, 54, 174, 176);
  ctx.strokeStyle = "rgba(86, 224, 214, 0.36)";
  ctx.strokeRect(lx, 54, 174, 176);

  ctx.textAlign = "left";
  ctx.font = "600 11px monospace";
  ctx.fillStyle = "#7ed8e0";
  ctx.fillText("AIRSPEED // KTS", lx + 12, 70);
  ctx.font = "700 42px monospace";
  ctx.fillStyle = "#e8ffff";
  ctx.fillText(String(kts).padStart(3, "0"), lx + 12, 108);
  ctx.font = "600 13px monospace";
  ctx.fillStyle = "#62f4e8";
  ctx.fillText(`${kmh} KM/H`, lx + 98, 114);

  const thr = Math.min(1, 0.25 + Math.abs(t.throttle) * 0.55 + (t.boosting ? 0.22 : 0) + Math.sin(pulse * 5) * 0.02);
  ctx.font = "600 11px monospace";
  ctx.fillStyle = "#88cfd8";
  ctx.fillText("THRUSTER L/R", lx + 12, 148);
  for (let i = 0; i < 2; i++) {
    const by = 164 + i * 24;
    ctx.fillStyle = "rgba(255,255,255,0.1)";
    ctx.fillRect(lx + 12, by, 148, 14);
    ctx.fillStyle = t.boosting ? "#82f8ff" : "#44dfc8";
    ctx.fillRect(lx + 12, by, 148 * thr, 14);
  }

  // Right bay: Hover Altitude, Boost Capacitor, Hull & Surface Mode.
  const rx = W - 190;
  ctx.fillStyle = "#08141c";
  ctx.fillRect(rx, 54, 174, 176);
  ctx.strokeStyle = "rgba(86, 224, 214, 0.36)";
  ctx.strokeRect(rx, 54, 174, 176);

  ctx.textAlign = "left";
  ctx.font = "600 11px monospace";
  ctx.fillStyle = "#7ed8e0";
  ctx.fillText("REPULSOR ALT", rx + 12, 70);
  ctx.font = "700 32px monospace";
  ctx.fillStyle = "#e8ffff";
  ctx.fillText(`${t.alt.toFixed(1)}m`, rx + 12, 102);
  ctx.font = "700 12px monospace";
  ctx.fillStyle = t.overWater ? "#5df2ff" : "#f2c15a";
  ctx.fillText(t.overWater ? "SURFACE: SEA" : "SURFACE: LAND", rx + 12, 128);

  // Boost & Hull bars.
  ctx.font = "600 11px monospace";
  ctx.fillStyle = "#88cfd8";
  ctx.fillText(`BOOST ${Math.round(t.boost * 100)}%`, rx + 12, 152);
  ctx.fillStyle = "rgba(255,255,255,0.1)";
  ctx.fillRect(rx + 12, 161, 148, 12);
  ctx.fillStyle = t.boosting ? "#8df8ff" : "#4de8d2";
  ctx.fillRect(rx + 12, 161, 148 * Math.max(0, Math.min(1, t.boost)), 12);

  ctx.fillStyle = "#88cfd8";
  ctx.fillText(`HULL ${Math.round(t.hp * 100)}%`, rx + 12, 188);
  ctx.fillStyle = "rgba(255,255,255,0.1)";
  ctx.fillRect(rx + 12, 197, 148, 12);
  ctx.fillStyle = t.hp < 0.35 ? "#ff4e33" : "#67e892";
  ctx.fillRect(rx + 12, 197, 148 * Math.max(0, Math.min(1, t.hp)), 12);
}

/**
 * Mounts a live CanvasTexture cockpit instrument panel + recessed reflective cover glass (`w.gaugeGlass`).
 * Shares one GPU texture per dashboard kind across all vehicles in the Workshop so memory stays bounded.
 */
export function attachDashboardPanel(
  w: Workshop,
  parent: THREE.Object3D,
  kind: "rover-cluster" | "rover-mfd" | "skiff-mfd",
  pos: Vec3,
  rot: Vec3,
  width: number,
  height: number,
): THREE.Group {
  const unit =
    kind === "rover-cluster"
      ? makeDashUnit(w, kind, 512, 208, width, height, drawRoverCluster)
      : kind === "rover-mfd"
        ? makeDashUnit(w, kind, 320, 208, width, height, drawRoverMfd)
        : makeDashUnit(w, kind, 640, 244, width, height, drawSkiffMfd);

  const g = new THREE.Group();
  g.position.set(...pos);
  g.rotation.set(...rot);

  const screen = new THREE.Mesh(unit.screenGeo, unit.mat);
  g.add(screen);

  // Subtle domed cover glass mounted 5..14 mm in front so sky & sun reflect across the dial glass.
  const glass = new THREE.Mesh(unit.glassGeo, w.gaugeGlass);
  g.add(glass);

  g.userData.update = unit.update;
  parent.add(g);
  return g;
}
