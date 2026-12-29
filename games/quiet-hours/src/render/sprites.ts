import type { BlendedAtmosphere, GestureHintKind, NpcId } from "../content/index.ts";

export type MaraMood = "idle" | "walk" | "reach" | "celebrate" | "shy";

export interface MaraDrawOpts {
  readonly facing?: 1 | -1;
  readonly mood?: MaraMood;
  readonly walkPhase?: number;
  readonly lanternGlow?: number; // 0..1.5
  readonly reducedMotion?: boolean;
  readonly highContrast?: boolean;
  readonly splitBadge?: "voice" | "hands" | "none";
}

const WARM_GOLD = "rgba(232, 184, 102,";
const WARM_CREAM = "rgba(255, 244, 214,";
const SCARF_OCHRE = "#c48446";
const SHAWL_TERRA = "#b46c4f";

/** Gentle hand-inked oval helper with subtle charcoal line feel. */
function inkStroke(ctx: CanvasRenderingContext2D, color: string, width = 1.6): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke();
}

/**
 * Draws Mara — the small, likeable protagonist in a coastal coat and fluttering ochre scarf
 * carrying a warm brass lantern. Fully animated with breathing, blinking, squash/stretch,
 * stride cycle, reaching arm, happy hop, and reactive scarf sway.
 */
export function drawMara(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  t: number,
  atm: BlendedAtmosphere,
  opts: MaraDrawOpts = {},
): void {
  const facing = opts.facing ?? 1;
  const mood = opts.mood ?? "idle";
  const reduced = Boolean(opts.reducedMotion);
  const walkPhase = opts.walkPhase ?? t * 7.5;
  const glow = opts.lanternGlow ?? 1.0;

  const isWalk = mood === "walk";
  const isCelebrate = mood === "celebrate";
  const isReach = mood === "reach";
  const isShy = mood === "shy";

  const breathe = reduced ? 0 : Math.sin(t * 2.6) * 0.025;
  const hop =
    isCelebrate && !reduced
      ? Math.abs(Math.sin(t * 6.4)) * 11
      : isWalk && !reduced
        ? Math.abs(Math.sin(walkPhase)) * 4.5
        : 0;
  const squashY = isCelebrate && !reduced ? 1 + Math.sin(t * 12.8) * 0.05 : 1 + breathe;
  const squashX = 1 / Math.sqrt(Math.max(0.85, squashY));
  const lean = isWalk ? 0.08 : isReach ? 0.12 : isShy ? -0.06 : 0;

  ctx.save();
  ctx.translate(x, y);

  // Ground shadow directly under feet
  ctx.fillStyle = atm.inkRgba(0.16);
  ctx.beginPath();
  ctx.ellipse(0, 0, Math.max(8, 16 * scale * (1 - hop * 0.015)), 4.2 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.translate(0, -hop * scale);
  ctx.scale(facing * scale * squashX, scale * squashY);
  ctx.rotate(lean);

  // Animated stepping boots
  const stride = isWalk && !reduced ? Math.sin(walkPhase) * 6.5 : 0;
  ctx.fillStyle = atm.inkHex;
  ctx.beginPath();
  ctx.roundRect(-7 + stride * 0.8, -11, 5.5, 11, 2.5);
  ctx.roundRect(1.5 - stride * 0.8, -11, 5.5, 11, 2.5);
  ctx.fill();

  // Flowing scarf tail behind shoulders (breeze sway!)
  const scarfWave = reduced ? 0 : Math.sin(t * 3.8) * 4 + (isWalk ? 6 : 0);
  const scarfLift = isCelebrate ? -8 : 0;
  ctx.fillStyle = opts.splitBadge === "voice" ? atm.accentHex : SCARF_OCHRE;
  ctx.beginPath();
  ctx.moveTo(-4, -37);
  ctx.quadraticCurveTo(-18, -35 + scarfWave * 0.5 + scarfLift, -26 - Math.abs(scarfWave) * 0.4, -27 + scarfWave + scarfLift);
  ctx.lineTo(-22 - Math.abs(scarfWave) * 0.3, -22 + scarfWave + scarfLift);
  ctx.quadraticCurveTo(-14, -29 + scarfWave * 0.4, -2, -31);
  ctx.closePath();
  ctx.fill();
  inkStroke(ctx, atm.inkRgba(0.6), 1.1);

  // Warm coastal A-line coat body
  ctx.fillStyle = opts.splitBadge === "hands" ? atm.accentHex : atm.inkHex;
  ctx.beginPath();
  ctx.moveTo(-10, -35);
  ctx.quadraticCurveTo(-14, -18, -16, -9);
  ctx.quadraticCurveTo(0, -6.5, 16, -9);
  ctx.quadraticCurveTo(13, -19, 10, -35);
  ctx.closePath();
  ctx.fill();

  // Subtle coat lapel highlight / warm edge
  ctx.strokeStyle = atm.paperHex;
  ctx.globalAlpha = opts.highContrast ? 0.32 : 0.16;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, -33);
  ctx.lineTo(0, -9);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Coat brass buttons
  ctx.fillStyle = `${WARM_GOLD}0.85)`;
  ctx.beginPath();
  ctx.arc(2.5, -24, 1.35, 0, Math.PI * 2);
  ctx.arc(2.5, -17.5, 1.35, 0, Math.PI * 2);
  ctx.fill();

  // Scarf wrap around neck
  ctx.fillStyle = opts.splitBadge === "voice" ? atm.accentHex : SCARF_OCHRE;
  ctx.beginPath();
  ctx.roundRect(-10.5, -39.5, 21, 7.5, 3.8);
  ctx.fill();
  inkStroke(ctx, atm.inkRgba(0.65), 1.2);

  // Head & cozy hair silhouette
  ctx.fillStyle = "#f2e5d0";
  ctx.beginPath();
  ctx.arc(0, -49, 11.2, 0, Math.PI * 2);
  ctx.fill();
  inkStroke(ctx, atm.inkRgba(0.85), 1.5);

  // Dark bobbed hair & tiny coastal beanie cap
  ctx.fillStyle = atm.inkHex;
  ctx.beginPath();
  ctx.arc(-1, -51, 11.8, Math.PI * 0.85, Math.PI * 2.08);
  ctx.quadraticCurveTo(10, -47, 5.5, -49.5);
  ctx.quadraticCurveTo(-2, -52, -7.5, -45);
  ctx.quadraticCurveTo(-12.5, -42, -13, -46);
  ctx.closePath();
  ctx.fill();

  // Gentle beanie rim
  ctx.fillStyle = opts.splitBadge === "voice" ? "#5a7688" : SHAWL_TERRA;
  ctx.beginPath();
  ctx.roundRect(-11.8, -57.5, 22.8, 5.5, 3);
  ctx.fill();
  inkStroke(ctx, atm.inkRgba(0.7), 1.1);

  // Blinking expressive eyes
  const blink = !reduced && Math.sin(t * 0.9) > 0.975;
  ctx.fillStyle = atm.inkHex;
  if (isCelebrate) {
    // Happy curved smile-eyes!
    inkStroke(ctx, atm.inkHex, 1.5);
    ctx.beginPath();
    ctx.arc(1.5, -47.5, 2, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(7, -47.5, 2, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
  } else if (blink) {
    ctx.strokeStyle = atm.inkHex;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -47.5);
    ctx.lineTo(3.5, -47.5);
    ctx.moveTo(5.5, -47.5);
    ctx.lineTo(9, -47.5);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(1.8, -47.5, 1.45, 0, Math.PI * 2);
    ctx.arc(7.1, -47.5, 1.45, 0, Math.PI * 2);
    ctx.fill();
  }

  // Warm soft cheek blush
  ctx.fillStyle = "rgba(210, 128, 108, 0.36)";
  ctx.beginPath();
  ctx.ellipse(-1.2, -44.2, 2.4, 1.3, 0, 0, Math.PI * 2);
  ctx.ellipse(9.2, -44.2, 2.0, 1.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Front arm holding warm brass lantern
  const armAngle = isCelebrate ? -0.95 : isReach ? -0.45 : isShy ? 0.25 : 0.08 + (reduced ? 0 : Math.sin(t * 2.2) * 0.04);
  ctx.save();
  ctx.translate(7.5, -31);
  ctx.rotate(armAngle);
  ctx.strokeStyle = atm.inkHex;
  ctx.lineWidth = 4.2;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(13, 3);
  ctx.stroke();

  // Hanging swinging lantern
  const lx = 14;
  const ly = 5;
  const swing = reduced ? 0 : Math.sin(t * 3.1) * 0.14 + (isWalk ? Math.sin(walkPhase) * 0.18 : 0);
  ctx.translate(lx, ly);
  ctx.rotate(swing - armAngle * 0.8);

  if (glow > 0.05) {
    const pulse = reduced ? 1 : 0.92 + Math.sin(t * 4.2) * 0.08;
    const rad = 28 * glow * pulse;
    const halo = ctx.createRadialGradient(0, 10, 2, 0, 10, rad);
    halo.addColorStop(0, `${WARM_CREAM}${0.52 * Math.min(1, glow)})`);
    halo.addColorStop(0.35, `${WARM_GOLD}${0.34 * Math.min(1, glow)})`);
    halo.addColorStop(1, "rgba(232, 184, 102, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 10, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Lantern handle, cap, glass pane, base
  ctx.strokeStyle = atm.inkHex;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 2.5, 3.2, Math.PI, 0);
  ctx.stroke();

  ctx.fillStyle = `${WARM_CREAM}0.95)`;
  ctx.beginPath();
  ctx.roundRect(-4.5, 5, 9, 11, 2.5);
  ctx.fill();
  inkStroke(ctx, atm.inkRgba(0.88), 1.3);

  ctx.fillStyle = atm.inkHex;
  ctx.beginPath();
  ctx.roundRect(-5.8, 3.5, 11.6, 2.6, 1.2);
  ctx.roundRect(-5.2, 15.2, 10.4, 2.4, 1.1);
  ctx.fill();

  ctx.fillStyle = `${WARM_GOLD}0.95)`;
  ctx.beginPath();
  ctx.arc(0, 10.8, 2.1, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
  ctx.restore();
}

/**
 * Draws relatable coastal townsfolk silhouettes with distinct props & responsive animation.
 */
export function drawTownsfolk(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  kind: NpcId,
  t: number,
  atm: BlendedAtmosphere,
  opts: { facing?: 1 | -1; react?: "idle" | "wave" | "notice" | "holdMug"; reducedMotion?: boolean } = {},
): void {
  const facing = opts.facing ?? -1;
  const reduced = Boolean(opts.reducedMotion);
  const react = opts.react ?? "idle";
  const bob = reduced ? 0 : Math.sin(t * 2.1 + kind.length) * 1.4;
  const tilt = react === "notice" ? -0.14 : react === "wave" ? Math.sin(t * 5) * 0.04 : 0;

  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = atm.inkRgba(0.14);
  ctx.beginPath();
  ctx.ellipse(0, 0, 15 * scale, 4 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.translate(0, bob * scale);
  ctx.scale(facing * scale, scale);
  ctx.rotate(tilt);

  // Legs
  ctx.fillStyle = atm.inkRgba(0.84);
  ctx.fillRect(-6, -12, 4.5, 12);
  ctx.fillRect(1.5, -12, 4.5, 12);

  // Distinctive garment colour
  const coatColor =
    kind === "nora"
      ? "#6b5a55"
      : kind === "tomas"
        ? "#48565f"
        : kind === "hale"
          ? "#58665e"
          : kind === "calum"
            ? "#3c4b58"
            : "#535863";

  ctx.fillStyle = coatColor;
  ctx.beginPath();
  ctx.moveTo(-11, -39);
  ctx.quadraticCurveTo(-15, -21, -15, -10);
  ctx.lineTo(15, -10);
  ctx.quadraticCurveTo(15, -22, 11, -39);
  ctx.closePath();
  ctx.fill();
  inkStroke(ctx, atm.inkRgba(0.6), 1.3);

  // Iconic accessory per character
  if (kind === "nora") {
    ctx.fillStyle = SHAWL_TERRA;
    ctx.beginPath();
    ctx.moveTo(-12, -39);
    ctx.quadraticCurveTo(0, -29, 12, -39);
    ctx.quadraticCurveTo(0, -44, -12, -39);
    ctx.closePath();
    ctx.fill();
  } else if (kind === "tomas") {
    ctx.fillStyle = "#efe8da";
    ctx.fillRect(-9, -28, 18, 18);
    inkStroke(ctx, atm.inkRgba(0.45), 1);
  } else if (kind === "calum") {
    ctx.fillStyle = "#b88d47";
    ctx.beginPath();
    ctx.roundRect(-11.5, -40, 23, 5.5, 2.5);
    ctx.fill();
  }

  // Head
  ctx.fillStyle = "#ead9c2";
  ctx.beginPath();
  ctx.arc(0, -50, 10.6, 0, Math.PI * 2);
  ctx.fill();
  inkStroke(ctx, atm.inkRgba(0.78), 1.4);

  // Hair / hat
  ctx.fillStyle = atm.inkHex;
  if (kind === "hale") {
    // Wide sun/rain hat
    ctx.beginPath();
    ctx.ellipse(0, -57, 17, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, -57, 9, Math.PI, 0);
    ctx.fill();
  } else if (kind === "hector" || kind === "calum") {
    // Flat cap / beanie
    ctx.fillStyle = kind === "calum" ? "#8b5e42" : atm.inkHex;
    ctx.beginPath();
    ctx.arc(0, -53, 11.2, Math.PI, 0);
    ctx.fill();
    if (kind === "hector") ctx.fillRect(0, -54, 14, 3);
  } else {
    ctx.beginPath();
    ctx.arc(-1, -52, 11.2, Math.PI * 0.85, Math.PI * 2.08);
    ctx.fill();
  }

  // Eyes
  ctx.fillStyle = atm.inkHex;
  ctx.beginPath();
  ctx.arc(2.2, -49, 1.3, 0, Math.PI * 2);
  ctx.arc(7, -49, 1.3, 0, Math.PI * 2);
  ctx.fill();

  // Wave / notice / hold mug arm
  if (react === "wave" || react === "notice") {
    const waveRot = react === "wave" && !reduced ? -1.1 + Math.sin(t * 7) * 0.25 : -0.75;
    ctx.save();
    ctx.translate(9, -34);
    ctx.rotate(waveRot);
    ctx.strokeStyle = coatColor;
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(14, 0);
    ctx.stroke();
    ctx.restore();
  } else if (react === "holdMug") {
    ctx.fillStyle = "#f4ede0";
    ctx.beginPath();
    ctx.roundRect(10, -34, 7, 7.5, 1.5);
    ctx.fill();
    inkStroke(ctx, atm.inkRgba(0.75), 1.1);
  }

  ctx.restore();
}

/** Sleepy coastal tabby cat with twitching ears, wagging tail, and blinking eyes. */
export function drawHarbourCat(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  t: number,
  atm: BlendedAtmosphere,
  reducedMotion = false,
): void {
  const breathe = reducedMotion ? 0 : Math.sin(t * 2.4) * 1.1;
  const tailWag = reducedMotion ? 0 : Math.sin(t * 2.8) * 6;
  const earTwitch = !reducedMotion && Math.sin(t * 1.7) > 0.94 ? -2.2 : 0;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Soft shadow
  ctx.fillStyle = atm.inkRgba(0.14);
  ctx.beginPath();
  ctx.ellipse(0, 1, 14, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Swaying curved tail
  ctx.strokeStyle = atm.inkHex;
  ctx.lineWidth = 3.6;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-9, -4);
  ctx.quadraticCurveTo(-20, -10 + tailWag * 0.6, -18, -22 + tailWag);
  ctx.stroke();

  // Body
  ctx.fillStyle = atm.inkHex;
  ctx.beginPath();
  ctx.ellipse(0, -8 - breathe * 0.4, 11, 9 + breathe * 0.4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Head
  ctx.beginPath();
  ctx.arc(8, -17, 7.2, 0, Math.PI * 2);
  ctx.fill();

  // Ears
  ctx.beginPath();
  ctx.moveTo(3, -21);
  ctx.lineTo(2, -29 + earTwitch);
  ctx.lineTo(7, -23.5);
  ctx.moveTo(9, -23.5);
  ctx.lineTo(13, -29);
  ctx.lineTo(13.5, -20.5);
  ctx.fill();

  // Warm blinking eyes
  const blink = !reducedMotion && Math.sin(t * 0.75 + 1.2) > 0.95;
  ctx.fillStyle = `${WARM_GOLD}0.9)`;
  if (!blink) {
    ctx.beginPath();
    ctx.arc(6.5, -17.5, 1.15, 0, Math.PI * 2);
    ctx.arc(10.8, -17.5, 1.15, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Friendly trotting wet coastal dog with wagging tail & floppy ears. */
export function drawWetDog(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  t: number,
  atm: BlendedAtmosphere,
  reducedMotion = false,
): void {
  const trot = reducedMotion ? 0 : Math.sin(t * 8) * 4;
  const wag = reducedMotion ? 0 : Math.sin(t * 11) * 5;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  ctx.fillStyle = atm.inkRgba(0.14);
  ctx.beginPath();
  ctx.ellipse(0, 1, 18, 3.6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Legs
  ctx.strokeStyle = "#6c5746";
  ctx.lineWidth = 3.5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-10, -8);
  ctx.lineTo(-10 + trot, 0);
  ctx.moveTo(9, -8);
  ctx.lineTo(9 - trot, 0);
  ctx.stroke();

  // Tail
  ctx.beginPath();
  ctx.moveTo(-13, -13);
  ctx.quadraticCurveTo(-22, -20 + wag, -20, -26 + wag);
  ctx.stroke();

  // Body
  ctx.fillStyle = "#7a6350";
  ctx.beginPath();
  ctx.ellipse(0, -13, 14, 7.5, 0, 0, Math.PI * 2);
  ctx.fill();
  inkStroke(ctx, atm.inkRgba(0.65), 1.1);

  // Head & floppy ear
  ctx.beginPath();
  ctx.arc(13, -20, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(18.5, -19, 4.2, 2.8, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#4d3c30";
  ctx.beginPath();
  ctx.ellipse(10, -19, 2.8, 6.2, 0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = atm.inkHex;
  ctx.beginPath();
  ctx.arc(21.5, -20, 1.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Cozy porcelain tea cup with rising sine-wave steam wisps. */
export function drawTeaCup(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  t: number,
  atm: BlendedAtmosphere,
  warm = true,
  reducedMotion = false,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Saucer
  ctx.fillStyle = "#f2ece0";
  ctx.beginPath();
  ctx.ellipse(0, 3, 14, 3.8, 0, 0, Math.PI * 2);
  ctx.fill();
  inkStroke(ctx, atm.inkRgba(0.62), 1.2);

  // Handle
  ctx.strokeStyle = atm.inkRgba(0.7);
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.arc(9.5, -4, 4.2, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.stroke();

  // Cup body
  ctx.fillStyle = warm ? "#f7f1e6" : "#dfd8cc";
  ctx.beginPath();
  ctx.moveTo(-10, -10);
  ctx.lineTo(-8, 1);
  ctx.quadraticCurveTo(0, 4.5, 8, 1);
  ctx.lineTo(10, -10);
  ctx.closePath();
  ctx.fill();
  inkStroke(ctx, atm.inkRgba(0.72), 1.3);

  // Tea surface
  ctx.fillStyle = warm ? "rgba(182, 114, 58, 0.72)" : atm.inkRgba(0.25);
  ctx.beginPath();
  ctx.ellipse(0, -10, 9.5, 2.5, 0, 0, Math.PI * 2);
  ctx.fill();

  if (warm) {
    ctx.strokeStyle = atm.paperHex;
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 2; i++) {
      const ph = t * 1.9 + i * 2.2;
      const sx = -3 + i * 6;
      const sway = reducedMotion ? 0 : Math.sin(ph) * 3.5;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.moveTo(sx, -14);
      ctx.quadraticCurveTo(sx + sway, -24, sx - sway * 0.7, -34);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

/** Cozy stove kettle with arched handle and curling steam puff. */
export function drawKettle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  t: number,
  atm: BlendedAtmosphere,
  boiling = true,
  reducedMotion = false,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Gentle shake when boiling
  const jitter = boiling && !reducedMotion ? Math.sin(t * 18) * 0.8 : 0;
  ctx.translate(jitter, 0);

  // Arched handle
  ctx.strokeStyle = atm.inkHex;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(0, -14, 12, Math.PI, 0);
  ctx.stroke();

  // Spout
  ctx.fillStyle = "#5c6a72";
  ctx.beginPath();
  ctx.moveTo(10, -8);
  ctx.lineTo(22, -18);
  ctx.lineTo(24, -14);
  ctx.lineTo(13, -3);
  ctx.closePath();
  ctx.fill();
  inkStroke(ctx, atm.inkRgba(0.78), 1.2);

  // Body
  ctx.fillStyle = "#4d5e67";
  ctx.beginPath();
  ctx.arc(0, -6, 13, Math.PI, 0);
  ctx.lineTo(14, 4);
  ctx.lineTo(-14, 4);
  ctx.closePath();
  ctx.fill();
  inkStroke(ctx, atm.inkRgba(0.84), 1.4);

  // Lid knob
  ctx.fillStyle = `${WARM_GOLD}0.95)`;
  ctx.beginPath();
  ctx.arc(0, -21, 3, 0, Math.PI * 2);
  ctx.fill();

  if (boiling) {
    for (let i = 0; i < 3; i++) {
      const cycle = reducedMotion ? i * 0.33 : (t * 0.65 + i * 0.33) % 1;
      ctx.fillStyle = `rgba(255, 250, 240, ${(1 - cycle) * 0.55})`;
      ctx.beginPath();
      ctx.arc(24 + cycle * 12, -20 - cycle * 24, 3 + cycle * 5.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** Billowing coastal washing line with swaying linen clothes and wooden pegs. */
export function drawWashingLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  t: number,
  atm: BlendedAtmosphere,
  count = 5,
  reducedMotion = false,
): void {
  const sag = Math.min(34, Math.hypot(x2 - x1, y2 - y1) * 0.14);
  const mx = (x1 + x2) * 0.5;
  const my = (y1 + y2) * 0.5 + sag;

  ctx.save();
  ctx.strokeStyle = atm.inkRgba(0.45);
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.quadraticCurveTo(mx, my, x2, y2);
  ctx.stroke();

  const colors = ["#f2ebe0", "#a6b7be", "#d7a98c", "#dfe4dc", "#c7b299"];
  for (let i = 0; i < count; i++) {
    const u = (i + 1) / (count + 1);
    const px = (1 - u) * (1 - u) * x1 + 2 * (1 - u) * u * mx + u * u * x2;
    const py = (1 - u) * (1 - u) * y1 + 2 * (1 - u) * u * my + u * u * y2;
    const sway = reducedMotion ? 0 : Math.sin(t * 2.2 + i * 1.1) * 0.16;
    const w = 14 + (i % 2) * 5;
    const h = 19 + (i % 3) * 6;

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(sway);
    ctx.fillStyle = colors[i % colors.length]!;
    ctx.globalAlpha = 0.86;
    ctx.beginPath();
    ctx.moveTo(-w * 0.5, 0);
    ctx.lineTo(w * 0.5, 0);
    ctx.lineTo(w * 0.58, h);
    ctx.quadraticCurveTo(0, h + 3, -w * 0.45, h);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    inkStroke(ctx, atm.inkRgba(0.35), 1);

    // tiny wooden peg
    ctx.fillStyle = "#8a684a";
    ctx.fillRect(-1.5, -2.5, 3, 5);
    ctx.restore();
  }
  ctx.restore();
}

/** Cozy coastal pitched-roof cottage with warm window light, chimney smoke, door & optional brass plate. */
export function drawCoastalHouse(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  t: number,
  atm: BlendedAtmosphere,
  opts: {
    lit?: boolean;
    doorColor?: string;
    plate?: string;
    highlighted?: boolean;
    smoke?: boolean;
    reducedMotion?: boolean;
  } = {},
): void {
  const lit = opts.lit ?? true;
  const roofH = h * 0.3;
  ctx.save();

  // Warm soft glow behind highlighted house
  if (opts.highlighted) {
    const g = ctx.createRadialGradient(x + w * 0.5, y + h * 0.55, 8, x + w * 0.5, y + h * 0.55, Math.max(w, h) * 0.78);
    g.addColorStop(0, `${WARM_GOLD}0.38)`);
    g.addColorStop(1, "rgba(232, 184, 102, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x + w * 0.5, y + h * 0.55, Math.max(w, h) * 0.78, 0, Math.PI * 2);
    ctx.fill();
  }

  // Chimney
  ctx.fillStyle = atm.inkRgba(0.68);
  ctx.fillRect(x + w * 0.72, y - roofH * 0.2, w * 0.14, roofH * 0.65);

  if (opts.smoke !== false) {
    for (let i = 0; i < 3; i++) {
      const cyc = opts.reducedMotion ? i * 0.33 : (t * 0.32 + i * 0.33) % 1;
      ctx.fillStyle = atm.inkRgba((1 - cyc) * 0.12);
      ctx.beginPath();
      ctx.arc(x + w * 0.79 + cyc * 14, y - roofH * 0.26 - cyc * 24, 4 + cyc * 7, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Walls
  ctx.fillStyle = "#efe8da";
  ctx.beginPath();
  ctx.rect(x, y + roofH, w, h - roofH);
  ctx.fill();
  inkStroke(ctx, atm.inkRgba(0.68), 1.4);

  // Pitched slate roof
  ctx.fillStyle = atm.inkRgba(0.82);
  ctx.beginPath();
  ctx.moveTo(x - w * 0.08, y + roofH + 2);
  ctx.lineTo(x + w * 0.5, y);
  ctx.lineTo(x + w * 1.08, y + roofH + 2);
  ctx.closePath();
  ctx.fill();
  inkStroke(ctx, atm.inkRgba(0.9), 1.4);

  // Door
  const dw = w * 0.34;
  const dh = (h - roofH) * 0.54;
  const dx = x + (w - dw) * 0.5;
  const dy = y + h - dh;
  ctx.fillStyle = opts.doorColor ?? "#5b6d75";
  ctx.beginPath();
  ctx.roundRect(dx, dy, dw, dh, [dw * 0.35, dw * 0.35, 0, 0]);
  ctx.fill();
  inkStroke(ctx, atm.inkRgba(0.75), 1.3);

  // Door knob
  ctx.fillStyle = `${WARM_GOLD}0.95)`;
  ctx.beginPath();
  ctx.arc(dx + dw * 0.76, dy + dh * 0.56, 2.2, 0, Math.PI * 2);
  ctx.fill();

  // Warm multipane window above or beside door
  const ww = w * 0.28;
  const wh = (h - roofH) * 0.22;
  const wx = x + (w - ww) * 0.5;
  const wy = y + roofH + (h - roofH) * 0.12;
  if (lit) {
    const wg = ctx.createRadialGradient(wx + ww * 0.5, wy + wh * 0.5, 2, wx + ww * 0.5, wy + wh * 0.5, ww * 1.45);
    wg.addColorStop(0, `${WARM_CREAM}0.65)`);
    wg.addColorStop(1, "rgba(232,184,102,0)");
    ctx.fillStyle = wg;
    ctx.beginPath();
    ctx.arc(wx + ww * 0.5, wy + wh * 0.5, ww * 1.45, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = lit ? "rgba(242, 206, 130, 0.92)" : atm.inkRgba(0.24);
  ctx.fillRect(wx, wy, ww, wh);
  inkStroke(ctx, atm.inkRgba(0.7), 1.1);
  ctx.beginPath();
  ctx.moveTo(wx + ww * 0.5, wy);
  ctx.lineTo(wx + ww * 0.5, wy + wh);
  ctx.moveTo(wx, wy + wh * 0.5);
  ctx.lineTo(wx + ww, wy + wh * 0.5);
  ctx.stroke();

  // Optional brass door number plate
  if (opts.plate) {
    const pw = Math.max(26, dw * 0.92);
    const ph = 18;
    const px = dx + (dw - pw) * 0.5;
    const py = dy + dh * 0.22;
    ctx.fillStyle = opts.highlighted ? `${WARM_CREAM}0.98)` : "rgba(232, 198, 128, 0.94)";
    ctx.beginPath();
    ctx.roundRect(px, py, pw, ph, 4);
    ctx.fill();
    inkStroke(ctx, atm.inkRgba(0.82), 1.2);
    ctx.fillStyle = atm.inkHex;
    ctx.font = `700 ${Math.min(13, ph * 0.72)}px "IBM Plex Mono", ui-monospace, monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(opts.plate, px + pw * 0.5, py + ph * 0.54);
  }

  ctx.restore();
}

/** Wooden coastal boat (ferry/trawler) bobbing gently on waves. */
export function drawWoodenBoat(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  t: number,
  atm: BlendedAtmosphere,
  visibility = 1,
  lit = true,
  reducedMotion = false,
): void {
  const bob = reducedMotion ? 0 : Math.sin(t * 2.2 + x * 0.03) * 3.5;
  const rock = reducedMotion ? 0 : Math.sin(t * 1.7 + x * 0.02) * 0.05;

  ctx.save();
  ctx.globalAlpha = Math.max(0.14, visibility);
  ctx.translate(x, y + bob);
  ctx.rotate(rock);
  ctx.scale(scale, scale);

  // Water ripple under hull
  ctx.strokeStyle = atm.paperHex;
  ctx.globalAlpha = Math.max(0.1, visibility * 0.48);
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-28, 10);
  ctx.quadraticCurveTo(0, 14, 28, 10);
  ctx.stroke();
  ctx.globalAlpha = Math.max(0.14, visibility);

  // Cabin
  ctx.fillStyle = lit ? "#efe6d4" : atm.washPrimaryHex;
  ctx.beginPath();
  ctx.roundRect(-10, -14, 20, 14, 3);
  ctx.fill();
  inkStroke(ctx, atm.inkRgba(0.76), 1.3);

  // Warm cabin window
  if (lit) {
    ctx.fillStyle = "rgba(246, 208, 128, 0.96)";
    ctx.fillRect(-5, -10, 10, 5.5);
  }

  // Mast + pennant
  ctx.strokeStyle = atm.inkRgba(0.8);
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(0, -14);
  ctx.lineTo(0, -28);
  ctx.stroke();
  ctx.fillStyle = SHAWL_TERRA;
  ctx.beginPath();
  ctx.moveTo(0, -28);
  ctx.lineTo(10, -24 + (reducedMotion ? 0 : Math.sin(t * 4) * 1.5));
  ctx.lineTo(0, -21);
  ctx.closePath();
  ctx.fill();

  // Curved hull
  ctx.fillStyle = lit ? "#554c46" : atm.inkRgba(0.6);
  ctx.beginPath();
  ctx.moveTo(-24, -2);
  ctx.lineTo(26, -2);
  ctx.lineTo(18, 10);
  ctx.lineTo(-18, 10);
  ctx.closePath();
  ctx.fill();
  inkStroke(ctx, atm.inkRgba(0.86), 1.4);

  ctx.restore();
}

/** Hanging or resting brass pocket watch with ticking hand & rewind glow. */
export function drawPocketWatch(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  angle: number,
  t: number,
  atm: BlendedAtmosphere,
  rewinds = 0,
  flash = 0,
): void {
  ctx.save();
  ctx.translate(x, y);

  // Soft rewind ripple glow
  if (flash > 0.02 || rewinds > 0) {
    const g = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * (1.8 + flash * 0.6));
    g.addColorStop(0, rewinds > 0 ? atm.dangerRgba(0.28 + flash * 0.35) : `${WARM_GOLD}0.24)`);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r * (1.8 + flash * 0.6), 0, Math.PI * 2);
    ctx.fill();
  }

  // Crown & bow ring
  ctx.strokeStyle = "#b88a44";
  ctx.lineWidth = Math.max(2, r * 0.08);
  ctx.beginPath();
  ctx.arc(0, -r * 1.18, r * 0.2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "#b88a44";
  ctx.fillRect(-r * 0.12, -r * 1.12, r * 0.24, r * 0.18);

  // Brass bezel
  ctx.fillStyle = "#c99b52";
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.06, 0, Math.PI * 2);
  ctx.fill();
  inkStroke(ctx, atm.inkRgba(0.76), 1.6);

  // Cream dial face
  ctx.fillStyle = flash > 0.1 ? "#f6dfd4" : "#f7f1e3";
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.9, 0, Math.PI * 2);
  ctx.fill();
  inkStroke(ctx, atm.inkRgba(0.45), 1.1);

  // 12 delicate tick marks
  ctx.strokeStyle = atm.inkRgba(0.6);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const inner = i % 3 === 0 ? r * 0.68 : r * 0.76;
    ctx.lineWidth = i % 3 === 0 ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
    ctx.lineTo(Math.cos(a) * r * 0.84, Math.sin(a) * r * 0.84);
    ctx.stroke();
  }

  // Hands
  ctx.strokeStyle = rewinds > 0 ? atm.dangerHex : atm.inkHex;
  ctx.lineCap = "round";
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(Math.cos(angle) * r * 0.64, Math.sin(angle) * r * 0.64);
  ctx.stroke();

  ctx.lineWidth = 1.6;
  const secA = t * 1.1 - Math.PI * 0.5;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(Math.cos(secA) * r * 0.74, Math.sin(secA) * r * 0.74);
  ctx.stroke();

  ctx.fillStyle = "#b88a44";
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.09, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Hanging or floating paper/clay lantern with warm radial halo. */
export function drawLantern(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  t: number,
  atm: BlendedAtmosphere,
  lit = true,
  color = "#e8b866",
  reducedMotion = false,
): void {
  const sway = reducedMotion ? 0 : Math.sin(t * 2.2 + x * 0.04) * 0.08;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(sway);
  ctx.scale(scale, scale);

  if (lit) {
    const pulse = reducedMotion ? 1 : 0.9 + Math.sin(t * 3.4 + x * 0.05) * 0.1;
    const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 26 * pulse);
    g.addColorStop(0, `${WARM_CREAM}0.62)`);
    g.addColorStop(0.45, `${WARM_GOLD}0.3)`);
    g.addColorStop(1, "rgba(232,184,102,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 26 * pulse, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = lit ? color : atm.paperHex;
  ctx.globalAlpha = lit ? 0.94 : 0.55;
  ctx.beginPath();
  ctx.ellipse(0, 0, 8, 10.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  inkStroke(ctx, atm.inkRgba(0.72), 1.2);

  // Caps & tassel
  ctx.fillStyle = atm.inkHex;
  ctx.fillRect(-5, -12, 10, 2.5);
  ctx.fillRect(-4.5, 9.5, 9, 2.4);
  if (lit) {
    ctx.strokeStyle = "#b46c4f";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, 12);
    ctx.lineTo(0, 18);
    ctx.stroke();
  }
  ctx.restore();
}

/** Ornate brass key prop. */
export function drawBrassKey(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  angle: number,
  atm: BlendedAtmosphere,
  lit = true,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  if (lit) {
    const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 22);
    g.addColorStop(0, `${WARM_GOLD}0.48)`);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = lit ? "#d49b44" : atm.inkRgba(0.6);
  ctx.lineWidth = 3.2;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(-8, 0, 6, 0, Math.PI * 2);
  ctx.moveTo(-2, 0);
  ctx.lineTo(14, 0);
  ctx.moveTo(8, 0);
  ctx.lineTo(8, 5.5);
  ctx.moveTo(12, 0);
  ctx.lineTo(12, 4.5);
  ctx.stroke();
  ctx.restore();
}

/** Flapping origami paper moth. */
export function drawPaperMoth(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  t: number,
  atm: BlendedAtmosphere,
  reducedMotion = false,
): void {
  const flap = reducedMotion ? 0.85 : 0.35 + Math.abs(Math.sin(t * 9.5)) * 0.65;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = "#f4ede0";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-12 * flap, -10, -14 * flap, 3);
  ctx.quadraticCurveTo(-6, 7, 0, 3);
  ctx.quadraticCurveTo(6, 7, 14 * flap, 3);
  ctx.quadraticCurveTo(12 * flap, -10, 0, 0);
  ctx.closePath();
  ctx.fill();
  inkStroke(ctx, atm.inkRgba(0.65), 1.1);
  ctx.restore();
}

/** Delicate winter thyme sprig for the rooftop gravity garden. */
export function drawThymeSprig(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  atm: BlendedAtmosphere,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.strokeStyle = "#536e52";
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(0, 10);
  ctx.quadraticCurveTo(-2, 0, 2, -11);
  ctx.stroke();
  ctx.fillStyle = "#799b72";
  for (const [lx, ly, rot] of [
    [-4, 4, -0.5],
    [4, 2, 0.5],
    [-4, -2, -0.55],
    [4, -5, 0.55],
    [2, -11, 0],
  ] as const) {
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.ellipse(0, 0, 3.2, 5.2, 0, 0, Math.PI * 2);
    ctx.fill();
    inkStroke(ctx, atm.inkRgba(0.4), 0.7);
    ctx.restore();
  }
  ctx.restore();
}

/** Animated dotted guiding path connecting Mara smoothly to the active target. */
export function drawDottedPath(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  t: number,
  atm: BlendedAtmosphere,
  alpha = 0.5,
  reducedMotion = false,
): void {
  const dist = Math.hypot(x2 - x1, y2 - y1);
  if (dist < 42) return;
  const mx = (x1 + x2) * 0.5;
  const my = (y1 + y2) * 0.5 - Math.min(46, dist * 0.18);
  ctx.save();
  ctx.strokeStyle = `${WARM_GOLD}${alpha})`;
  ctx.lineWidth = 2.0;
  ctx.lineCap = "round";
  ctx.setLineDash([4, 9]);
  ctx.lineDashOffset = reducedMotion ? 0 : -t * 28;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.quadraticCurveTo(mx, my, x2, y2);
  ctx.stroke();

  // Gentle soft arrowhead near target
  const endAngle = Math.atan2(y2 - my, x2 - mx);
  ctx.setLineDash([]);
  ctx.fillStyle = `${WARM_GOLD}${Math.min(0.85, alpha + 0.15)})`;
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - Math.cos(endAngle - 0.55) * 9, y2 - Math.sin(endAngle - 0.55) * 9);
  ctx.lineTo(x2 - Math.cos(endAngle + 0.55) * 9, y2 - Math.sin(endAngle + 0.55) * 9);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Suppress unused lint warning on atm by subtle outline compatibility
  void atm;
}

/**
 * First-use translucent ghost-hand gesture hint that communicates tap / drag / trace / dial / hold
 * visually with zero words.
 */
export function drawGhostHandHint(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  kind: GestureHintKind,
  t: number,
  atm: BlendedAtmosphere,
  alpha: number,
  reducedMotion = false,
): void {
  if (alpha <= 0.02) return;
  ctx.save();
  const cycle = reducedMotion ? 0.35 : (t * 0.85) % 1;

  let hx = x + 10;
  let hy = y + 14;
  let pressScale = 1;

  if (kind === "tap") {
    const down = cycle > 0.32 && cycle < 0.56;
    hy += down ? -5 : -13 + Math.sin(cycle * Math.PI * 2) * 3;
    pressScale = down ? 0.88 : 1;
    if (cycle > 0.34 && cycle < 0.8) {
      const rp = (cycle - 0.34) / 0.46;
      ctx.strokeStyle = `${WARM_GOLD}${(1 - rp) * alpha * 0.85})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(x, y, 8 + rp * 26, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (kind === "drag" || kind === "trace") {
    const drift = Math.sin(cycle * Math.PI * 2) * 26;
    hx = x + drift;
    hy = y + 8 - Math.cos(cycle * Math.PI * 2) * 6;
    ctx.strokeStyle = `${WARM_GOLD}${alpha * 0.55})`;
    ctx.lineWidth = 1.8;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.moveTo(x - 28, y + 8);
    ctx.lineTo(x + 28, y + 8);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (kind === "dial") {
    const a = -0.8 + Math.sin(cycle * Math.PI * 2) * 0.9;
    hx = x + Math.cos(a) * 22;
    hy = y + Math.sin(a) * 22 + 6;
    ctx.strokeStyle = `${WARM_GOLD}${alpha * 0.65})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(x, y, 22, -Math.PI * 0.78, -Math.PI * 0.22);
    ctx.stroke();
  } else {
    // hold
    const fill = Math.min(1, cycle * 1.25);
    ctx.strokeStyle = `${WARM_GOLD}${alpha * 0.75})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, 20, -Math.PI * 0.5, -Math.PI * 0.5 + fill * Math.PI * 2);
    ctx.stroke();
  }

  ctx.translate(hx, hy);
  ctx.scale(pressScale, pressScale);
  ctx.globalAlpha = alpha * 0.92;

  // Minimal hand pointer silhouette (index finger pointing up-left toward target)
  ctx.rotate(-0.35);
  ctx.fillStyle = "rgba(252, 247, 238, 0.95)";
  ctx.strokeStyle = atm.inkRgba(0.78);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -14);
  ctx.quadraticCurveTo(-4, -14, -4, -8);
  ctx.lineTo(-4, 2);
  ctx.quadraticCurveTo(-9, 1, -10, 6);
  ctx.lineTo(-7, 15);
  ctx.quadraticCurveTo(2, 18, 9, 13);
  ctx.quadraticCurveTo(12, 6, 10, -2);
  ctx.quadraticCurveTo(7, -3, 4, -1);
  ctx.lineTo(4, -8);
  ctx.quadraticCurveTo(4, -14, 0, -14);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

/** Crisp floating mini-lantern goal pips showing e.g. 2/3 lit inside the stage. */
export function drawDiegeticGoalPips(
  ctx: CanvasRenderingContext2D,
  cx: number,
  y: number,
  current: number,
  target: number,
  t: number,
  atm: BlendedAtmosphere,
  complete: boolean,
): void {
  if (target <= 0 || target > 8) return;
  const gap = 20;
  const startX = cx - ((target - 1) * gap) * 0.5;
  ctx.save();
  for (let i = 0; i < target; i++) {
    const px = startX + i * gap;
    const filled = i < current || complete;
    if (filled) {
      const pulse = 0.88 + Math.sin(t * 4 + i * 0.8) * 0.12;
      const g = ctx.createRadialGradient(px, y, 1, px, y, 13 * pulse);
      g.addColorStop(0, `${WARM_CREAM}0.75)`);
      g.addColorStop(0.5, `${WARM_GOLD}0.38)`);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, y, 13 * pulse, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = filled ? "#e2ad54" : atm.paperHex;
    ctx.strokeStyle = atm.inkRgba(filled ? 0.85 : 0.45);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(px, y, 4.6, 5.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}
