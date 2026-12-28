import type { BlendedAtmosphere, MechanicId } from "../content/index.ts";
import type { AudioReactivityFrame, SceneSnapshot } from "../world/index.ts";
import { charcoalCircle, charcoalHatch, charcoalLine, charcoalRect, charcoalSmudge } from "./charcoal.ts";

export interface StageBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface SceneArtContext {
  readonly ctx: CanvasRenderingContext2D;
  readonly box: StageBox;
  readonly snapshot: SceneSnapshot;
  readonly atm: BlendedAtmosphere;
  readonly audio: AudioReactivityFrame;
  readonly time: number;
  readonly reducedMotion: boolean;
  readonly highContrast: boolean;
}

export type SceneArtDecorator = (ac: SceneArtContext) => void;

function sx(ac: SceneArtContext, nx: number): number {
  return ac.box.x + nx * ac.box.w;
}

function sy(ac: SceneArtContext, ny: number): number {
  return ac.box.y + ny * ac.box.h;
}

function drawSteamCurls(
  ac: SceneArtContext,
  nx: number,
  ny: number,
  count: number,
  scale = 1,
): void {
  const { ctx, atm, audio, time, reducedMotion } = ac;
  const motion = reducedMotion ? 0.08 : 1;
  const bx = sx(ac, nx);
  const by = sy(ac, ny);
  ctx.save();
  ctx.lineCap = "round";
  for (let i = 0; i < count; i++) {
    const phase = time * 0.9 * motion + i * 1.6;
    const rise = ((phase * 0.35) % 1) * 28 * scale;
    const sway = Math.sin(phase * 1.4 + i) * (5 + audio.mid * 5) * scale;
    const alpha = Math.sin(((phase * 0.35) % 1) * Math.PI) * (0.28 + audio.mid * 0.16);
    ctx.strokeStyle = atm.inkRgba(alpha);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(bx + (i - (count - 1) * 0.5) * 6 * scale, by - rise * 0.2);
    ctx.quadraticCurveTo(
      bx + sway + (i - 1) * 4 * scale,
      by - rise * 0.65,
      bx - sway * 0.6 + (i - 1) * 5 * scale,
      by - rise - 10 * scale,
    );
    ctx.stroke();
  }
  ctx.restore();
}

function drawHarbourHorizon(
  ac: SceneArtContext,
  ny: number,
  withGulls = false,
  alphaScale = 1,
): void {
  const { ctx, box, atm, audio, time, reducedMotion } = ac;
  const motion = reducedMotion ? 0.1 : 1;
  const y = sy(ac, ny) + Math.sin(time * 0.9 * motion) * (1.2 + audio.bass * 3.5) * motion;
  charcoalLine(ctx, box.x + 14, y, box.x + box.w - 14, y, {
    color: atm.inkRgba(0.32 * alphaScale),
    width: 1.2 + audio.mid * 0.35,
    jitter: 1.4,
    seed: 91,
  });
  // Soft water-reflection horizontal pencil marks below horizon
  for (let i = 0; i < 6; i++) {
    const ry = y + 8 + i * 7;
    const rx = box.x + box.w * (0.12 + ((i * 0.17) % 0.68));
    const rw = box.w * (0.09 + (i % 3) * 0.04);
    const heave = Math.sin(time * 1.1 * motion + i * 1.4) * (2.5 + audio.bass * 4) * motion;
    charcoalLine(ctx, rx + heave, ry, rx + rw + heave, ry, {
      color: atm.inkRgba((0.2 - i * 0.022) * alphaScale),
      width: 0.9,
      jitter: 0.8,
      seed: 100 + i,
      dryBrush: false,
    });
  }
  if (withGulls) {
    ctx.save();
    ctx.strokeStyle = atm.inkRgba(0.34 * alphaScale);
    ctx.lineWidth = 1.1;
    ctx.lineCap = "round";
    for (let g = 0; g < 3; g++) {
      const gx = box.x + box.w * (0.24 + g * 0.24) + Math.sin(time * 0.35 * motion + g * 2) * 14 * motion;
      const gy = sy(ac, ny - 0.14 - g * 0.04) + Math.cos(time * 0.55 * motion + g) * 5 * motion;
      const wing = 5 + Math.sin(time * 2.4 * motion + g * 1.8) * 2 * motion;
      ctx.beginPath();
      ctx.moveTo(gx - 8, gy + 2);
      ctx.quadraticCurveTo(gx - 3, gy - wing, gx, gy);
      ctx.quadraticCurveTo(gx + 3, gy - wing, gx + 8, gy + 2);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawWindowLampGlow(ac: SceneArtContext, nx: number, ny: number, rNorm: number, warmth = 1): void {
  const { ctx, box, atm, audio } = ac;
  const cx = sx(ac, nx);
  const cy = sy(ac, ny);
  const rad = rNorm * Math.min(box.w, box.h) * (1 + audio.mid * 0.24 + audio.bass * 0.12);
  charcoalSmudge(
    ctx,
    cx,
    cy,
    rad,
    atm.washSecondaryRgba((0.28 + audio.mid * 0.14) * warmth),
    atm.washPrimaryRgba(0.06 * warmth),
  );
}

/** Welcoming, non-confronting Saltmere coastal harbour charcoal sketchbook vignette for the Title screen. */
export function drawTitleHarbourSketch(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  atm: BlendedAtmosphere,
  audio: AudioReactivityFrame,
  time: number,
  pointerX: number,
  pointerY: number,
  reducedMotion: boolean,
): void {
  const motion = reducedMotion ? 0.08 : 1;
  const box: StageBox = {
    x: Math.max(24, width * 0.06),
    y: Math.max(24, height * 0.06),
    w: width - Math.max(48, width * 0.12),
    h: height - Math.max(48, height * 0.12),
  };
  const fakeAc: SceneArtContext = {
    ctx,
    box,
    snapshot: {
      id: "booked_floor",
      progress: 0,
      readyToResolve: false,
      suggestedChoiceId: "",
      liveEmotion: "grounded",
      statusLine: "",
      meters: [],
      buttons: [],
      liveDialogue: [],
      primitives: [],
      bloomFocus: [0.5, 0.5],
    },
    atm,
    audio,
    time,
    reducedMotion,
    highContrast: false,
  };

  // Gentle warm lantern radiance responding softly to mouse position & audio breath
  const lampX = 0.85 + (pointerX - 0.5) * 0.04;
  const lampY = 0.25 + (pointerY - 0.5) * 0.03;
  drawWindowLampGlow(fakeAc, lampX, lampY, 0.36, 1.0);
  drawWindowLampGlow(fakeAc, 0.14, 0.61, 0.26, 0.72);
  drawWindowLampGlow(fakeAc, pointerX, pointerY, 0.18, 0.32 + audio.mid * 0.2);

  // Soft sketched Saltmere headland & terraced coastal cottages along the left bluff
  const headY = sy(fakeAc, 0.67);
  charcoalLine(ctx, sx(fakeAc, 0.01), headY + 12, sx(fakeAc, 0.32), headY - 8, {
    color: atm.inkRgba(0.3),
    width: 1.6,
    jitter: 1.6,
    seed: 12,
    curve: -16,
  });
  // Soft stone harbour pier arches extending from left bluff
  for (let a = 0; a < 3; a++) {
    const ax = sx(fakeAc, 0.05 + a * 0.075);
    charcoalLine(ctx, ax, headY + 8, ax, headY + 28, { color: atm.inkRgba(0.22), width: 1.3, seed: 18 + a });
  }
  // Quiet pitched-roof cottages along the left terrace
  for (let i = 0; i < 4; i++) {
    const gx = sx(fakeAc, 0.04 + i * 0.058);
    const gw = box.w * 0.046;
    const gh = box.h * (0.07 + (i % 2) * 0.022);
    const gy = headY - gh + 4 - i * 3;
    const peakY = gy - gw * 0.42;
    charcoalRect(ctx, {
      x: gx,
      y: gy,
      w: gw,
      h: gh,
      strokeColor: atm.inkRgba(0.28),
      width: 1.1,
      jitter: 1.0,
      seed: 30 + i,
    });
    // Pitched charcoal gable roof + chimney smoke curl
    charcoalLine(ctx, gx - 3, gy, gx + gw * 0.5, peakY, { color: atm.inkRgba(0.34), width: 1.35, seed: 60 + i });
    charcoalLine(ctx, gx + gw * 0.5, peakY, gx + gw + 3, gy, { color: atm.inkRgba(0.34), width: 1.35, seed: 70 + i });
    charcoalHatch(ctx, gx, gy, gw, gh, atm.inkHex, { spacing: 7, alpha: 0.08, seed: 30 + i });
    // Warm lit harbour window
    ctx.fillStyle = atm.washSecondaryRgba(0.38 + audio.mid * 0.22 + audio.breath * 0.08);
    ctx.fillRect(gx + gw * 0.34, gy + gh * 0.34, gw * 0.3, gh * 0.26);
    if (i === 1 || i === 3) {
      drawSteamCurls(fakeAc, (gx + gw * 0.72) / box.w, peakY / box.h, 1, 0.55);
    }
  }

  // Hand-drawn Saltmere Head Lighthouse silhouette on the right bluff
  const lx = sx(fakeAc, 0.86);
  const ly = sy(fakeAc, 0.68);
  const lh = box.h * 0.36;
  charcoalLine(ctx, sx(fakeAc, 0.72), ly + 10, sx(fakeAc, 0.99), ly - 4, {
    color: atm.inkRgba(0.28),
    width: 1.5,
    jitter: 1.6,
    seed: 40,
    curve: -10,
  });
  charcoalLine(ctx, lx - 15, ly, lx - 8, ly - lh, { color: atm.inkRgba(0.38), width: 1.6, jitter: 1.1, seed: 41 });
  charcoalLine(ctx, lx + 15, ly, lx + 8, ly - lh, { color: atm.inkRgba(0.38), width: 1.6, jitter: 1.1, seed: 42 });
  charcoalHatch(ctx, lx - 11, ly - lh * 0.85, 22, lh * 0.85, atm.inkHex, { spacing: 9, alpha: 0.07, seed: 45 });
  charcoalLine(ctx, lx - 13, ly - lh, lx + 13, ly - lh, { color: atm.inkRgba(0.42), width: 1.5, jitter: 0.8, seed: 43 });
  charcoalCircle(ctx, lx, ly - lh - 10, 8.5 + audio.bass * 1.8, {
    smudgeColor: atm.washSecondaryRgba(0.32 + audio.mid * 0.22),
    strokeColor: atm.inkRgba(0.4),
    width: 1.25,
    seed: 44,
  });
  // Gentle sweeping harbour lantern fan
  const beamAngle = Math.PI + Math.sin(time * 0.28 * motion) * 0.16 + (pointerY - 0.5) * 0.2;
  const beamLen = box.w * 0.62;
  ctx.save();
  const grad = ctx.createRadialGradient(lx, ly - lh - 10, 4, lx, ly - lh - 10, beamLen);
  grad.addColorStop(0, atm.washSecondaryRgba(0.28 + audio.mid * 0.14));
  grad.addColorStop(0.55, atm.washPrimaryRgba(0.07));
  grad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(lx, ly - lh - 10);
  ctx.arc(lx, ly - lh - 10, beamLen, beamAngle - 0.18, beamAngle + 0.18);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Harbour tide & drifting gulls
  drawHarbourHorizon(fakeAc, 0.74, true, 0.95);
}

/**
 * Handcrafted charcoal sketchbook backdrops & animated ambient props for all 19 scenes.
 * Registered by MechanicId so renderer code never branches on scene id strings.
 */
export const SCENE_ART_REGISTRY: Readonly<Record<MechanicId, SceneArtDecorator>> = {
  /** 1. Booked Floor — The Harbour Diner: swinging brass pendant lamps, coffee urn steam, exposed joists & sea fog */
  booked_floor(ac) {
    const { ctx, box, atm, audio, time, reducedMotion } = ac;
    const motion = reducedMotion ? 0.1 : 1;
    // Diner wainscot panelling & tall rain-misted window along top wall
    charcoalLine(ctx, sx(ac, 0.06), sy(ac, 0.17), sx(ac, 0.94), sy(ac, 0.17), {
      color: atm.inkRgba(0.28),
      width: 1.3,
      seed: 101,
    });
    // Left counter & steaming brass coffee urn
    const urnX = sx(ac, 0.075);
    const urnY = sy(ac, 0.24);
    charcoalRect(ctx, {
      x: urnX - 10,
      y: urnY,
      w: 20,
      h: 26,
      strokeColor: atm.inkRgba(0.45),
      width: 1.2,
      seed: 102,
    });
    charcoalHatch(ctx, urnX - 10, urnY, 20, 26, atm.inkHex, { spacing: 5, alpha: 0.12, seed: 102 });
    drawSteamCurls(ac, 0.075, 0.23, 3, 0.95);

    // Three swinging brass diner pendant lamps along the ceiling casting audio-reactive warm pools
    for (let i = 0; i < 3; i++) {
      const lx = 0.25 + i * 0.25;
      const sway = Math.sin(time * 0.95 * motion + i * 1.3) * (3 + audio.bass * 6) * motion;
      const px = sx(ac, lx) + sway;
      const py = sy(ac, 0.09);
      charcoalLine(ctx, sx(ac, lx), box.y + 4, px, py, { color: atm.inkRgba(0.38), width: 1.1, seed: 110 + i });
      charcoalLine(ctx, px - 12, py + 7, px + 12, py + 7, { color: atm.inkRgba(0.55), width: 1.7, seed: 115 + i });
      drawWindowLampGlow(ac, lx + sway / Math.max(1, box.w), 0.12, 0.14, 0.85);
    }

    // Subtle timber floor-joist perspective lines & coastal tide mist beneath the reservation grid
    for (let j = 0; j < 5; j++) {
      const jy = sy(ac, 0.21 + j * 0.17);
      charcoalLine(ctx, sx(ac, 0.11), jy, sx(ac, 0.89), jy, {
        color: atm.inkRgba(0.11),
        width: 0.9,
        dashed: true,
        seed: 120 + j,
        dryBrush: false,
      });
    }
    // Exposed sea-pilings & harbour tide line beneath the floorboards
    drawHarbourHorizon(ac, 0.88, false, 0.65);
  },

  /** 2. Split Shift — Clerk's counter ledger lamp & steaming iron boiler pipes */
  split_shift(ac) {
    const { ctx, atm, audio } = ac;
    drawWindowLampGlow(ac, 0.26, 0.26, 0.2, 0.8);
    drawWindowLampGlow(ac, 0.74, 0.26, 0.18, 0.65);
    // Overhead boiler iron pipes on right side
    for (let i = 0; i < 3; i++) {
      const py = sy(ac, 0.1 + i * 0.03);
      charcoalLine(ctx, sx(ac, 0.56), py, sx(ac, 0.92), py, {
        color: atm.inkRgba(0.32),
        width: 1.6 - i * 0.25,
        seed: 201 + i,
      });
    }
    drawSteamCurls(ac, 0.82, 0.34, 3, 1.0 + audio.bass * 0.4);
    // Brass desk bell on left counter
    charcoalCircle(ctx, sx(ac, 0.16), sy(ac, 0.34), 8, { strokeColor: atm.inkRgba(0.42), width: 1.2, seed: 210 });
  },

  /** 3. Drifting Stop — Harbour Road lampposts, drizzle slant & swaying hydrangea blooms */
  drifting_stop(ac) {
    const { ctx, atm, audio, time, reducedMotion } = ac;
    const motion = reducedMotion ? 0.1 : 1;
    // Two Victorian Harbour Road lampposts
    for (const lx of [0.16, 0.88]) {
      charcoalLine(ctx, sx(ac, lx), sy(ac, 0.62), sx(ac, lx), sy(ac, 0.18), {
        color: atm.inkRgba(0.38),
        width: 1.8,
        seed: Math.round(lx * 100),
      });
      charcoalCircle(ctx, sx(ac, lx), sy(ac, 0.17), 7, { strokeColor: atm.inkRgba(0.48), width: 1.2, seed: 302 });
      drawWindowLampGlow(ac, lx, 0.17, 0.17, 0.8);
    }
    // Hand-sketched hydrangea bush puffs swaying in Mrs. Hale's garden
    for (let i = 0; i < 5; i++) {
      const sway = Math.sin(time * 1.1 * motion + i * 1.2) * (2.5 + audio.bass * 3) * motion;
      charcoalCircle(ctx, sx(ac, 0.68 + i * 0.045) + sway, sy(ac, 0.56 - (i % 2) * 0.06), 11 + (i % 3) * 3, {
        strokeColor: atm.inkRgba(0.32),
        width: 1.1,
        seed: 310 + i,
      });
    }
    drawHarbourHorizon(ac, 0.82, false, 0.55);
  },

  /** 4. Choir of Machines — Overhead printworks pulleys, iron drive belts & floating proof sheets */
  choir_of_machines(ac) {
    const { ctx, atm, audio, time, reducedMotion } = ac;
    const motion = reducedMotion ? 0.08 : 1;
    charcoalLine(ctx, sx(ac, 0.08), sy(ac, 0.11), sx(ac, 0.92), sy(ac, 0.11), {
      color: atm.inkRgba(0.34),
      width: 1.8,
      seed: 401,
    });
    for (let i = 0; i < 4; i++) {
      const cx = sx(ac, 0.215 + i * 0.18);
      const cy = sy(ac, 0.11);
      const r = 11 + audio.bass * 2.5 * motion;
      charcoalCircle(ctx, cx, cy, r, { strokeColor: atm.inkRgba(0.4), width: 1.2, seed: 410 + i });
      const a = time * (1.6 + i * 0.25) * motion;
      charcoalLine(ctx, cx - Math.cos(a) * r, cy - Math.sin(a) * r, cx + Math.cos(a) * r, cy + Math.sin(a) * r, {
        color: atm.inkRgba(0.32),
        width: 1.0,
        seed: 420 + i,
        dryBrush: false,
      });
    }
  },

  /** 5. Misheard Street — Salt Terrace slate roof gables, chimneys & sea-mist */
  misheard_street(ac) {
    const { ctx, atm } = ac;
    for (let i = 0; i < 3; i++) {
      const gx = sx(ac, 0.18 + i * 0.25);
      const gw = ac.box.w * 0.18;
      const topY = sy(ac, 0.65);
      // Pitched slate gable above each terrace facade
      charcoalLine(ctx, gx - 6, topY, gx + gw * 0.5, topY - 26, { color: atm.inkRgba(0.45), width: 1.5, seed: 501 + i });
      charcoalLine(ctx, gx + gw * 0.5, topY - 26, gx + gw + 6, topY, { color: atm.inkRgba(0.45), width: 1.5, seed: 505 + i });
      drawSteamCurls(ac, 0.23 + i * 0.25, 0.59, 2, 0.75);
      drawWindowLampGlow(ac, 0.27 + i * 0.25, 0.74, 0.12, 0.6);
    }
  },

  /** 6. Wrong Lyric Weather — Terrace chimney pots & diagonal charcoal rain clouds */
  wrong_lyric_weather(ac) {
    const { ctx, atm, audio, time, reducedMotion } = ac;
    const motion = reducedMotion ? 0.08 : 1;
    for (let i = 0; i < 5; i++) {
      const cx = sx(ac, 0.16 + i * 0.17) + Math.sin(time * 0.4 * motion + i) * 8 * motion;
      const cy = sy(ac, 0.09 + (i % 2) * 0.03);
      charcoalSmudge(ctx, cx, cy, 46 + audio.bass * 18, atm.inkRgba(0.11), atm.washPrimaryRgba(0.05));
    }
    // Cellar iron grate bars along bottom gutter
    for (let b = 0; b < 7; b++) {
      const bx = sx(ac, 0.62 + b * 0.03);
      charcoalLine(ctx, bx, sy(ac, 0.78), bx, sy(ac, 0.9), { color: atm.inkRgba(0.28), width: 1.2, seed: 610 + b, dryBrush: false });
    }
  },

  /** 7. Peeled Number — Georgian Salt Terrace doorways, glowing fanlight transoms, stone lintels & screw dimples */
  peeled_number(ac) {
    const { ctx, box, atm, audio } = ac;
    // Continuous Georgian terrace cornice & stonework header
    charcoalLine(ctx, sx(ac, 0.06), sy(ac, 0.12), sx(ac, 0.94), sy(ac, 0.12), {
      color: atm.inkRgba(0.42),
      width: 2.0,
      seed: 701,
    });
    charcoalLine(ctx, sx(ac, 0.06), sy(ac, 0.145), sx(ac, 0.94), sy(ac, 0.145), {
      color: atm.inkRgba(0.22),
      width: 1.0,
      seed: 702,
    });
    // Stone pavement step line
    charcoalLine(ctx, sx(ac, 0.05), sy(ac, 0.87), sx(ac, 0.95), sy(ac, 0.87), {
      color: atm.inkRgba(0.45),
      width: 1.8,
      seed: 703,
    });
    charcoalHatch(ctx, sx(ac, 0.05), sy(ac, 0.87), box.w * 0.9, box.h * 0.06, atm.inkHex, {
      spacing: 10,
      alpha: 0.09,
      angleDeg: -14,
      seed: 704,
    });

    for (let i = 0; i < 3; i++) {
      const dx = sx(ac, 0.1 + i * 0.27);
      const dw = box.w * 0.24;
      const cx = dx + dw * 0.5;
      const topY = sy(ac, 0.22);
      // Semicircular Georgian fanlight transom arch above each door
      ctx.save();
      ctx.strokeStyle = atm.inkRgba(0.46);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(cx, topY, dw * 0.38, Math.PI, 0);
      ctx.stroke();
      // Fanlight muntin spokes
      for (let s = 1; s <= 3; s++) {
        const a = Math.PI + (s / 4) * Math.PI;
        ctx.beginPath();
        ctx.moveTo(cx, topY);
        ctx.lineTo(cx + Math.cos(a) * dw * 0.38, topY + Math.sin(a) * dw * 0.38);
        ctx.stroke();
      }
      ctx.restore();
      // Warm interior hall glow shining through fanlight, shimmering with audio mid
      drawWindowLampGlow(ac, 0.22 + i * 0.27, 0.2, 0.13, i === 0 ? 1.0 : 0.72);
      // Brass letterbox slot & tiny peeled-number screw dimples
      const slotY = sy(ac, 0.58);
      charcoalRect(ctx, {
        x: cx - 18,
        y: slotY,
        w: 36,
        h: 7,
        strokeColor: atm.inkRgba(0.38),
        width: 1.0,
        seed: 720 + i,
      });
      // Cast-iron porch lantern bracket beside Solis door
      if (i === 0) {
        charcoalCircle(ctx, dx - 10, sy(ac, 0.32), 6 + audio.mid * 1.4, {
          strokeColor: atm.inkRgba(0.48),
          width: 1.2,
          seed: 730,
        });
      }
    }
  },

  /** 8. One Digit — Victorian cast-iron postbox register, puffing bakery chimney, chalk cliff strata & heaving surf */
  one_digit(ac) {
    const { ctx, box, atm, audio, time, reducedMotion } = ac;
    const motion = reducedMotion ? 0.1 : 1;
    // Victorian postbox register bezel around the 4 tumblers
    charcoalRect(ctx, {
      x: sx(ac, 0.14),
      y: sy(ac, 0.13),
      w: box.w * 0.72,
      h: box.h * 0.33,
      strokeColor: atm.inkRgba(0.34),
      width: 1.4,
      seed: 801,
      doublePass: true,
    });
    // Left warm brick Bakery gable + chimney puffing animated woodsmoke curls
    const bx = sx(ac, 0.09);
    const by = sy(ac, 0.48);
    charcoalRect(ctx, { x: bx, y: by, w: box.w * 0.11, h: box.h * 0.2, strokeColor: atm.inkRgba(0.42), width: 1.3, seed: 802 });
    charcoalHatch(ctx, bx, by, box.w * 0.11, box.h * 0.2, atm.inkHex, { spacing: 7, alpha: 0.1, seed: 803 });
    charcoalRect(ctx, { x: bx + 8, y: by - 22, w: 12, h: 22, strokeColor: atm.inkRgba(0.46), width: 1.2, seed: 804 });
    drawSteamCurls(ac, 0.11, 0.44, 3, 1.05);
    drawWindowLampGlow(ac, 0.14, 0.56, 0.15, 0.9);

    // Chalk cliff strata hatching under the terrace
    charcoalHatch(ctx, sx(ac, 0.08), sy(ac, 0.72), box.w * 0.62, box.h * 0.14, atm.inkHex, {
      spacing: 9,
      alpha: 0.12,
      angleDeg: -18,
      cross: true,
      seed: 808,
    });
    // Jagged cliff edge & bass-reactive foaming surf waves on the right tide drop
    charcoalLine(ctx, sx(ac, 0.71), sy(ac, 0.68), sx(ac, 0.73), sy(ac, 0.9), {
      color: atm.inkRgba(0.55),
      width: 2.0,
      jitter: 2.5,
      seed: 810,
    });
    for (let w = 0; w < 3; w++) {
      const wy = sy(ac, 0.78 + w * 0.045) + Math.sin(time * 1.8 * motion + w * 1.4) * (2.5 + audio.bass * 5.5) * motion;
      charcoalLine(ctx, sx(ac, 0.73), wy, sx(ac, 0.93), wy - 2, {
        color: atm.inkRgba(0.4 - w * 0.08),
        width: 1.3,
        curve: -6 - audio.bass * 5,
        seed: 820 + w,
      });
    }
  },

  /** 9. The Missing Stair — Narrow No. 14 hallway, turned wooden banister, wall sconce, attic rafters & chart boxes */
  missing_stair(ac) {
    const { ctx, box, atm } = ac;
    // Striped hallway wallpaper vertical pencil lines
    for (let i = 0; i < 9; i++) {
      const wx = sx(ac, 0.1 + i * 0.1);
      charcoalLine(ctx, wx, sy(ac, 0.08), wx, sy(ac, 0.72), {
        color: atm.inkRgba(0.08),
        width: 0.85,
        seed: 900 + i,
        dryBrush: false,
      });
    }
    // Framed family portrait silhouette hanging on hallway wall
    charcoalRect(ctx, { x: sx(ac, 0.2), y: sy(ac, 0.16), w: box.w * 0.09, h: box.h * 0.17, strokeColor: atm.inkRgba(0.36), width: 1.2, seed: 910 });
    charcoalCircle(ctx, sx(ac, 0.245), sy(ac, 0.23), 9, { strokeColor: atm.inkRgba(0.32), width: 1.0, seed: 911 });
    // Glowing brass hallway wall sconce
    drawWindowLampGlow(ac, 0.78, 0.2, 0.18, 0.85);
    charcoalCircle(ctx, sx(ac, 0.78), sy(ac, 0.2), 7, { strokeColor: atm.inkRgba(0.45), width: 1.2, seed: 912 });

    // Sloping wooden banister handrail & turned spindles parallel to the 7 stairs
    charcoalLine(ctx, sx(ac, 0.14), sy(ac, 0.56), sx(ac, 0.84), sy(ac, 0.08), {
      color: atm.inkRgba(0.5),
      width: 2.2,
      seed: 915,
    });
    for (let s = 0; s < 7; s++) {
      if (s === 3) continue; // Missing spindle over step 4!
      const px = sx(ac, 0.19 + s * 0.1);
      const topY = sy(ac, 0.54 - s * 0.075);
      const botY = sy(ac, 0.72 - s * 0.08);
      charcoalLine(ctx, px, topY, px, botY, { color: atm.inkRgba(0.32), width: 1.1, seed: 920 + s, dryBrush: false });
    }
    // Exposed attic rafters & Father's stacked chart boxes beneath Step 4
    charcoalHatch(ctx, sx(ac, 0.36), sy(ac, 0.72), box.w * 0.3, box.h * 0.18, atm.inkHex, {
      spacing: 7,
      alpha: 0.12,
      angleDeg: 34,
      seed: 930,
    });
    charcoalLine(ctx, sx(ac, 0.36), sy(ac, 0.76), sx(ac, 0.51), sy(ac, 0.7), { color: atm.inkRgba(0.36), width: 1.3, seed: 931 });
    charcoalLine(ctx, sx(ac, 0.51), sy(ac, 0.7), sx(ac, 0.66), sy(ac, 0.76), { color: atm.inkRgba(0.36), width: 1.3, seed: 932 });
  },

  /** 10. Switchboard City — Mahogany exchange housing, frosted window mullions & audio spark rings */
  switchboard_city(ac) {
    const { ctx, box, atm, audio } = ac;
    // Frosted window mullions over the outside street pane
    charcoalLine(ctx, sx(ac, 0.74), sy(ac, 0.16), sx(ac, 0.74), sy(ac, 0.84), { color: atm.inkRgba(0.24), width: 1.3, seed: 1001 });
    charcoalLine(ctx, sx(ac, 0.56), sy(ac, 0.5), sx(ac, 0.92), sy(ac, 0.5), { color: atm.inkRgba(0.24), width: 1.3, seed: 1002 });
    // Brass indicator lamps above top jacks flickering gently on high/transient
    for (let i = 0; i < 4; i++) {
      const lx = 0.14 + i * 0.1;
      drawWindowLampGlow(ac, lx, 0.22, 0.05 + audio.high * 0.03, 0.7);
      charcoalCircle(ctx, sx(ac, lx), sy(ac, 0.22), 4.5, { strokeColor: atm.inkRgba(0.42), width: 1.0, seed: 1010 + i });
    }
    if (audio.transient > 0.14) {
      const spX = sx(ac, 0.29);
      const spY = sy(ac, 0.49);
      charcoalCircle(ctx, spX, spY, 16 + audio.transient * Math.min(box.w, box.h) * 0.09, {
        strokeColor: atm.accentRgba(audio.transient * 0.65),
        width: 1.2,
        dashed: true,
        seed: 1020,
      });
    }
  },

  /** 11. You Are the Smell — Flowing charcoal wind streamlines & cozy glowing scullery window */
  you_are_the_smell(ac) {
    const { ctx, atm, audio, time, reducedMotion } = ac;
    const motion = reducedMotion ? 0.08 : 1;
    for (let i = 0; i < 5; i++) {
      const y = sy(ac, 0.22 + i * 0.14);
      const drift = ((time * 32 * motion + i * 70) % ac.box.w) * 0.12;
      charcoalLine(ctx, sx(ac, 0.08) + drift, y, sx(ac, 0.68) + drift * 0.4, y + Math.sin(time + i) * 8 * motion, {
        color: atm.inkRgba(0.14 + audio.mid * 0.08),
        width: 1.0,
        curve: -10 + (i % 2) * 20,
        seed: 1100 + i,
      });
    }
    drawWindowLampGlow(ac, 0.85, 0.54, 0.22, 1.0);
    drawSteamCurls(ac, 0.85, 0.45, 3, 0.9);
  },

  /** 12. Ink Ground — Municipal archive vault arches & delicate fluttering margin-moth wings */
  ink_ground(ac) {
    const { ctx, box, atm } = ac;
    // Soft stone archive vault ribs framing the top
    for (let i = 0; i < 3; i++) {
      const ax = sx(ac, 0.23 + i * 0.27);
      ctx.save();
      ctx.strokeStyle = atm.inkRgba(0.16);
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(ax, sy(ac, 0.2), box.w * 0.14, Math.PI, 0);
      ctx.stroke();
      ctx.restore();
    }
    drawWindowLampGlow(ac, 0.78, 0.45, 0.16, 0.8);
  },

  /** 13. Symmetry Thief — Stone quay pilings & harbour lamp glow mirrored across slack water */
  symmetry_thief(ac) {
    const { ctx, atm, audio } = ac;
    drawWindowLampGlow(ac, 0.26, 0.28, 0.14, 0.75);
    // Quay bollards & vertical harbour water reflection lines
    for (const px of [0.14, 0.38, 0.62, 0.86]) {
      charcoalLine(ctx, sx(ac, px), sy(ac, 0.44), sx(ac, px), sy(ac, 0.5), { color: atm.inkRgba(0.5), width: 2.2, seed: Math.round(px * 100) });
      charcoalLine(ctx, sx(ac, px), sy(ac, 0.52), sx(ac, px), sy(ac, 0.64 + audio.bass * 0.04), {
        color: atm.inkRgba(0.18),
        width: 1.4,
        dashed: true,
        seed: Math.round(px * 100) + 50,
      });
    }
  },

  /** 14. Salt and Silence — Moonlit salt-flat horizon, crescent moon & Old Calum's hanging lantern */
  salt_and_silence(ac) {
    const { ctx, atm } = ac;
    // Crescent moon in pale charcoal
    const mx = sx(ac, 0.22);
    const my = sy(ac, 0.2);
    charcoalCircle(ctx, mx, my, 18, { strokeColor: atm.inkRgba(0.32), width: 1.3, seed: 1401 });
    drawWindowLampGlow(ac, 0.22, 0.2, 0.14, 0.5);
    // Warm glow around Calum's boathouse lantern on the right
    drawWindowLampGlow(ac, 0.88, 0.44, 0.24, 1.0);
    drawHarbourHorizon(ac, 0.62, true, 0.6);
  },

  /** 15. Echo Cartographer — Chalk sea-cave stalactite arches & faint harmonic contour echoes */
  echo_cartographer(ac) {
    const { ctx, box, atm, audio } = ac;
    // Hand-sketched sea-cave chalk vault stalactites along ceiling
    for (let i = 0; i < 8; i++) {
      const tx = sx(ac, 0.12 + i * 0.11);
      const len = 18 + (i % 3) * 14;
      charcoalLine(ctx, tx - 7, sy(ac, 0.16), tx, sy(ac, 0.16) + len, { color: atm.inkRgba(0.32), width: 1.2, seed: 1500 + i });
      charcoalLine(ctx, tx, sy(ac, 0.16) + len, tx + 7, sy(ac, 0.16), { color: atm.inkRgba(0.32), width: 1.2, seed: 1510 + i });
    }
    // Audio-reactive faint chalk sonar contour ring radiating from focus
    const [fx, fy] = ac.snapshot.bloomFocus;
    if (audio.high > 0.1 || audio.transient > 0.08) {
      const rad = (0.09 + audio.high * 0.22 + audio.transient * 0.15) * Math.min(box.w, box.h);
      charcoalCircle(ctx, sx(ac, fx), sy(ac, fy), rad, {
        strokeColor: atm.accentRgba(0.18 + audio.transient * 0.38),
        width: 1.1,
        dashed: true,
        seed: 1525,
      });
    }
  },

  /** 16. Tide Ledger — Open double-entry oilcloth folio, brass inkwell & nib pen, creosote slipway waves */
  tide_ledger(ac) {
    const { ctx, box, atm, audio, time, reducedMotion } = ac;
    const motion = reducedMotion ? 0.1 : 1;
    // Open double-entry ledger page frame & vertical spine crease
    charcoalRect(ctx, {
      x: sx(ac, 0.08),
      y: sy(ac, 0.09),
      w: box.w * 0.84,
      h: box.h * 0.65,
      strokeColor: atm.inkRgba(0.32),
      width: 1.35,
      seed: 1601,
      doublePass: true,
    });
    charcoalLine(ctx, sx(ac, 0.5), sy(ac, 0.09), sx(ac, 0.5), sy(ac, 0.74), {
      color: atm.inkRgba(0.16),
      width: 1.2,
      dashed: true,
      seed: 1602,
    });
    // Brass inkwell & resting dip pen nib in top-right ledger corner
    const ix = sx(ac, 0.88);
    const iy = sy(ac, 0.14);
    charcoalCircle(ctx, ix, iy, 9, { strokeColor: atm.inkRgba(0.46), width: 1.3, seed: 1605 });
    charcoalLine(ctx, ix - 22, iy + 8, ix + 6, iy - 12, { color: atm.inkRgba(0.48), width: 1.6, seed: 1606 });

    // Creosote slipway pilings & bass-heaving harbour swell along bottom
    for (let p = 0; p < 6; p++) {
      const px = sx(ac, 0.14 + p * 0.145);
      charcoalLine(ctx, px, sy(ac, 0.75), px, sy(ac, 0.91), { color: atm.inkRgba(0.3), width: 2.2, seed: 1610 + p });
    }
    const waveY = sy(ac, 0.84) + Math.sin(time * 1.6 * motion) * (2.5 + audio.bass * 6.5) * motion;
    charcoalLine(ctx, sx(ac, 0.07), waveY, sx(ac, 0.93), waveY, {
      color: atm.inkRgba(0.42),
      width: 1.5,
      curve: Math.sin(time * 1.1 * motion) * (6 + audio.bass * 8),
      seed: 1620,
    });
  },

  /** 17. Unreliable Lighthouse — Stone lighthouse gallery, pulsing lantern halo & coastal sea swells */
  unreliable_lighthouse(ac) {
    const { ctx, box, atm, audio } = ac;
    // Expanding audio-reactive lighthouse lantern halo
    drawWindowLampGlow(ac, 0.5, 0.82, 0.24 + audio.bass * 0.09, 1.0);
    // Stone tower parapet & iron railing under the lantern
    const lx = sx(ac, 0.5);
    const ly = sy(ac, 0.82);
    charcoalLine(ctx, lx - 38, ly + 18, lx + 38, ly + 18, { color: atm.inkRgba(0.5), width: 2.0, seed: 1701 });
    charcoalLine(ctx, lx - 26, ly + 18, lx - 32, box.y + box.h - 4, { color: atm.inkRgba(0.42), width: 1.6, seed: 1702 });
    charcoalLine(ctx, lx + 26, ly + 18, lx + 32, box.y + box.h - 4, { color: atm.inkRgba(0.42), width: 1.6, seed: 1703 });
    charcoalHatch(ctx, lx - 28, ly + 18, 56, Math.max(8, box.y + box.h - ly - 22), atm.inkHex, {
      spacing: 6,
      alpha: 0.14,
      seed: 1704,
    });
    drawHarbourHorizon(ac, 0.62, true, 0.55);
  },

  /** 18. Borrowed Hours — Checkered oilcloth edge, rising tea steam from both mugs & watch bezel Roman ticks */
  borrowed_hours(ac) {
    const { ctx, box, atm, audio } = ac;
    // Warm overhead kitchen lamp pool
    drawWindowLampGlow(ac, 0.5, 0.48, 0.3, 0.95);
    // Checkered oilcloth hatching border along bottom of table
    charcoalHatch(ctx, sx(ac, 0.11), sy(ac, 0.74), box.w * 0.78, box.h * 0.055, atm.inkHex, {
      spacing: 9,
      alpha: 0.12,
      cross: true,
      seed: 1801,
    });
    // Rising tea steam from Mara's and Nora's mugs
    drawSteamCurls(ac, 0.26, 0.41, 3, 0.95);
    drawSteamCurls(ac, 0.74, 0.41, 3, 0.95);
    // 12 hand-inked pocket-watch bezel ticks around the central brass watch
    const wx = sx(ac, 0.5);
    const wy = sy(ac, 0.48);
    const wr = 0.13 * Math.min(box.w, box.h);
    for (let t = 0; t < 12; t++) {
      const a = (t / 12) * Math.PI * 2;
      const inner = wr * (t % 3 === 0 ? 0.78 : 0.86);
      charcoalLine(ctx, wx + Math.cos(a) * inner, wy + Math.sin(a) * inner, wx + Math.cos(a) * (wr - 2), wy + Math.sin(a) * (wr - 2), {
        color: atm.inkRgba(0.42 + audio.transient * 0.25),
        width: t % 3 === 0 ? 1.5 : 0.9,
        seed: 1810 + t,
        dryBrush: false,
      });
    }
  },

  /** 19. Local Gravity Garden — Flat slate rooftop parapet, distant dawn horizon & orbiting harmonic halos */
  local_gravity_garden(ac) {
    const { ctx, box, atm, audio } = ac;
    // Slate rooftop parapet wall along the bottom
    charcoalLine(ctx, sx(ac, 0.06), sy(ac, 0.88), sx(ac, 0.94), sy(ac, 0.88), { color: atm.inkRgba(0.42), width: 1.8, seed: 1901 });
    charcoalHatch(ctx, sx(ac, 0.06), sy(ac, 0.88), box.w * 0.88, box.h * 0.06, atm.inkHex, {
      spacing: 10,
      alpha: 0.11,
      angleDeg: -22,
      seed: 1902,
    });
    // Warm clay-lantern sun aura pulsing softly with bass & mid
    drawWindowLampGlow(ac, 0.5, 0.5, 0.28 + audio.bass * 0.08, 1.0);
    // Orbiting harmonic halos around every body in audioHints.orbits responding to high & mid!
    const orbits = ac.snapshot.audioHints?.orbits ?? [];
    const scale = Math.min(box.w, box.h);
    for (let i = 0; i < orbits.length; i++) {
      const b = orbits[i]!;
      const bx = sx(ac, 0.5 + Math.cos(b.angle) * b.radius);
      const by = sy(ac, 0.5 + Math.sin(b.angle) * b.radius);
      const haloR = (0.042 + audio.high * 0.028 + audio.transient * 0.02) * scale;
      charcoalCircle(ctx, bx, by, haloR, {
        strokeColor: atm.accentRgba(0.28 + audio.high * 0.45),
        width: 1.15,
        dashed: true,
        seed: 1920 + i,
      });
    }
    drawHarbourHorizon(ac, 0.84, true, 0.45);
  },
};
