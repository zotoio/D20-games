import { type AudioEnergyBands, type BlendedAtmosphere, CHAPTER_VISUALS, type MechanicId } from "../content/index.ts";
import type { DrawPrimitive, GraphicsQuality, SceneSnapshot } from "../world/index.ts";
import {
  type MaraMood,
  drawBrassKey,
  drawCoastalHouse,
  drawDiegeticGoalPips,
  drawDottedPath,
  drawHarbourCat,
  drawKettle,
  drawLantern,
  drawMara,
  drawPaperMoth,
  drawPocketWatch,
  drawTeaCup,
  drawThymeSprig,
  drawTownsfolk,
  drawWashingLine,
  drawWetDog,
  drawWoodenBoat,
} from "./sprites.ts";

export interface StageBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface ScenePaintEnv {
  readonly ctx: CanvasRenderingContext2D;
  readonly box: StageBox;
  readonly snap: SceneSnapshot;
  readonly atm: BlendedAtmosphere;
  readonly time: number;
  readonly audio: AudioEnergyBands;
  readonly reducedMotion: boolean;
  readonly highContrast: boolean;
  readonly quality: GraphicsQuality;
  readonly fontFamily: string;
  readonly maraPos: readonly [number, number]; // normalized [0..1]
  readonly maraMood: MaraMood;
  readonly maraFacing: 1 | -1;
  readonly celebration: number; // 0..1 burst on completion
  readonly scale: number;
}

type ScenePainter = (env: ScenePaintEnv) => void;

const sx = (e: ScenePaintEnv, nx: number) => e.box.x + nx * e.box.w;
const sy = (e: ScenePaintEnv, ny: number) => e.box.y + ny * e.box.h;
const smin = (e: ScenePaintEnv) => Math.min(e.box.w, e.box.h);

function findRects(p: readonly DrawPrimitive[]) {
  return p.filter((x): x is Extract<DrawPrimitive, { kind: "rect" }> => x.kind === "rect");
}
function findCircles(p: readonly DrawPrimitive[]) {
  return p.filter((x): x is Extract<DrawPrimitive, { kind: "circle" }> => x.kind === "circle");
}
function findLines(p: readonly DrawPrimitive[]) {
  return p.filter((x): x is Extract<DrawPrimitive, { kind: "line" }> => x.kind === "line");
}
function findRipples(p: readonly DrawPrimitive[]) {
  return p.filter((x): x is Extract<DrawPrimitive, { kind: "ripple" }> => x.kind === "ripple");
}
function findBeams(p: readonly DrawPrimitive[]) {
  return p.filter((x): x is Extract<DrawPrimitive, { kind: "beam" }> => x.kind === "beam");
}

function drawGroundWash(e: ScenePaintEnv, groundYNorm: number, tone: "warm" | "cool" | "water" | "stone" = "stone"): void {
  const { ctx, atm } = e;
  const fullW = ctx.canvas.clientWidth || e.box.x * 2 + e.box.w;
  const fullH = ctx.canvas.clientHeight || e.box.y * 2 + e.box.h;
  const gy = sy(e, groundYNorm);
  const grad = ctx.createLinearGradient(0, gy, 0, fullH);
  if (tone === "warm") {
    grad.addColorStop(0, "rgba(196, 160, 114, 0.26)");
    grad.addColorStop(0.72, "rgba(130, 96, 68, 0.14)");
    grad.addColorStop(1, "rgba(130, 96, 68, 0.04)");
  } else if (tone === "water") {
    grad.addColorStop(0, atm.washPrimaryRgba(0.36));
    grad.addColorStop(0.75, atm.washPrimaryRgba(0.18));
    grad.addColorStop(1, atm.washPrimaryRgba(0.05));
  } else if (tone === "cool") {
    grad.addColorStop(0, atm.washSecondaryRgba(0.24));
    grad.addColorStop(0.75, atm.inkRgba(0.09));
    grad.addColorStop(1, atm.inkRgba(0.02));
  } else {
    grad.addColorStop(0, atm.inkRgba(0.11));
    grad.addColorStop(0.75, atm.inkRgba(0.04));
    grad.addColorStop(1, atm.inkRgba(0.01));
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, gy, fullW, Math.max(0, fullH - gy));

  ctx.strokeStyle = atm.inkRgba(e.highContrast ? 0.65 : 0.26);
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, gy);
  ctx.lineTo(fullW, gy);
  ctx.stroke();
}

function drawPendantLamp(ctx: CanvasRenderingContext2D, x: number, topY: number, drop: number, t: number, atm: BlendedAtmosphere, lit: boolean, reduced: boolean): void {
  const sway = reduced ? 0 : Math.sin(t * 1.4 + x * 0.015) * 0.04;
  ctx.save();
  ctx.translate(x, topY);
  ctx.rotate(sway);
  ctx.strokeStyle = atm.inkRgba(0.5);
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, drop);
  ctx.stroke();

  if (lit) {
    const g = ctx.createRadialGradient(0, drop + 12, 2, 0, drop + 28, 54);
    g.addColorStop(0, "rgba(255, 240, 198, 0.52)");
    g.addColorStop(0.5, "rgba(232, 184, 102, 0.18)");
    g.addColorStop(1, "rgba(232, 184, 102, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, drop + 28, 54, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = atm.inkHex;
  ctx.beginPath();
  ctx.moveTo(-11, drop + 7);
  ctx.quadraticCurveTo(0, drop - 4, 11, drop + 7);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = lit ? "rgba(255, 232, 168, 0.96)" : atm.paperHex;
  ctx.beginPath();
  ctx.arc(0, drop + 8, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawBadgeText(
  e: ScenePaintEnv,
  nx: number,
  ny: number,
  text: string,
  opts: { size?: number; color?: string; bg?: boolean } = {},
): void {
  const { ctx, atm, fontFamily } = e;
  const x = sx(e, nx);
  const y = sy(e, ny);
  const px = opts.size ?? 12;
  ctx.save();
  ctx.font = `700 ${px}px ${fontFamily}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (opts.bg) {
    const w = ctx.measureText(text).width + 16;
    ctx.fillStyle = "rgba(250, 245, 236, 0.88)";
    ctx.beginPath();
    ctx.roundRect(x - w * 0.5, y - px * 0.85, w, px * 1.7, px * 0.85);
    ctx.fill();
    ctx.strokeStyle = atm.inkRgba(0.32);
    ctx.lineWidth = 1.1;
    ctx.stroke();
  }
  ctx.fillStyle = opts.color ?? atm.inkHex;
  ctx.fillText(text, x, y + 0.5);
  ctx.restore();
}

function drawWaves(e: ScenePaintEnv, waterYNorm: number, ampPx: number, color: string, layers = 3): void {
  const { ctx, box, time, reducedMotion } = e;
  const base = sy(e, waterYNorm);
  ctx.save();
  for (let l = 0; l < layers; l++) {
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.25 + l * 0.14;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    const y0 = base + l * 16;
    for (let x = box.x - 20; x <= box.x + box.w + 20; x += 22) {
      const wave = Math.sin(x * 0.024 + (reducedMotion ? 0 : time * (1.2 + l * 0.35)) + l * 1.7) * (ampPx * (1 - l * 0.18));
      if (x === box.x - 20) ctx.moveTo(x, y0 + wave);
      else ctx.lineTo(x, y0 + wave);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawStageGoalAndCharacter(env: ScenePaintEnv, extraNpc?: { nx: number; ny: number; facing?: 1 | -1; react?: "idle" | "wave" | "notice" | "holdMug" }, showMara = true, skipPath = false): void {
  const { ctx, snap, atm, time, reducedMotion, maraPos, maraMood, maraFacing, scale } = env;
  const meta = CHAPTER_VISUALS[snap.id];

  // Subtle dotted guiding path from Mara to active target when not yet complete
  const target = snap.targetHint;
  if (showMara && target && !snap.chapterComplete && !skipPath) {
    drawDottedPath(
      ctx,
      sx(env, maraPos[0]),
      sy(env, maraPos[1]) - 20 * scale,
      sx(env, target[0]),
      sy(env, target[1]),
      time,
      atm,
      0.52,
      reducedMotion,
    );
  }

  if (extraNpc) {
    drawTownsfolk(
      ctx,
      sx(env, extraNpc.nx),
      sy(env, extraNpc.ny),
      scale * 0.92,
      meta.npcKind,
      time,
      atm,
      {
        facing: extraNpc.facing ?? -1,
        react: snap.chapterComplete ? "wave" : (extraNpc.react ?? "idle"),
        reducedMotion,
      },
    );
  }

  if (showMara) {
    drawMara(ctx, sx(env, maraPos[0]), sy(env, maraPos[1]), scale, time, atm, {
      facing: maraFacing,
      mood: snap.chapterComplete ? "celebrate" : maraMood,
      lanternGlow: snap.chapterComplete ? 1.45 : 0.95 + snap.progress * 0.35,
      reducedMotion,
      highContrast: env.highContrast,
    });
  }

  // Tiny floating mini-lantern pips inside top-center of stage when chapter has a countable goal
  if (snap.goalTarget && snap.goalTarget >= 2) {
    drawDiegeticGoalPips(
      ctx,
      env.box.x + env.box.w * 0.5,
      env.box.y + Math.max(22, env.box.h * 0.055),
      snap.goalCurrent ?? 0,
      snap.goalTarget,
      time,
      atm,
      Boolean(snap.chapterComplete),
    );
  }
}

/** 1. Booked Floor — Cozy Harbour Diner tables with steaming tea cups, pendant lamps & diner cat. */
const paintBookedFloor: ScenePainter = (e) => {
  const { ctx, atm, time, reducedMotion, snap, scale } = e;
  drawGroundWash(e, 0.84, "warm");

  // Hanging warm diner pendant lamps
  for (let i = 0; i < 4; i++) {
    drawPendantLamp(ctx, sx(e, 0.22 + i * 0.18), e.box.y - 10, 44, time, atm, true, reducedMotion);
  }

  const rects = findRects(snap.primitives);
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i]!;
    const cx = sx(e, r.x + r.w * 0.5);
    const cy = sy(e, r.y + r.h * 0.5);
    const rw = r.w * e.box.w;
    const rh = r.h * e.box.h;
    const isOpen = r.fill === "void";
    const fall = (r.fallen ?? 0) * 14;

    ctx.save();
    ctx.translate(cx, cy + fall);

    if (isOpen) {
      // Airy open space — warm sunlight shaft & tiny floating breeze leaf
      ctx.strokeStyle = atm.accentRgba(0.65);
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.roundRect(-rw * 0.42, -rh * 0.36, rw * 0.84, rh * 0.72, 12);
      ctx.stroke();
      ctx.setLineDash([]);
      const leafX = Math.sin(time * 2 + i) * 6;
      const leafY = Math.cos(time * 1.6 + i) * 4;
      ctx.fillStyle = "rgba(130, 168, 120, 0.78)";
      ctx.beginPath();
      ctx.ellipse(leafX, leafY, 7, 3.8, 0.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Cozy wooden diner booth table
      if (r.active) {
        const g = ctx.createRadialGradient(0, 0, 8, 0, 0, Math.max(rw, rh) * 0.72);
        g.addColorStop(0, "rgba(232, 184, 102, 0.35)");
        g.addColorStop(1, "rgba(232, 184, 102, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(rw, rh) * 0.72, 0, Math.PI * 2);
        ctx.fill();
      }
      // Shadow
      ctx.fillStyle = atm.inkRgba(0.11);
      ctx.beginPath();
      ctx.roundRect(-rw * 0.42 + 3, -rh * 0.34 + 6, rw * 0.84, rh * 0.68, 10);
      ctx.fill();
      // Linen tabletop
      ctx.fillStyle = "rgba(248, 242, 230, 0.94)";
      ctx.beginPath();
      ctx.roundRect(-rw * 0.42, -rh * 0.34, rw * 0.84, rh * 0.68, 10);
      ctx.fill();
      ctx.strokeStyle = r.active ? "#c8903c" : atm.inkRgba(0.58);
      ctx.lineWidth = r.active ? 2.4 : 1.4;
      ctx.stroke();

      // Responsive teacup + time tag so narrow mobile cards never clip text
      const narrowCard = rw < 94;
      if (narrowCard) {
        drawTeaCup(ctx, 0, -rh * 0.1, Math.min(0.68, scale * 0.64), time + i, atm, true, reducedMotion);
        if (r.label) {
          ctx.fillStyle = atm.inkHex;
          ctx.font = `700 ${Math.max(9.5, Math.min(11.5, rw * 0.17))}px ${e.fontFamily}`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(r.label, 0, rh * 0.1);
        }
        ctx.fillStyle = "#b46c4f";
        ctx.beginPath();
        ctx.roundRect(-rw * 0.18, rh * 0.21, rw * 0.36, 5, 2);
        ctx.fill();
      } else {
        drawTeaCup(ctx, -rw * 0.2, 4, Math.min(0.82, scale * 0.76), time + i, atm, true, reducedMotion);
        if (r.label) {
          ctx.fillStyle = atm.inkHex;
          ctx.font = `700 ${Math.max(10, Math.min(13, rw * 0.12))}px ${e.fontFamily}`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(r.label, rw * 0.14, -4);
        }
        // Tiny pinned ticket corner (looks like a reservation card to pull!)
        ctx.fillStyle = "#b46c4f";
        ctx.beginPath();
        ctx.roundRect(rw * 0.02, 8, rw * 0.26, 7, 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // Sleepy diner cat on the far right counter
  drawHarbourCat(ctx, sx(e, 0.91), sy(e, 0.84), scale * 0.88, time, atm, reducedMotion);
  drawStageGoalAndCharacter(e, { nx: 0.89, ny: 0.83, facing: -1 });
};

/** 2. Split Shift — Desk & Kettle on left, Boiler & Brass Valve on right, washing-line seam between. */
const paintSplitShift: ScenePainter = (e) => {
  const { ctx, atm, time, reducedMotion, snap, scale } = e;
  const circles = findCircles(snap.primitives);
  const voiceC = circles.find((c) => c.label === "VOICE" || c.label === "MARA");
  const handsC = circles.find((c) => c.label === "HANDS");
  const reunited = !handsC;
  const voiceDone = circles[0]?.fill === "accent";
  const handsDone = circles[1]?.fill === "accent";

  drawGroundWash(e, 0.82, "warm");

  // Two cozy room washes (warm front desk / cool boiler stone)
  const roomW = e.box.w * 0.39;
  const roomH = e.box.h * 0.62;
  ctx.save();
  ctx.fillStyle = "rgba(248, 240, 224, 0.56)";
  ctx.beginPath();
  ctx.roundRect(sx(e, 0.08), sy(e, 0.2), roomW, roomH, 18);
  ctx.fill();
  ctx.fillStyle = atm.washPrimaryRgba(0.24);
  ctx.beginPath();
  ctx.roundRect(sx(e, 0.54), sy(e, 0.2), roomW, roomH, 18);
  ctx.fill();
  ctx.restore();

  // Center dotted seam or warm lantern arch when reunited
  ctx.save();
  if (reunited) {
    drawLantern(ctx, sx(e, 0.5), sy(e, 0.24), scale * 1.15, time, atm, true, "#e8b866", reducedMotion);
  } else {
    ctx.strokeStyle = atm.dangerRgba(0.65);
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.moveTo(sx(e, 0.5), sy(e, 0.16));
    ctx.lineTo(sx(e, 0.5), sy(e, 0.82));
    ctx.stroke();
    ctx.setLineDash([]);
    drawLantern(ctx, sx(e, 0.5), sy(e, 0.49), scale * 0.82, time, atm, true, "#d99d56", reducedMotion);
  }
  ctx.restore();

  // Left task: steaming desk kettle & tea cup
  drawKettle(ctx, sx(e, 0.26), sy(e, 0.35), scale * 1.05, time, atm, !voiceDone, reducedMotion);
  drawBadgeText(e, 0.26, 0.44, voiceDone ? "✓" : "DESK", { size: 11, bg: true, color: voiceDone ? "#4f7252" : atm.inkHex });

  // Right task: brass boiler valve wheel
  const vx = sx(e, 0.74);
  const vy = sy(e, 0.34);
  ctx.save();
  ctx.translate(vx, vy);
  ctx.rotate(handsDone ? 0.8 : Math.sin(time * 2.2) * 0.08);
  ctx.strokeStyle = handsDone ? "#58805a" : "#b85c48";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, 22 * scale, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * 22 * scale, Math.sin(a) * 22 * scale);
    ctx.stroke();
  }
  ctx.restore();
  drawBadgeText(e, 0.74, 0.44, handsDone ? "✓" : "VALVE", { size: 11, bg: true, color: handsDone ? "#4f7252" : "#9c4836" });

  // Draw Mara (single reunited OR Voice + Hands halves)
  if (voiceC) {
    drawMara(ctx, sx(e, voiceC.x), sy(e, voiceC.y + 0.08), scale * 0.96, time, atm, {
      facing: 1,
      mood: reunited ? "celebrate" : voiceC.active ? "reach" : "idle",
      lanternGlow: reunited ? 1.5 : 0.9,
      splitBadge: reunited ? "none" : "voice",
      reducedMotion,
    });
  }
  if (handsC) {
    drawMara(ctx, sx(e, handsC.x), sy(e, handsC.y + 0.08), scale * 0.96, time + 0.7, atm, {
      facing: -1,
      mood: handsC.active ? "reach" : "idle",
      lanternGlow: 0.9,
      splitBadge: "hands",
      reducedMotion,
    });
  }

  if (snap.goalTarget) {
    drawDiegeticGoalPips(ctx, sx(e, 0.5), sy(e, 0.08), snap.goalCurrent ?? 0, snap.goalTarget, time, atm, Boolean(snap.chapterComplete));
  }
};

/** 3. The Drifting Stop — Harbour Road bus shelter sliding back onto the kerb beside Mrs. Hale's hydrangeas. */
const paintDriftingStop: ScenePainter = (e) => {
  const { ctx, atm, time, reducedMotion, snap, scale } = e;
  const rects = findRects(snap.primitives);
  const stopRect = rects.find((r) => r.label === "STOP 7");
  const stopX = stopRect ? stopRect.x + stopRect.w * 0.5 : 0.6;
  const boardTime = stopRect?.sublabel ?? "21:40";
  const honest = boardTime === "22:10" || Boolean(snap.chapterComplete);

  // Swaying washing line overhead across the terrace
  drawWashingLine(ctx, sx(e, 0.06), sy(e, 0.2), sx(e, 0.94), sy(e, 0.16), time, atm, 6, reducedMotion);

  drawGroundWash(e, 0.68, "stone");

  // Kerb anchor sign on left
  ctx.save();
  ctx.strokeStyle = atm.accentHex;
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.roundRect(sx(e, 0.21), sy(e, 0.42), e.box.w * 0.16, e.box.h * 0.26, 10);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
  drawBadgeText(e, 0.29, 0.74, "22:10", { size: 11, bg: true, color: honest ? "#4f7252" : atm.inkHex });

  // Mrs. Hale's blooming hydrangea bush on right
  const bushX = sx(e, 0.8);
  const bushY = sy(e, 0.64);
  for (const [ox, oy, r, col] of [
    [-26, -12, 22, "#6c8b70"],
    [0, -24, 26, "#5e7d64"],
    [28, -10, 22, "#6f8d72"],
    [-12, -26, 13, "#8fa4c4"],
    [16, -24, 14, "#a8b4d0"],
    [-22, -10, 10, "#9cb0ce"],
  ] as const) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(bushX + ox * scale, bushY + oy * scale, r * scale, 0, Math.PI * 2);
    ctx.fill();
  }

  // Animated iron & glass bus stop shelter
  const shX = sx(e, stopX);
  const shY = sy(e, 0.68);
  const shW = 108 * scale;
  const shH = 92 * scale;
  ctx.save();
  ctx.translate(shX, shY);
  // Shelter glass panel
  ctx.fillStyle = honest ? "rgba(218, 232, 220, 0.68)" : "rgba(232, 210, 198, 0.62)";
  ctx.fillRect(-shW * 0.44, -shH * 0.82, shW * 0.88, shH * 0.82);
  ctx.strokeStyle = atm.inkHex;
  ctx.lineWidth = 2.2;
  ctx.strokeRect(-shW * 0.44, -shH * 0.82, shW * 0.88, shH * 0.82);
  // Curved iron roof
  ctx.fillStyle = honest ? "#4f6d5c" : "#7c5348";
  ctx.beginPath();
  ctx.roundRect(-shW * 0.54, -shH * 0.94, shW * 1.08, shH * 0.16, 8);
  ctx.fill();
  // Wooden bench
  ctx.fillStyle = "#8a684a";
  ctx.fillRect(-shW * 0.34, -shH * 0.28, shW * 0.68, 8 * scale);
  // Pole & round bus sign
  ctx.strokeStyle = atm.inkHex;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(shW * 0.54, 0);
  ctx.lineTo(shW * 0.54, -shH * 1.08);
  ctx.stroke();
  ctx.fillStyle = honest ? "#65896b" : "#b85c48";
  ctx.beginPath();
  ctx.arc(shW * 0.54, -shH * 1.12, 13 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#faf5ea";
  ctx.font = `700 ${Math.round(11 * scale)}px ${e.fontFamily}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("7", shW * 0.54, -shH * 1.11);
  ctx.restore();

  // Prominent glowing timetable clock dial in upper sky
  drawPocketWatch(ctx, sx(e, 0.5), sy(e, 0.23), 34 * scale, honest ? -0.9 : -2.1, time, atm, honest ? 0 : 1, 0);
  drawBadgeText(e, 0.5, 0.35, boardTime, { size: 14, bg: true, color: honest ? "#4f7252" : "#9c4836" });

  drawHarbourCat(ctx, sx(e, 0.16), sy(e, 0.68), scale * 0.85, time, atm, reducedMotion);
  drawStageGoalAndCharacter(e, { nx: 0.88, ny: 0.68, facing: -1 });
};

/** 4. Choir of Machines — Night Printworks rollers with falling ink notes & blooming brass choir horns. */
const paintChoirOfMachines: ScenePainter = (e) => {
  const { ctx, atm, time, reducedMotion, snap, scale } = e;
  drawGroundWash(e, 0.8, "cool");
  const lanes = 4;
  const barY = sy(e, 0.72);

  // Brass hit bar across all 4 presses
  ctx.strokeStyle = "#c89646";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(sx(e, 0.14), barY);
  ctx.lineTo(sx(e, 0.86), barY);
  ctx.stroke();

  const rects = findRects(snap.primitives);
  for (let i = 0; i < lanes; i++) {
    const cx = sx(e, 0.215 + i * 0.18);
    const active = rects[i]?.fill === "accent";
    const pressBounce = active && !reducedMotion ? 8 : Math.sin(time * 2 + i * 1.2) * 2;

    // Guide ribbon
    ctx.strokeStyle = atm.inkRgba(active ? 0.55 : 0.18);
    ctx.lineWidth = active ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(cx, sy(e, 0.18));
    ctx.lineTo(cx, barY + 24);
    ctx.stroke();

    // Vintage press wheel at bottom
    ctx.fillStyle = active ? "#d49c48" : atm.inkRgba(0.75);
    ctx.beginPath();
    ctx.arc(cx, barY + 28 + pressBounce * 0.3, 18 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = atm.paperHex;
    ctx.beginPath();
    ctx.arc(cx, barY + 28 + pressBounce * 0.3, 7 * scale, 0, Math.PI * 2);
    ctx.fill();
  }

  // Falling rhythmic ink notes
  for (const c of findCircles(snap.primitives)) {
    const nx = sx(e, c.x);
    const ny = sy(e, c.y);
    ctx.fillStyle = atm.inkHex;
    ctx.beginPath();
    ctx.ellipse(nx, ny, 13 * scale, 9 * scale, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = atm.inkHex;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(nx + 10 * scale, ny);
    ctx.lineTo(nx + 10 * scale, ny - 26 * scale);
    ctx.stroke();
  }

  // Stray choir instruments blooming as golden musical rings!
  const voices = snap.audioHints?.strayVoices ?? 0;
  for (let v = 0; v < voices; v++) {
    const vx = sx(e, 0.18 + (v % 4) * 0.21);
    const vy = sy(e, 0.28 + Math.floor(v / 4) * 0.16);
    const pulse = reducedMotion ? 1 : 0.9 + Math.sin(time * 3 + v) * 0.1;
    const g = ctx.createRadialGradient(vx, vy, 2, vx, vy, 34 * pulse);
    g.addColorStop(0, "rgba(232, 184, 102, 0.45)");
    g.addColorStop(1, "rgba(232, 184, 102, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(vx, vy, 34 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#c88e42";
    ctx.font = `700 ${Math.round(18 * scale)}px Georgia, serif`;
    ctx.textAlign = "center";
    ctx.fillText(v % 2 === 0 ? "♪" : "♫", vx, vy + 6);
  }

  drawStageGoalAndCharacter(e, { nx: 0.91, ny: 0.8, facing: -1 });
};

/** 5. Misheard Street — Three cozy Salt Terrace rowhouses & singing windows strung with washing lines. */
const paintMisheardStreet: ScenePainter = (e) => {
  const { ctx, atm, time, reducedMotion, snap, scale } = e;
  drawGroundWash(e, 0.8, "stone");
  drawWashingLine(ctx, sx(e, 0.14), sy(e, 0.28), sx(e, 0.86), sy(e, 0.26), time, atm, 7, reducedMotion);

  const rects = findRects(snap.primitives);
  for (let i = 0; i < 3; i++) {
    const signR = rects[i];
    const houseR = rects[i + 3];
    const isReal = signR?.fill === "paper";
    const hxNorm = houseR?.x ?? 0.18 + i * 0.24;
    const hwNorm = houseR?.w ?? 0.17;
    const hyNorm = houseR?.y ?? 0.44;
    const hhNorm = houseR?.h ?? 0.36;
    const signCxNorm = signR ? signR.x + signR.w * 0.5 : hxNorm + hwNorm * 0.5;
    const signCyNorm = signR ? signR.y + signR.h * 0.5 : 0.36;
    drawCoastalHouse(ctx, sx(e, hxNorm), sy(e, hyNorm), e.box.w * hwNorm, e.box.h * hhNorm, time + i, atm, {
      lit: isReal,
      highlighted: isReal,
      doorColor: isReal ? "#5c7a62" : "#6c7682",
      reducedMotion,
    });
    // Hanging street sign badge drawn directly at its primitive hit-region center
    drawBadgeText(e, signCxNorm, signCyNorm, isReal ? "✓" : "?", {
      size: 16,
      bg: true,
      color: isReal ? "#4f7252" : atm.inkMutedHex,
    });
  }

  drawHarbourCat(ctx, sx(e, 0.84), sy(e, 0.8), scale * 0.8, time, atm, reducedMotion);
  drawStageGoalAndCharacter(e, { nx: 0.1, ny: 0.8, facing: 1 });
};

/** 6. Wrong Lyric Weather — Fluffy cloud ribbons above cottages & rising gutter floating a brass cellar key. */
const paintWrongLyricWeather: ScenePainter = (e) => {
  const { ctx, atm, time, reducedMotion, snap, scale } = e;
  const flood = snap.rainOverride ?? 0.3;
  const waterY = 0.86 - flood * 0.22;

  // Cozy terrace roofline beneath clouds
  for (let i = 0; i < 3; i++) {
    drawCoastalHouse(ctx, sx(e, 0.14 + i * 0.24), sy(e, 0.5), e.box.w * 0.16, e.box.h * 0.34, time + i, atm, {
      lit: flood < 0.35,
      reducedMotion,
    });
  }

  // Three tappable cloud ribbons drawn directly at their emitted hit-region centers
  const rects = findRects(snap.primitives).slice(0, 3);
  for (let i = 0; i < 3; i++) {
    const r = rects[i];
    const mode = r?.fill === "accent" ? 0 : r?.fill === "danger" ? 2 : 1;
    const cxNorm = r ? r.x + r.w * 0.5 : 0.28 + i * 0.22;
    const cyNorm = r ? r.y + r.h * 0.5 : 0.22 + (i % 2) * 0.08;
    const cx = sx(e, cxNorm) + (reducedMotion ? 0 : Math.sin(time * 0.9 + i * 2) * 6);
    const cy = sy(e, cyNorm);
    ctx.save();
    ctx.fillStyle =
      mode === 0
        ? "rgba(252, 232, 168, 0.85)"
        : mode === 2
          ? atm.dangerRgba(0.68)
          : "rgba(182, 194, 204, 0.85)";
    for (const [ox, oy, r] of [
      [-28, 4, 20],
      [0, -8, 26],
      [28, 4, 20],
    ] as const) {
      ctx.beginPath();
      ctx.arc(cx + ox * scale, cy + oy * scale, r * scale, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = atm.inkHex;
    ctx.font = `700 ${Math.round(14 * scale)}px ${e.fontFamily}`;
    ctx.textAlign = "center";
    ctx.fillText(mode === 0 ? "☼" : mode === 2 ? "≋" : "⋮", cx, cy + 4);
    ctx.restore();
  }

  // Gutter water rising smoothly + bobbing brass cellar key!
  drawGroundWash(e, waterY, "water");
  drawWaves(e, waterY, 4 + flood * 5, atm.accentHex, 2);
  drawBrassKey(ctx, sx(e, 0.72), sy(e, Math.min(0.84, waterY + 0.015)), scale * 1.15, Math.sin(time * 2) * 0.14 - 0.3, atm, flood > 0.65);

  drawStageGoalAndCharacter(e, { nx: 0.88, ny: 0.82, facing: -1 });
};

/** 7. Peeled Number — Three charming coastal front doors with swappable brass plates (14, 15, 16). */
const paintPeeledNumber: ScenePainter = (e) => {
  const { ctx, atm, time, reducedMotion, snap, scale } = e;
  drawGroundWash(e, 0.82, "stone");
  const rects = findRects(snap.primitives);
  const doorColors = ["#5b7268", "#8f6250", "#55687a"];

  for (let i = 0; i < 3; i++) {
    const r = rects[i];
    const plate = r?.label?.replace("NO. ", "") ?? String(14 + i);
    const hxNorm = r?.x ?? 0.14 + i * 0.25;
    const hwNorm = r?.w ?? 0.21;
    const hyNorm = r?.y ?? 0.26;
    const hhNorm = r?.h ?? 0.56;
    drawCoastalHouse(ctx, sx(e, hxNorm), sy(e, hyNorm), e.box.w * hwNorm, e.box.h * hhNorm, time + i, atm, {
      lit: plate === "14" && i === 0,
      doorColor: doorColors[i],
      plate,
      highlighted: Boolean(r?.active),
      reducedMotion,
    });
    if (i === 0) {
      drawBadgeText(e, hxNorm + hwNorm * 0.5, 0.88, "⌂", { size: 14, bg: true, color: plate === "14" ? "#4f7252" : atm.inkMutedHex });
    }
  }
  drawHarbourCat(ctx, sx(e, 0.42), sy(e, 0.82), scale * 0.85, time, atm, reducedMotion);
  drawStageGoalAndCharacter(e, { nx: 0.88, ny: 0.82, facing: -1 });
};

/** 8. One Digit — Coastal postbox + brass tumbler dials above bakery roofs vs. tilting sea cliff. */
const paintOneDigit: ScenePainter = (e) => {
  const { ctx, atm, time, reducedMotion, snap, scale } = e;
  const rects = findRects(snap.primitives);
  const digitRects = rects.slice(0, 4);
  const houseRect = rects.find((r) => r.label === "NO. 14");
  const seaRisk = houseRect?.fill === "danger";
  const houseX = houseRect ? houseRect.x + houseRect.w * 0.5 : 0.48;

  // Four spinning brass tumbler dials with subtle ▲ / ▼ tap cues
  for (let i = 0; i < 4; i++) {
    const dr = digitRects[i];
    const dx = sx(e, dr ? dr.x + dr.w * 0.5 : 0.25 + i * 0.16);
    const dy = sy(e, dr ? dr.y + dr.h * 0.5 : 0.28);
    ctx.save();
    ctx.fillStyle = dr?.active ? "rgba(250, 232, 184, 0.96)" : "rgba(248, 242, 232, 0.92)";
    ctx.beginPath();
    ctx.roundRect(dx - 30 * scale, dy - 38 * scale, 60 * scale, 76 * scale, 12);
    ctx.fill();
    ctx.strokeStyle = dr?.active ? "#c88e3a" : atm.inkRgba(0.65);
    ctx.lineWidth = dr?.active ? 2.6 : 1.5;
    ctx.stroke();

    ctx.fillStyle = atm.inkRgba(0.45);
    ctx.font = `700 ${Math.round(9 * scale)}px ${e.fontFamily}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("▲", dx, dy - 26 * scale);
    ctx.fillText("▼", dx, dy + 27 * scale);

    ctx.fillStyle = atm.inkHex;
    ctx.font = `700 ${Math.round(30 * scale)}px ${e.fontFamily}`;
    ctx.fillText(dr?.label ?? "0", dx, dy + 1);
    ctx.restore();
  }

  // Chalk cliff & sea drop-off
  drawGroundWash(e, 0.72, "stone");
  ctx.fillStyle = atm.washPrimaryRgba(0.45);
  ctx.fillRect(sx(e, 0.72), sy(e, 0.72), e.box.w * 0.34, e.box.h * 0.34);
  drawWaves(e, 0.78, 5, atm.accentHex, 2);

  // Moving house tilting gently if over sea cliff
  ctx.save();
  ctx.translate(sx(e, houseX), sy(e, 0.72));
  if (seaRisk) ctx.rotate(0.14);
  drawCoastalHouse(ctx, -44 * scale, -88 * scale, 88 * scale, 88 * scale, time, atm, {
    lit: !seaRisk,
    doorColor: seaRisk ? "#8e5144" : "#5c7a62",
    plate: "14",
    reducedMotion,
  });
  ctx.restore();

  drawBadgeText(e, 0.2, 0.79, "4162", { size: 11, bg: true, color: "#4f7252" });
  drawStageGoalAndCharacter(e, { nx: 0.14, ny: 0.72, facing: 1 });
};

/** 9. The Missing Stair — Cutaway wooden staircase inside No. 14 with creaking Step 4 & Nora walking up. */
const paintMissingStair: ScenePainter = (e) => {
  const { ctx, atm, time, reducedMotion, snap, scale } = e;
  drawGroundWash(e, 0.84, "warm");

  // Hanging attic hatch glow at bottom-center
  const open = Boolean(snap.chapterComplete);
  if (open) {
    const g = ctx.createRadialGradient(sx(e, 0.5), sy(e, 0.78), 8, sx(e, 0.5), sy(e, 0.78), 110 * scale);
    g.addColorStop(0, "rgba(255, 232, 168, 0.72)");
    g.addColorStop(1, "rgba(255, 232, 168, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(sx(e, 0.5), sy(e, 0.78), 110 * scale, 0, Math.PI * 2);
    ctx.fill();
  }

  // Warm wooden stairs ascending diagonally
  for (let i = 0; i < 7; i++) {
    const rx = sx(e, 0.14 + i * 0.1);
    const ry = sy(e, 0.74 - i * 0.08);
    const rw = e.box.w * 0.105;
    const isGap = i === 3;
    ctx.save();
    if (isGap) {
      ctx.strokeStyle = "#c88e3a";
      ctx.lineWidth = 2.4;
      ctx.setLineDash([5, 4]);
      ctx.strokeRect(rx, ry, rw, 16 * scale);
      ctx.setLineDash([]);
      drawBadgeText(e, 0.19 + i * 0.1, 0.74 - i * 0.08 + 0.06, "4", { size: 11, color: "#9c6222" });
    } else {
      ctx.fillStyle = "#6e5644";
      ctx.beginPath();
      ctx.roundRect(rx, ry, rw, 18 * scale, 3);
      ctx.fill();
    }
    ctx.restore();
  }

  // Ripples on creak
  for (const rp of findRipples(snap.primitives)) {
    ctx.strokeStyle = atm.accentRgba(rp.alpha * 0.85);
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(sx(e, rp.x), sy(e, rp.y), rp.r * smin(e), 0, Math.PI * 2);
    ctx.stroke();
  }

  // Walker silhouette climbing the steps
  const walker = findCircles(snap.primitives)[0];
  if (walker) {
    drawTownsfolk(
      ctx,
      sx(e, walker.x),
      sy(e, walker.y + 0.04),
      scale * 0.88,
      walker.label === "NORA" ? "nora" : "hector",
      time,
      atm,
      { facing: 1, react: open ? "notice" : "idle", reducedMotion },
    );
  }

  drawPendantLamp(ctx, sx(e, 0.5), e.box.y - 6, 48, time, atm, true, reducedMotion);
  drawHarbourCat(ctx, sx(e, 0.24), sy(e, 0.84), scale * 0.85, time, atm, reducedMotion);
  drawStageGoalAndCharacter(e, undefined, true);
};

/** 10. Switchboard City — Wooden coastal phone switchboard with braided drooping cords & live town windows. */
const paintSwitchboardCity: ScenePainter = (e) => {
  const { ctx, atm, time, reducedMotion, snap, scale } = e;
  drawGroundWash(e, 0.84, "warm");

  // Wooden switchboard cabinet on left
  const bx = sx(e, 0.09);
  const by = sy(e, 0.2);
  const bw = e.box.w * 0.43;
  const bh = e.box.h * 0.6;
  ctx.save();
  ctx.fillStyle = "rgba(86, 68, 56, 0.88)";
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 14);
  ctx.fill();
  ctx.strokeStyle = atm.inkHex;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Inner brass faceplate
  ctx.fillStyle = "rgba(232, 222, 204, 0.9)";
  ctx.beginPath();
  ctx.roundRect(bx + 12, by + 16, bw - 24, bh - 32, 10);
  ctx.fill();
  ctx.restore();

  const jackIcons = ["⌂", "♨", "⚓", "☾"];
  const jackColors = ["#5b7a62", "#c48446", "#4b6c88", "#8b5c62"];
  const lines = findLines(snap.primitives);

  // Braided drooping catenary patch cords
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!;
    const x1 = sx(e, l.x1);
    const y1 = sy(e, l.y1);
    const x2 = sx(e, l.x2);
    const y2 = sy(e, l.y2);
    const sag = 34 * scale + (reducedMotion ? 0 : Math.sin(time * 2 + i) * 3);
    ctx.save();
    ctx.strokeStyle = l.tone === "accent" ? "#54825c" : "#b85c48";
    ctx.lineWidth = 4.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo((x1 + x2) * 0.5, (y1 + y2) * 0.5 + sag, x2, y2);
    ctx.stroke();
    ctx.restore();
  }

  // Brass top & bottom matching icon jacks
  const circles = findCircles(snap.primitives);
  for (let i = 0; i < 4; i++) {
    const tx = sx(e, 0.14 + i * 0.1);
    const ty = sy(e, 0.3);
    const btmY = sy(e, 0.68);
    const isSel = Boolean(circles.find((c) => Math.abs(c.x - (0.14 + i * 0.1)) < 0.02 && c.y < 0.4 && c.active));

    for (const py of [ty, btmY]) {
      ctx.fillStyle = isSel && py === ty ? "#f5d78c" : jackColors[i]!;
      ctx.beginPath();
      ctx.arc(tx, py, 16 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = atm.inkHex;
      ctx.lineWidth = isSel && py === ty ? 2.6 : 1.5;
      ctx.stroke();
      ctx.fillStyle = "#faf5ea";
      ctx.font = `700 ${Math.round(14 * scale)}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(jackIcons[i]!, tx, py + 1);
    }
  }

  // Outside the window: two real coastal cottages reacting to straight/crossed wires!
  const rects = findRects(snap.primitives);
  const bakeryOk = rects[2]?.fill === "accent";
  const homeOk = rects[3]?.fill === "accent";
  drawCoastalHouse(ctx, sx(e, 0.58), sy(e, 0.34), e.box.w * 0.15, e.box.h * 0.34, time, atm, {
    lit: bakeryOk,
    doorColor: bakeryOk ? "#c48446" : "#6c757d",
    highlighted: bakeryOk,
    reducedMotion,
  });
  drawCoastalHouse(ctx, sx(e, 0.76), sy(e, 0.38), e.box.w * 0.15, e.box.h * 0.3, time + 0.5, atm, {
    lit: homeOk,
    doorColor: homeOk ? "#5c7a62" : "#6c757d",
    plate: homeOk ? "14" : "?",
    highlighted: homeOk,
    reducedMotion,
  });

  drawStageGoalAndCharacter(e, { nx: 0.91, ny: 0.84, facing: -1 }, false);
};

/** 11. You Are the Smell — Rainy alley, warm cedar wisp, trotting wet dog, wool coat & glowing kitchen window. */
const paintYouAreTheSmell: ScenePainter = (e) => {
  const { ctx, atm, time, reducedMotion, snap, scale } = e;
  drawGroundWash(e, 0.76, "cool");
  const circles = findCircles(snap.primitives);
  const coat = circles.find((c) => c.label === "WOOL COAT");
  const dog = circles.find((c) => c.label === "WET DOG");
  const scent = circles.find((c) => c.label === "SCENT");

  // Soft rain curtain in middle
  ctx.save();
  ctx.strokeStyle = atm.inkRgba(0.22);
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 16; i++) {
    const rx = sx(e, 0.44 + (i % 8) * 0.015);
    const ry = sy(e, 0.12) + ((time * 220 + i * 37) % (e.box.h * 0.52));
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx - 4, ry + 18);
    ctx.stroke();
  }
  ctx.restore();

  // Warm steaming kitchen window on the right
  drawCoastalHouse(ctx, sx(e, 0.75), sy(e, 0.28), e.box.w * 0.2, e.box.h * 0.48, time, atm, {
    lit: true,
    doorColor: "#8c5c46",
    highlighted: Boolean(snap.chapterComplete),
    reducedMotion,
  });
  drawKettle(ctx, sx(e, 0.85), sy(e, 0.56), scale * 0.78, time, atm, true, reducedMotion);

  // Moving wool coat walker & trotting wet dog (aligned to their emitted hitbox centers)
  if (coat) {
    drawTownsfolk(ctx, sx(e, coat.x), sy(e, coat.y + 0.08), scale * 0.86, "elinor", time, atm, {
      facing: 1,
      reducedMotion,
    });
  }
  if (dog) {
    drawWetDog(ctx, sx(e, dog.x), sy(e, dog.y + 0.02), scale * 0.95, time, atm, reducedMotion);
  }

  // Player's warm drifting lantern/cedar wisp!
  if (scent) {
    drawLantern(ctx, sx(e, scent.x), sy(e, scent.y), scale * 1.1, time, atm, true, "#e8b866", reducedMotion);
  }

  drawStageGoalAndCharacter(e, undefined, false);
};

/** 12. Ink Ground — Archive flagstones drawn with charcoal, fluttering paper moths & glowing study desk lamp. */
const paintInkGround: ScenePainter = (e) => {
  const { ctx, atm, time, reducedMotion, snap, scale } = e;
  const rects = findRects(snap.primitives);

  // Soft grid of archive flagstones vs. brick walls
  for (const r of rects) {
    const x = sx(e, r.x);
    const y = sy(e, r.y);
    const w = r.w * e.box.w;
    const h = r.h * e.box.h;
    if (r.fill === "paper") {
      ctx.fillStyle = "rgba(248, 241, 228, 0.92)";
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 5);
      ctx.fill();
      ctx.strokeStyle = atm.inkRgba(0.55);
      ctx.lineWidth = 1.4;
      ctx.stroke();
    } else if (r.fill === "ink") {
      ctx.fillStyle = "rgba(86, 76, 70, 0.72)";
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 4);
      ctx.fill();
    } else {
      ctx.strokeStyle = atm.inkRgba(0.14);
      ctx.setLineDash([4, 5]);
      ctx.strokeRect(x, y, w, h);
      ctx.setLineDash([]);
    }
    if (r.label === "STUDY") {
      drawLantern(ctx, x + w * 0.5, y + h * 0.4, scale * 1.05, time, atm, true, "#e8b866", reducedMotion);
    }
  }

  // Fluttering paper moth
  const moth = findCircles(snap.primitives).find((c) => c.label === "MOTH");
  if (moth) {
    drawPaperMoth(ctx, sx(e, moth.x), sy(e, moth.y), scale * 1.05, time, atm, reducedMotion);
  }

  drawStageGoalAndCharacter(e, undefined, true);
};

/** 13. Symmetry Thief — Dry quay above shimmering water mirror; lift glowing bridge & lamp reflections upward. */
const paintSymmetryThief: ScenePainter = (e) => {
  const { ctx, atm, time, reducedMotion, snap, scale } = e;
  drawGroundWash(e, 0.5, "water");
  drawWaves(e, 0.53, 3.5, atm.paperHex, 3);

  const rects = findRects(snap.primitives);
  const dryItems = rects.filter((r) => r.y < 0.45 && r.h < 0.2);
  const wetItems = rects.filter((r) => r.y > 0.52 && r.h < 0.2);

  for (let i = 0; i < dryItems.length; i++) {
    const d = dryItems[i]!;
    const w = wetItems[i];
    const cx = sx(e, d.x + d.w * 0.5);
    const solid = d.fill === "accent";

    // Dry side object (lamp, arched footbridge, mooring post)
    ctx.save();
    ctx.globalAlpha = solid ? 1 : 0.24;
    if (i === 0) {
      drawLantern(ctx, cx, sy(e, 0.34), scale * 1.15, time, atm, solid, "#e8b866", reducedMotion);
      ctx.fillStyle = atm.inkHex;
      ctx.fillRect(cx - 2.5, sy(e, 0.38), 5, sy(e, 0.5) - sy(e, 0.38));
    } else if (i === 1) {
      ctx.strokeStyle = solid ? "#5a7c5e" : atm.inkHex;
      ctx.lineWidth = 7 * scale;
      ctx.beginPath();
      ctx.arc(cx, sy(e, 0.52), 48 * scale, Math.PI, 0);
      ctx.stroke();
    } else {
      ctx.fillStyle = "#6e5644";
      ctx.beginPath();
      ctx.roundRect(cx - 10 * scale, sy(e, 0.35), 20 * scale, sy(e, 0.5) - sy(e, 0.35), 6);
      ctx.fill();
    }
    ctx.restore();

    // Water reflection below
    if (w) {
      const mirrored = w.fill !== "void";
      ctx.save();
      ctx.translate(cx, sy(e, 0.66));
      ctx.scale(1, -1);
      ctx.globalAlpha = mirrored ? 0.58 : 0.14;
      if (i === 0) {
        drawLantern(ctx, 0, -14, scale * 1.0, time, atm, mirrored, "#b8d0d6", reducedMotion);
      } else if (i === 1) {
        ctx.strokeStyle = mirrored ? atm.accentHex : atm.inkHex;
        ctx.lineWidth = 6 * scale;
        ctx.beginPath();
        ctx.arc(0, -12, 46 * scale, Math.PI, 0);
        ctx.stroke();
      } else {
        ctx.fillStyle = atm.washPrimaryHex;
        ctx.fillRect(-10 * scale, -28 * scale, 20 * scale, 40 * scale);
      }
      ctx.restore();
    }
  }

  drawStageGoalAndCharacter(e, { nx: 0.88, ny: 0.5, facing: -1 });
};

/** 14. Salt and Silence — Outer salt flats, glowing glass voice-jar, golden stepping reeds & boathouse lantern. */
const paintSaltAndSilence: ScenePainter = (e) => {
  const { ctx, atm, time, reducedMotion, snap, scale } = e;
  drawGroundWash(e, 0.64, "water");
  drawWaves(e, 0.68, 2.5, atm.paperHex, 2);

  // Calum's boathouse & lantern on the right shore
  drawCoastalHouse(ctx, sx(e, 0.78), sy(e, 0.34), e.box.w * 0.16, e.box.h * 0.3, time, atm, {
    lit: true,
    doorColor: "#506470",
    highlighted: Boolean(snap.chapterComplete),
    reducedMotion,
  });

  // Growing golden salt reeds!
  for (const l of findLines(snap.primitives)) {
    const rx = sx(e, l.x1);
    const ry = sy(e, l.y1);
    const topY = sy(e, l.y2);
    const sway = reducedMotion ? 0 : Math.sin(time * 2.2 + rx * 0.04) * 5;
    ctx.strokeStyle = "#5f805e";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.quadraticCurveTo(rx + sway * 0.5, (ry + topY) * 0.5, rx + sway, topY);
    ctx.stroke();
    ctx.fillStyle = "#e8be6c";
    ctx.beginPath();
    ctx.ellipse(rx + sway, topY, 3.8, 7, 0.15, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const rp of findRipples(snap.primitives)) {
    ctx.strokeStyle = rp.tone === "danger" ? atm.dangerRgba(rp.alpha) : atm.accentRgba(rp.alpha);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx(e, rp.x), sy(e, 0.64), rp.r * smin(e), 0, Math.PI * 2);
    ctx.stroke();
  }

  // Subtle glass voice jar at top-left
  const scarcity = snap.audioHints?.voiceScarcity ?? 0;
  const fill = Math.max(0.08, 1 - scarcity);
  const jx = sx(e, 0.12);
  const jy = sy(e, 0.28);
  ctx.save();
  ctx.fillStyle = "rgba(248, 244, 236, 0.65)";
  ctx.beginPath();
  ctx.roundRect(jx - 16 * scale, jy - 24 * scale, 32 * scale, 48 * scale, 10);
  ctx.fill();
  ctx.fillStyle = "rgba(232, 184, 102, 0.72)";
  const fh = 40 * scale * fill;
  ctx.beginPath();
  ctx.roundRect(jx - 12 * scale, jy + 20 * scale - fh, 24 * scale, fh, 6);
  ctx.fill();
  ctx.strokeStyle = atm.inkHex;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(jx - 16 * scale, jy - 24 * scale, 32 * scale, 48 * scale, 10);
  ctx.stroke();
  ctx.restore();

  drawStageGoalAndCharacter(e, { nx: 0.72, ny: 0.64, facing: -1 });
};

/** 15. Echo Cartographer — Atmospheric sea-cave with expanding golden echo rings & 3 lit stone cairns. */
const paintEchoCartographer: ScenePainter = (e) => {
  const { ctx, atm, time, reducedMotion, snap, scale } = e;

  // Soft sea-cave vignette dome
  const cg = ctx.createRadialGradient(sx(e, 0.5), sy(e, 0.5), 40, sx(e, 0.5), sy(e, 0.5), e.box.w * 0.58);
  cg.addColorStop(0, "rgba(0,0,0,0)");
  cg.addColorStop(1, atm.inkRgba(0.28));
  ctx.fillStyle = cg;
  ctx.fillRect(e.box.x - 40, e.box.y - 40, e.box.w + 80, e.box.h + 80);

  for (const rp of findRipples(snap.primitives)) {
    ctx.strokeStyle = atm.accentRgba(rp.alpha * 0.88);
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(sx(e, rp.x), sy(e, rp.y), rp.r * smin(e), 0, Math.PI * 2);
    ctx.stroke();
  }

  const circles = findCircles(snap.primitives);
  for (const c of circles) {
    const cx = sx(e, c.x);
    const cy = sy(e, c.y);
    if (c.label?.startsWith("CAIRN") || c.label === "?") {
      const found = c.fill === "accent";
      // Stacked stone cairn!
      ctx.save();
      ctx.globalAlpha = found ? 1 : 0.42;
      for (const [oy, rw, rh] of [
        [12, 22, 8],
        [4, 16, 7],
        [-3, 11, 6],
      ] as const) {
        ctx.fillStyle = found ? "#7b6c5c" : atm.inkRgba(0.45);
        ctx.beginPath();
        ctx.ellipse(cx, cy + oy * scale, rw * scale, rh * scale, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      if (found) {
        drawLantern(ctx, cx, cy - 16 * scale, scale * 0.72, time, atm, true, "#e8b866", reducedMotion);
      }
      ctx.restore();
    } else if (c.label === "HUNTER") {
      // Soft misty echo-wisp silhouette
      ctx.save();
      ctx.fillStyle = atm.dangerRgba(0.32);
      ctx.beginPath();
      ctx.arc(cx, cy, 18 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = atm.dangerRgba(0.65);
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  drawStageGoalAndCharacter(e, undefined, true);
};

/** 16. Tide Ledger — Counting shed above shifting tide with illustrated herring, salt & driftwood tallies. */
const paintTideLedger: ScenePainter = (e) => {
  const { ctx, atm, time, reducedMotion, snap, scale } = e;
  const rects = findRects(snap.primitives);
  const tideRect = rects[3];
  const balanced = tideRect?.fill === "accent";
  const waterY = tideRect ? tideRect.y : 0.76;

  drawGroundWash(e, waterY, "water");
  drawWaves(e, waterY, balanced ? 2.5 : 7, balanced ? atm.accentHex : atm.dangerHex, 3);
  drawWoodenBoat(ctx, sx(e, 0.22), sy(e, waterY + 0.05), 0.72 * scale, time, atm, balanced ? 0.92 : 0.72, balanced, reducedMotion);

  const icons = ["⋉", "◌", "≈"];
  const names = ["HERRING", "SALT", "WOOD"];
  for (let i = 0; i < 3; i++) {
    const r = rects[i];
    if (!r) continue;
    const isDebt = r.fill === "danger";
    const y = sy(e, r.y + r.h * 0.5);
    ctx.save();
    ctx.fillStyle = isDebt ? "rgba(232, 198, 186, 0.88)" : "rgba(224, 238, 224, 0.9)";
    ctx.beginPath();
    ctx.roundRect(sx(e, 0.16), y - 28 * scale, e.box.w * 0.68, 56 * scale, 14);
    ctx.fill();
    ctx.strokeStyle = r.active ? "#c88e3a" : isDebt ? "#b85c48" : "#5b825e";
    ctx.lineWidth = r.active ? 2.4 : 1.5;
    ctx.stroke();

    // Minimal icon + minus/plus visual cues
    ctx.fillStyle = atm.inkHex;
    ctx.font = `700 ${Math.round(14 * scale)}px ${e.fontFamily}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(`${icons[i]} ${names[i]}`, sx(e, 0.2), y);

    ctx.textAlign = "center";
    ctx.fillStyle = isDebt ? "#9c4836" : "#4f7252";
    ctx.fillText(r.sublabel === "SQUARE" ? "✓" : r.sublabel ?? "", sx(e, 0.54), y);

    ctx.fillStyle = atm.inkRgba(0.7);
    ctx.fillText("−", sx(e, 0.36), y);
    ctx.fillText("+", sx(e, 0.74), y);
    ctx.restore();
  }

  drawStageGoalAndCharacter(e, { nx: 0.9, ny: waterY - 0.01, facing: -1 }, true);
};

/** 17. The Unreliable Lighthouse — Sweeping golden Fresnel beam lighting wooden boats across foggy open harbour water. */
const paintUnreliableLighthouse: ScenePainter = (e) => {
  const { ctx, atm, time, reducedMotion, snap, scale } = e;
  drawGroundWash(e, 0.24, "water");
  drawWaves(e, 0.28, 3.2, atm.paperHex, 2);
  drawWaves(e, 0.46, 4, atm.paperHex, 2);
  drawWaves(e, 0.66, 4.5, atm.paperHex, 2);

  // Subtle rocky stone headland beneath the lighthouse — lantern room pinned to beam origin (b.ox, b.oy)
  const beams = findBeams(snap.primitives);
  const lanternX = beams[0] ? sx(e, beams[0].ox) : sx(e, 0.5);
  const lanternY = beams[0] ? sy(e, beams[0].oy) : sy(e, 0.82);
  const towerH = 95 * scale;
  const lx = lanternX;
  const ly = lanternY + towerH;
  ctx.save();
  ctx.fillStyle = atm.inkRgba(0.28);
  ctx.beginPath();
  ctx.ellipse(lx, ly + 4 * scale, 68 * scale, 18 * scale, 0, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Volumetric golden lighthouse beam(s) anchored at the exact simulation origin (b.ox, b.oy)
  for (const b of beams) {
    const ox = sx(e, b.ox);
    const oy = sy(e, b.oy);
    const len = b.length * smin(e) * 1.15;
    const g = ctx.createRadialGradient(ox, oy, 6, ox, oy, len);
    g.addColorStop(0, b.hot ? "rgba(232, 148, 108, 0.72)" : "rgba(255, 240, 186, 0.72)");
    g.addColorStop(0.55, b.hot ? "rgba(220, 142, 98, 0.24)" : "rgba(242, 214, 146, 0.22)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.arc(ox, oy, len, b.angle - b.spread, b.angle + b.spread);
    ctx.closePath();
    ctx.fill();
  }

  // Illustrated bobbing wooden boats
  for (const r of findRects(snap.primitives)) {
    drawWoodenBoat(ctx, sx(e, r.x + r.w * 0.5), sy(e, r.y + r.h * 0.5), scale * 1.15, time, atm, r.alpha ?? 0.5, (r.alpha ?? 0.5) > 0.55, reducedMotion);
  }

  // Lighthouse stone tower on headland
  ctx.save();
  ctx.fillStyle = atm.inkHex;
  ctx.beginPath();
  ctx.moveTo(lx - 22 * scale, ly);
  ctx.lineTo(lx - 13 * scale, ly - 88 * scale);
  ctx.lineTo(lx + 13 * scale, ly - 88 * scale);
  ctx.lineTo(lx + 22 * scale, ly);
  ctx.closePath();
  ctx.fill();
  // Stripe
  ctx.fillStyle = "#f4ede0";
  ctx.fillRect(lx - 16 * scale, ly - 52 * scale, 32 * scale, 16 * scale);
  // Warm lantern room
  ctx.fillStyle = "rgba(255, 232, 168, 0.96)";
  ctx.beginPath();
  ctx.roundRect(lx - 12 * scale, ly - 104 * scale, 24 * scale, 18 * scale, 4);
  ctx.fill();
  // Cap roof
  ctx.fillStyle = "#8a4f3d";
  ctx.beginPath();
  ctx.moveTo(lx - 16 * scale, ly - 104 * scale);
  ctx.lineTo(lx, ly - 118 * scale);
  ctx.lineTo(lx + 16 * scale, ly - 104 * scale);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  drawStageGoalAndCharacter(e, undefined, false);
};

/** 18. Borrowed Hours — Warm kitchen table with Mara & Nora, steaming mugs, and ticking brass pocket watch. */
const paintBorrowedHours: ScenePainter = (e) => {
  const { ctx, atm, time, reducedMotion, snap, scale } = e;
  drawGroundWash(e, 0.72, "warm");
  const rewinds = snap.audioHints?.rewindCount ?? 0;

  // Cozy kitchen window with soft night glow
  ctx.save();
  ctx.fillStyle = atm.washPrimaryRgba(0.28);
  ctx.beginPath();
  ctx.roundRect(sx(e, 0.36), sy(e, 0.14), e.box.w * 0.28, e.box.h * 0.28, 12);
  ctx.fill();
  ctx.strokeStyle = atm.inkRgba(0.45);
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();

  drawPendantLamp(ctx, sx(e, 0.5), e.box.y - 8, 36, time, atm, true, reducedMotion);

  // Wooden kitchen table
  ctx.fillStyle = "#9c7b5c";
  ctx.beginPath();
  ctx.roundRect(sx(e, 0.2), sy(e, 0.56), e.box.w * 0.6, 22 * scale, 8);
  ctx.fill();
  ctx.fillStyle = "#6e523a";
  ctx.fillRect(sx(e, 0.24), sy(e, 0.56) + 20 * scale, 12 * scale, sy(e, 0.74) - sy(e, 0.56));
  ctx.fillRect(sx(e, 0.76) - 12 * scale, sy(e, 0.56) + 20 * scale, 12 * scale, sy(e, 0.74) - sy(e, 0.56));

  // Two steaming tea mugs across the table!
  drawTeaCup(ctx, sx(e, 0.31), sy(e, 0.55), scale * 1.15, time, atm, true, reducedMotion);
  drawTeaCup(ctx, sx(e, 0.69), sy(e, 0.55), scale * 1.15, time + 1.2, atm, true, reducedMotion);

  // Heirloom pocket watch in the middle matching exact hit region (0.5, 0.48)
  const watchLine = findLines(snap.primitives)[0];
  const angle = watchLine ? Math.atan2(watchLine.y2 - watchLine.y1, watchLine.x2 - watchLine.x1) : -1.2;
  const flash = findRipples(snap.primitives)[0]?.alpha ?? 0;
  drawPocketWatch(ctx, sx(e, 0.5), sy(e, 0.48), 42 * scale, angle, time, atm, rewinds, flash);

  // Mara on left & Nora on right (Nora visibly notices/tilts her head when Mara rewinds!)
  drawMara(ctx, sx(e, 0.16), sy(e, 0.72), scale * 1.05, time, atm, {
    facing: 1,
    mood: snap.chapterComplete ? "celebrate" : rewinds > 0 ? "shy" : "idle",
    lanternGlow: 0.9,
    reducedMotion,
  });
  drawTownsfolk(ctx, sx(e, 0.84), sy(e, 0.72), scale * 1.05, "nora", time, atm, {
    facing: -1,
    react: rewinds > 0 ? "notice" : snap.chapterComplete ? "wave" : "holdMug",
    reducedMotion,
  });

  if (snap.goalTarget) {
    drawDiegeticGoalPips(ctx, sx(e, 0.5), sy(e, 0.08), snap.goalCurrent ?? 0, snap.goalTarget, time, atm, Boolean(snap.chapterComplete));
  }
};

/** 19. Local Gravity Garden — Rooftop clay lantern planetoid with orbiting stones, raindrops & winter thyme. */
const paintLocalGravityGarden: ScenePainter = (e) => {
  const { ctx, atm, time, reducedMotion, snap, scale } = e;
  const cx = sx(e, 0.5);
  const cy = sy(e, 0.5);
  const unit = smin(e);

  // Soft golden dawn halo around clay lantern
  const g = ctx.createRadialGradient(cx, cy, 12, cx, cy, unit * 0.46);
  g.addColorStop(0, "rgba(255, 238, 186, 0.55)");
  g.addColorStop(0.55, "rgba(182, 202, 168, 0.18)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, unit * 0.46, 0, Math.PI * 2);
  ctx.fill();

  // Gentle dashed orbit rings
  for (const r of [0.17, 0.245, 0.32]) {
    ctx.strokeStyle = atm.inkRgba(0.28);
    ctx.lineWidth = 1.4;
    ctx.setLineDash([5, 7]);
    ctx.beginPath();
    ctx.arc(cx, cy, r * unit, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Center warm clay lantern
  drawLantern(ctx, cx, cy, scale * 1.9, time, atm, true, "#e8b866", reducedMotion);

  // Orbiting beach stones, rainwater drops & winter thyme sprigs
  const orbits = snap.audioHints?.orbits ?? [];
  for (const ob of orbits) {
    const ox = cx + Math.cos(ob.angle) * ob.radius * unit;
    const oy = cy + Math.sin(ob.angle) * ob.radius * unit;
    if (ob.kind === "stone") {
      ctx.fillStyle = "#7a7268";
      ctx.beginPath();
      ctx.ellipse(ox, oy, 11 * scale, 8 * scale, ob.angle * 0.3, 0, Math.PI * 2);
      ctx.fill();
    } else if (ob.kind === "rain") {
      ctx.fillStyle = "#7ca4bc";
      ctx.beginPath();
      ctx.arc(ox, oy, 8 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.65)";
      ctx.beginPath();
      ctx.arc(ox - 2.5, oy - 2.5, 2.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      drawThymeSprig(ctx, ox, oy, scale * 1.15, atm);
    }
  }

  // Mara & Nora watching softly on the rooftop edge
  drawMara(ctx, sx(e, 0.14), sy(e, 0.84), scale * 0.92, time, atm, {
    facing: 1,
    mood: snap.chapterComplete ? "celebrate" : "idle",
    lanternGlow: 0.7,
    reducedMotion,
  });
  drawTownsfolk(ctx, sx(e, 0.86), sy(e, 0.84), scale * 0.92, "nora", time, atm, {
    facing: -1,
    react: snap.chapterComplete ? "wave" : "idle",
    reducedMotion,
  });

  if (snap.goalTarget) {
    drawDiegeticGoalPips(ctx, cx, sy(e, 0.08), snap.goalCurrent ?? 0, snap.goalTarget, time, atm, Boolean(snap.chapterComplete));
  }
};

const paintNightRoom: ScenePainter = (e) => {
  const { ctx, snap } = e;
  ctx.save();
  ctx.fillStyle = "rgba(242,236,225,0.18)";
  ctx.fillRect(e.box.x, e.box.y, e.box.w, e.box.h);
  for (const p of snap.primitives) {
    if (p.kind === "rect") {
      ctx.strokeStyle = p.active ? "#c9843a" : "#2a2e34";
      ctx.lineWidth = p.active ? 2.4 : 1.4;
      ctx.strokeRect(sx(e, p.x), sy(e, p.y), p.w * e.box.w, p.h * e.box.h);
    } else if (p.kind === "circle") {
      ctx.beginPath();
      ctx.arc(sx(e, p.x), sy(e, p.y), p.r * smin(e), 0, Math.PI * 2);
      ctx.strokeStyle = p.fill === "accent" ? "#c9843a" : "#2a2e34";
      ctx.stroke();
    } else if (p.kind === "line") {
      ctx.beginPath();
      ctx.moveTo(sx(e, p.x1), sy(e, p.y1));
      ctx.lineTo(sx(e, p.x2), sy(e, p.y2));
      ctx.strokeStyle = "rgba(70,86,104,0.55)";
      ctx.stroke();
    }
  }
  if (snap.goalTarget) {
    drawDiegeticGoalPips(ctx, sx(e, 0.5), sy(e, 0.08), snap.goalCurrent ?? 0, snap.goalTarget, e.time, e.atm, Boolean(snap.chapterComplete));
  }
  ctx.restore();
};

/** Exhaustive registry mapping every night-house stage to its ink overlay. */
export const SCENE_PAINTERS: Readonly<Record<MechanicId, ScenePainter>> = {
  unquiet_bed: paintNightRoom,
  crowded_table: paintNightRoom,
  dark_hall: paintNightRoom,
  storm_pane: paintNightRoom,
  open_door: paintNightRoom,
};

/** Retained v1 ink painters. Quiet Hours v2 uses paintNightRoom. */
export const LEGACY_SCENE_PAINTERS = {
  paintBookedFloor,
  paintSplitShift,
  paintDriftingStop,
  paintChoirOfMachines,
  paintMisheardStreet,
  paintWrongLyricWeather,
  paintPeeledNumber,
  paintOneDigit,
  paintMissingStair,
  paintSwitchboardCity,
  paintYouAreTheSmell,
  paintInkGround,
  paintSymmetryThief,
  paintSaltAndSilence,
  paintEchoCartographer,
  paintTideLedger,
  paintUnreliableLighthouse,
  paintBorrowedHours,
  paintLocalGravityGarden,
};
