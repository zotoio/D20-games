import { SeededRng } from "@demos/core";

/**
 * Reusable 60 fps hand-drawn charcoal-on-cotton-paper drawing primitives.
 * Produces variable-pressure dry-brush strokes, thumb-smudged shading, diagonal
 * charcoal hatching, and visible paper-tooth grain break-through with zero external textures.
 */

export interface CharcoalLineOpts {
  readonly color: string;
  readonly smudgeColor?: string;
  readonly width: number;
  readonly alpha?: number;
  readonly jitter?: number;
  readonly seed?: number;
  readonly dashed?: boolean;
  readonly curve?: number;
  readonly dryBrush?: boolean;
}

export interface CharcoalRectOpts {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly strokeColor: string;
  readonly smudgeColor?: string;
  readonly width?: number;
  readonly jitter?: number;
  readonly seed?: number;
  readonly dashed?: boolean;
  readonly doublePass?: boolean;
}

/** Pre-bakes a deterministic 96x96 stippled toothy charcoal grain pattern once per canvas. */
export function createCharcoalToothPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (typeof document === "undefined") return null;
  const tile = document.createElement("canvas");
  tile.width = 96;
  tile.height = 96;
  const tctx = tile.getContext("2d");
  if (!tctx) return null;

  const rng = new SeededRng(418207);
  // Subtle laid cotton-paper horizontal ridges
  tctx.fillStyle = "rgba(32, 34, 38, 0.035)";
  for (let y = 0; y < 96; y += 4) {
    tctx.fillRect(0, y, 96, 1);
  }
  // Fine charcoal tooth speckles & tiny paper-pit voids
  for (let i = 0; i < 420; i++) {
    const x = rng.range(0, 96);
    const y = rng.range(0, 96);
    const r = rng.range(0.5, 1.5);
    const a = rng.range(0.025, 0.085);
    tctx.fillStyle = i % 5 === 0 ? `rgba(250, 246, 238, ${a * 1.4})` : `rgba(26, 28, 32, ${a})`;
    tctx.fillRect(x, y, r, r);
  }
  return ctx.createPattern(tile, "repeat");
}

function hashJitter(seed: number, n: number): number {
  return Math.sin(seed * 12.9898 + n * 78.233) * 0.65 + Math.cos(seed * 4.17 + n * 23.11) * 0.35;
}

/** Draws a hand-drawn variable-pressure charcoal pencil stroke with soft thumb-smudge under-pass. */
export function charcoalLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  opts: CharcoalLineOpts,
): void {
  const jitter = opts.jitter ?? 1.1;
  const seed = opts.seed ?? 1;
  const baseW = Math.max(0.7, opts.width);
  const alpha = opts.alpha ?? 0.85;
  const curve = opts.curve ?? 0;

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const midX = (x1 + x2) * 0.5;
  const midY = (y1 + y2) * 0.5 + curve;

  // Pass 1: Soft wider charcoal smudge under-stroke
  if (!opts.dashed) {
    ctx.globalAlpha = alpha * 0.19;
    ctx.strokeStyle = opts.smudgeColor ?? opts.color;
    ctx.lineWidth = baseW * 2.35;
    ctx.beginPath();
    ctx.moveTo(x1 + hashJitter(seed, 1) * jitter, y1 + hashJitter(seed, 2) * jitter);
    if (curve !== 0) {
      ctx.quadraticCurveTo(midX, midY, x2 + hashJitter(seed, 3) * jitter, y2 + hashJitter(seed, 4) * jitter);
    } else {
      ctx.lineTo(x2 + hashJitter(seed, 3) * jitter, y2 + hashJitter(seed, 4) * jitter);
    }
    ctx.stroke();
  }

  // Pass 2: Primary organic hand-sketched graphite stroke (segmented for subtle hand tremor)
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = opts.color;
  ctx.lineWidth = baseW;
  if (opts.dashed) ctx.setLineDash([6, 5]);

  if (curve !== 0) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo(
      midX + hashJitter(seed, 5) * jitter * 0.9,
      midY + hashJitter(seed, 6) * jitter * 0.9,
      x2,
      y2,
    );
    ctx.stroke();
  } else {
    const dist = Math.hypot(x2 - x1, y2 - y1);
    const segs = Math.max(2, Math.min(8, Math.round(dist / 36)));
    ctx.beginPath();
    ctx.moveTo(x1 + hashJitter(seed, 7) * jitter * 0.6, y1 + hashJitter(seed, 8) * jitter * 0.6);
    for (let i = 1; i <= segs; i++) {
      const u = i / segs;
      const taper = Math.sin(u * Math.PI);
      const px = x1 + (x2 - x1) * u + hashJitter(seed + i * 3, 9) * jitter * (0.35 + taper * 0.65);
      const py = y1 + (y2 - y1) * u + hashJitter(seed + i * 5, 10) * jitter * (0.35 + taper * 0.65);
      ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // Pass 3: Dry-brush paper-tooth grain over-stroke (micro-stipple break-through)
  if ((opts.dryBrush ?? true) && !opts.dashed) {
    ctx.globalAlpha = alpha * 0.34;
    ctx.lineWidth = Math.max(0.65, baseW * 0.65);
    ctx.setLineDash([3.5, 4.5, 1.5, 3]);
    ctx.beginPath();
    ctx.moveTo(x1 - hashJitter(seed, 11) * jitter * 0.7, y1 + hashJitter(seed, 12) * jitter * 0.7);
    if (curve !== 0) {
      ctx.quadraticCurveTo(midX + jitter * 0.6, midY - jitter * 0.6, x2, y2);
    } else {
      ctx.lineTo(x2 + hashJitter(seed, 13) * jitter * 0.7, y2 - hashJitter(seed, 14) * jitter * 0.7);
    }
    ctx.stroke();
  }

  ctx.setLineDash([]);
  ctx.restore();
}

/** Draws diagonal hand-sketched charcoal crosshatching clipped inside a rectangle. */
export function charcoalHatch(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  opts?: {
    readonly spacing?: number;
    readonly alpha?: number;
    readonly angleDeg?: number;
    readonly cross?: boolean;
    readonly seed?: number;
  },
): void {
  if (w <= 2 || h <= 2) return;
  const spacing = Math.max(4, opts?.spacing ?? 8);
  const alpha = opts?.alpha ?? 0.14;
  const angleRad = ((opts?.angleDeg ?? -36) * Math.PI) / 180;
  const seed = opts?.seed ?? 3;

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  const drawPass = (rad: number, passAlpha: number, passSeed: number) => {
    const cx = x + w * 0.5;
    const cy = y + h * 0.5;
    const diag = Math.hypot(w, h) * 0.62;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const nx = -sin;
    const ny = cos;

    ctx.strokeStyle = color;
    ctx.globalAlpha = passAlpha;
    ctx.lineWidth = 0.95;
    ctx.lineCap = "round";
    ctx.beginPath();
    let idx = 0;
    for (let offset = -diag; offset <= diag; offset += spacing) {
      const wob = hashJitter(passSeed, idx++) * 1.35;
      const ox = cx + nx * (offset + wob);
      const oy = cy + ny * (offset + wob);
      ctx.moveTo(ox - cos * diag, oy - sin * diag);
      ctx.lineTo(ox + cos * diag, oy + sin * diag);
    }
    ctx.stroke();
  };

  drawPass(angleRad, alpha, seed);
  if (opts?.cross) {
    drawPass(-angleRad * 0.85, alpha * 0.55, seed + 17);
  }
  ctx.restore();
}

/** Draws an architectural hand-sketched charcoal rectangle with natural corner overshoots & double-pass grain. */
export function charcoalRect(ctx: CanvasRenderingContext2D, opts: CharcoalRectOpts): void {
  const { x, y, w, h, strokeColor } = opts;
  const jitter = opts.jitter ?? 1.2;
  const seed = opts.seed ?? 1;
  const lineWidth = opts.width ?? 1.45;
  const overshoot = opts.doublePass ? 3.2 : 1.4;

  const lineBase = {
    color: strokeColor,
    smudgeColor: opts.smudgeColor ?? strokeColor,
    width: lineWidth,
    jitter,
    dashed: opts.dashed,
    dryBrush: opts.doublePass ?? true,
  };

  charcoalLine(ctx, x - overshoot, y, x + w + overshoot, y, { ...lineBase, seed: seed * 11 + 1 });
  charcoalLine(ctx, x + w, y - overshoot, x + w, y + h + overshoot, { ...lineBase, seed: seed * 11 + 2 });
  charcoalLine(ctx, x + w + overshoot, y + h, x - overshoot, y + h, { ...lineBase, seed: seed * 11 + 3 });
  charcoalLine(ctx, x, y + h + overshoot, x, y - overshoot, { ...lineBase, seed: seed * 11 + 4 });

  if (opts.doublePass && !opts.dashed) {
    ctx.save();
    ctx.strokeStyle = strokeColor;
    ctx.globalAlpha = 0.24;
    ctx.lineWidth = Math.max(0.7, lineWidth * 0.65);
    ctx.beginPath();
    ctx.moveTo(x + hashJitter(seed, 21) * jitter, y - overshoot * 0.6 + hashJitter(seed, 22) * jitter);
    ctx.lineTo(x + w + hashJitter(seed, 23) * jitter, y + hashJitter(seed, 24) * jitter);
    ctx.lineTo(x + w + overshoot * 0.5, y + h + hashJitter(seed, 25) * jitter);
    ctx.lineTo(x - overshoot * 0.5, y + h + hashJitter(seed, 26) * jitter);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }
}

/** Draws an organic hand-sketched charcoal circle with gentle graphite dry-brush overlap. */
export function charcoalCircle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  opts: {
    readonly strokeColor: string;
    readonly smudgeColor?: string;
    readonly width?: number;
    readonly jitter?: number;
    readonly seed?: number;
    readonly dashed?: boolean;
    readonly doublePass?: boolean;
  },
): void {
  if (r <= 0.5) return;
  const jitter = Math.min(r * 0.14, opts.jitter ?? 1.2);
  const seed = opts.seed ?? 1;
  const lineWidth = opts.width ?? 1.5;
  const steps = Math.max(18, Math.min(36, Math.round(r * 0.7)));

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const traceLoop = (radiusOffset: number, phaseOffset: number, extraArc: number) => {
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const a = phaseOffset + (i / steps) * (Math.PI * 2 + extraArc);
      const wob = Math.sin(a * 3 + seed * 4.7) * jitter * 0.55 + Math.cos(a * 5 - seed * 2.1) * jitter * 0.35;
      const rad = Math.max(0.5, r + radiusOffset + wob);
      const px = cx + Math.cos(a) * rad;
      const py = cy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  };

  // Soft thumb-smudge under-halo
  if (!opts.dashed) {
    ctx.strokeStyle = opts.smudgeColor ?? opts.strokeColor;
    ctx.globalAlpha = 0.18;
    ctx.lineWidth = lineWidth * 2.4;
    traceLoop(0.4, 0, 0.12);
  }

  // Primary hand-sketched graphite ring
  ctx.strokeStyle = opts.strokeColor;
  ctx.globalAlpha = 0.9;
  ctx.lineWidth = lineWidth;
  if (opts.dashed) ctx.setLineDash([5, 4]);
  traceLoop(0, 0.15, opts.dashed ? 0 : 0.22);

  // Secondary wispy graphite overlap
  if (opts.doublePass && !opts.dashed) {
    ctx.globalAlpha = 0.3;
    ctx.lineWidth = Math.max(0.65, lineWidth * 0.65);
    ctx.setLineDash([4, 3, 2, 4]);
    traceLoop(1.1, 1.3, -0.35);
  }

  ctx.setLineDash([]);
  ctx.restore();
}

/** Soft layered thumb-smudged charcoal or understated Munsell wash cloud. */
export function charcoalSmudge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  colorInner: string,
  colorEdge: string,
): void {
  if (r <= 1) return;
  ctx.save();
  const grad = ctx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
  grad.addColorStop(0, colorInner);
  grad.addColorStop(0.62, colorEdge);
  grad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
