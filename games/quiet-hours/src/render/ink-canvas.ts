import { SeededRng } from "@demos/core";
import type { BlendedAtmosphere } from "../content/index.ts";
import type { DrawPrimitive, GraphicsQuality, SceneSnapshot } from "../world/index.ts";

interface DustMote {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly speedX: number;
  readonly speedY: number;
  readonly phase: number;
}

/**
 * Museum-grade hand-inked charcoal, gouache wet-edge wash, volumetric lighthouse beam,
 * glowing echo-contour & salt-crystal micro-particle renderer layered above PaperGlRenderer.
 */
export class InkSceneRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly motes: readonly DustMote[];
  private width = 960;
  private height = 540;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    const rng = new SeededRng(4182);
    const list: DustMote[] = [];
    for (let i = 0; i < 64; i++) {
      list.push({
        x: rng.next(),
        y: rng.next(),
        r: rng.range(0.9, 2.4),
        speedX: rng.range(-0.012, 0.018),
        speedY: rng.range(-0.014, 0.008),
        phase: rng.range(0, Math.PI * 2),
      });
    }
    this.motes = list;
  }

  resize(width: number, height: number, dpr: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.canvas.width = Math.max(1, Math.round(this.width * dpr));
    this.canvas.height = Math.max(1, Math.round(this.height * dpr));
    if (this.ctx) {
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  /** Converts a normalized scene coordinate [0..1] into the framed sketchbook rectangle. */
  getStageRect(): { x: number; y: number; w: number; h: number } {
    const padX = Math.max(18, Math.min(48, this.width * 0.04));
    const topReserve = this.width < 680 ? 64 : 74;
    const bottomReserve = this.width < 680 ? 210 : 220;
    const availW = Math.max(240, this.width - padX * 2);
    const availH = Math.max(200, this.height - topReserve - bottomReserve);
    const maxW = Math.min(availW, availH * 1.72);
    const x = (this.width - maxW) * 0.5;
    return { x, y: topReserve, w: maxW, h: availH };
  }

  clientToNormalized(clientX: number, clientY: number): [number, number] {
    const bounds = this.canvas.getBoundingClientRect();
    const localX = clientX - bounds.left;
    const localY = clientY - bounds.top;
    const rect = this.getStageRect();
    return [
      Math.max(0, Math.min(1, (localX - rect.x) / Math.max(1, rect.w))),
      Math.max(0, Math.min(1, (localY - rect.y) / Math.max(1, rect.h))),
    ];
  }

  draw(
    snapshot: SceneSnapshot,
    atm: BlendedAtmosphere,
    time: number,
    dyslexiaFont: boolean,
    highContrast: boolean,
    reducedMotion: boolean,
    quality: GraphicsQuality,
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;

    ctx.clearRect(0, 0, this.width, this.height);
    const baseBox = this.getStageRect();
    const breatheAmp = reducedMotion || quality === "standard" ? 0 : quality === "ultra" ? 1.8 : 1.0;
    const box = {
      x: baseBox.x + Math.sin(time * 0.6) * breatheAmp,
      y: baseBox.y + Math.cos(time * 0.48) * breatheAmp,
      w: baseBox.w,
      h: baseBox.h,
    };

    const jitter = atm.inkJitter * (reducedMotion ? 0.1 : 1);
    const wobble = (seed: number) => Math.sin(seed * 19.3 + (reducedMotion ? 0 : Math.floor(time * 6) * 0.7)) * jitter;
    const fontFamily = dyslexiaFont
      ? '"Barlow Condensed", "Verdana", "Trebuchet MS", sans-serif'
      : '"IBM Plex Mono", ui-monospace, monospace';

    // Double-pass architectural ink border frame with delicate corner ticks
    ctx.save();
    ctx.strokeStyle = atm.inkRgba(highContrast ? 0.88 : 0.36);
    ctx.lineWidth = highContrast ? 2.1 : 1.35;
    this.sketchRect(ctx, box.x, box.y, box.w, box.h, jitter * 0.65, 3, quality === "ultra");
    if (quality === "ultra") {
      ctx.strokeStyle = atm.inkRgba(highContrast ? 0.45 : 0.16);
      ctx.lineWidth = 0.9;
      this.sketchRect(ctx, box.x - 5, box.y - 5, box.w + 10, box.h + 10, jitter * 0.4, 9, false);
    }
    ctx.restore();

    const fillStyleFor = (fill: string | undefined, alpha: number): string => {
      switch (fill) {
        case "paper":
          return highContrast ? `rgba(252,250,245,${alpha})` : `rgba(248,244,236,${alpha * 0.78})`;
        case "wash":
          return atm.washPrimaryRgba(alpha * 0.56);
        case "wash2":
          return atm.washSecondaryRgba(alpha * 0.56);
        case "ink":
          return atm.inkRgba(alpha * 0.84);
        case "accent":
          return atm.accentRgba(alpha * 0.58);
        case "danger":
          return atm.dangerRgba(alpha * 0.58);
        case "void":
          return atm.inkRgba(alpha * 0.14);
        default:
          return "transparent";
      }
    };

    const strokeStyleFor = (tone: string | undefined, alpha: number): string => {
      switch (tone) {
        case "accent":
          return atm.accentRgba(alpha);
        case "wash":
          return atm.washPrimaryRgba(alpha);
        case "wash2":
          return atm.washSecondaryRgba(alpha);
        case "danger":
          return atm.dangerRgba(alpha);
        default:
          return atm.inkRgba(alpha);
      }
    };

    for (let idx = 0; idx < snapshot.primitives.length; idx++) {
      const p: DrawPrimitive = snapshot.primitives[idx]!;
      ctx.save();
      if (p.kind === "wash_bloom") {
        const cx = box.x + p.x * box.w;
        const cy = box.y + p.y * box.h;
        const rad = p.r * Math.min(box.w, box.h);
        const grad = ctx.createRadialGradient(cx, cy, rad * 0.06, cx, cy, rad);
        const c =
          p.tone === "danger"
            ? atm.dangerRgba(p.alpha)
            : p.tone === "secondary"
              ? atm.washSecondaryRgba(p.alpha)
              : atm.washPrimaryRgba(p.alpha);
        const edgeC =
          p.tone === "danger"
            ? atm.dangerRgba(p.alpha * 0.45)
            : p.tone === "secondary"
              ? atm.washSecondaryRgba(p.alpha * 0.45)
              : atm.washPrimaryRgba(p.alpha * 0.45);
        grad.addColorStop(0, c);
        grad.addColorStop(0.76, edgeC);
        grad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === "rect") {
        const fallOffset = (p.fallen ?? 0) * 18;
        const rx = box.x + p.x * box.w;
        const ry = box.y + p.y * box.h + fallOffset;
        const rw = p.w * box.w;
        const rh = p.h * box.h;
        const alpha = p.alpha ?? 0.85;
        if (p.fill) {
          // Ultra watercolour drop shadow & soft wet-edge under-wash
          if (quality === "ultra" && p.fill !== "void") {
            ctx.fillStyle = atm.inkRgba(0.06);
            ctx.fillRect(rx + 3, ry + 4, rw, rh);
          }
          ctx.fillStyle = fillStyleFor(p.fill, alpha);
          ctx.fillRect(rx, ry, rw, rh);
          if (quality === "ultra" && p.active) {
            ctx.strokeStyle = atm.accentRgba(0.26);
            ctx.lineWidth = 5;
            ctx.strokeRect(rx + 1, ry + 1, rw - 2, rh - 2);
          }
        }
        if (p.stroke) {
          ctx.strokeStyle = p.active ? atm.accentHex : atm.inkRgba(highContrast ? 0.94 : 0.68);
          ctx.lineWidth = p.active ? 2.5 : highContrast ? 1.85 : 1.35;
          if (p.dashed) ctx.setLineDash([6, 5]);
          this.sketchRect(ctx, rx, ry, rw, rh, jitter, idx + 1, quality === "ultra" && !p.dashed);
          ctx.setLineDash([]);
        }
        if (p.label) {
          const isContainerPlate = p.w >= 0.34 && p.h >= 0.24 && !p.sublabel;
          ctx.fillStyle = isContainerPlate ? atm.inkMutedHex : atm.inkHex;
          ctx.font = `600 ${Math.max(10.5, Math.min(isContainerPlate ? 12 : 14, box.w * 0.014))}px ${fontFamily}`;
          ctx.textAlign = "center";
          ctx.textBaseline = isContainerPlate ? "top" : "middle";
          ctx.fillText(
            p.label,
            rx + rw * 0.5,
            isContainerPlate ? ry + 10 : ry + rh * (p.sublabel ? 0.42 : 0.5),
            rw - 14,
          );
        }
        if (p.sublabel) {
          ctx.fillStyle = atm.inkMutedHex;
          ctx.font = `500 ${Math.max(10, Math.min(12, box.w * 0.012))}px ${fontFamily}`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(p.sublabel, rx + rw * 0.5, ry + rh * 0.68, rw - 10);
        }
      } else if (p.kind === "circle") {
        const cx = box.x + p.x * box.w;
        const cy = box.y + p.y * box.h;
        const rad = p.r * Math.min(box.w, box.h);
        const alpha = p.alpha ?? 0.85;
        if (p.fill) {
          if (quality === "ultra" && p.active) {
            const halo = ctx.createRadialGradient(cx, cy, rad * 0.6, cx, cy, rad * 1.9);
            halo.addColorStop(0, atm.accentRgba(0.32));
            halo.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = halo;
            ctx.beginPath();
            ctx.arc(cx, cy, rad * 1.9, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = fillStyleFor(p.fill, alpha);
          ctx.beginPath();
          ctx.arc(cx, cy, rad, 0, Math.PI * 2);
          ctx.fill();
        }
        if (p.stroke) {
          ctx.strokeStyle = p.active ? atm.accentHex : atm.inkRgba(highContrast ? 0.95 : 0.74);
          ctx.lineWidth = p.active ? 2.6 : 1.5;
          if (p.dashed) ctx.setLineDash([5, 4]);
          ctx.beginPath();
          ctx.arc(cx + wobble(idx), cy + wobble(idx + 5), rad, 0, Math.PI * 2);
          ctx.stroke();
          if (quality === "ultra" && !p.dashed) {
            ctx.strokeStyle = atm.inkRgba(0.24);
            ctx.lineWidth = 0.9;
            ctx.beginPath();
            ctx.arc(cx - wobble(idx + 2) * 0.6, cy + wobble(idx + 8) * 0.6, rad + 1.4, 0.2, Math.PI * 1.85);
            ctx.stroke();
          }
          ctx.setLineDash([]);
        }
        if (p.label) {
          ctx.fillStyle = p.fill === "ink" ? atm.paperHex : atm.inkHex;
          ctx.font = `600 ${Math.max(10, Math.min(12, box.w * 0.012))}px ${fontFamily}`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(p.label, cx, cy);
        }
      } else if (p.kind === "line") {
        const x1 = box.x + p.x1 * box.w;
        const y1 = box.y + p.y1 * box.h;
        const x2 = box.x + p.x2 * box.w;
        const y2 = box.y + p.y2 * box.h;
        ctx.lineCap = "round";
        // Soft ink-bleed understroke on Ultra
        if (quality === "ultra" && !p.dashed) {
          ctx.strokeStyle = strokeStyleFor(p.tone, (p.alpha ?? 0.82) * 0.25);
          ctx.lineWidth = (p.width ?? 2) + 2.6;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          if (p.curve) {
            ctx.quadraticCurveTo((x1 + x2) * 0.5, (y1 + y2) * 0.5 + p.curve * box.h, x2, y2);
          } else {
            ctx.lineTo(x2, y2);
          }
          ctx.stroke();
        }
        ctx.strokeStyle = strokeStyleFor(p.tone, p.alpha ?? 0.82);
        ctx.lineWidth = p.width ?? 2;
        if (p.dashed) ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        if (p.curve) {
          const mx = (x1 + x2) * 0.5;
          const my = (y1 + y2) * 0.5 + p.curve * box.h;
          ctx.quadraticCurveTo(mx, my, x2, y2);
        } else {
          ctx.lineTo(x2, y2);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (p.kind === "beam") {
        // Volumetric layered Fresnel lighthouse cone
        const ox = box.x + p.ox * box.w;
        const oy = box.y + p.oy * box.h;
        const len = p.length * Math.min(box.w, box.h);
        const outerGrad = ctx.createRadialGradient(ox, oy, 6, ox, oy, len);
        outerGrad.addColorStop(0, p.hot ? atm.dangerRgba(p.alpha * 1.35) : atm.washSecondaryRgba(p.alpha * 1.25));
        outerGrad.addColorStop(0.55, p.hot ? atm.dangerRgba(p.alpha * 0.45) : atm.washPrimaryRgba(p.alpha * 0.35));
        outerGrad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = outerGrad;
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.arc(ox, oy, len, p.angle - p.spread, p.angle + p.spread);
        ctx.closePath();
        ctx.fill();

        if (quality === "ultra") {
          // Inner high-intensity Fresnel beam core
          const innerGrad = ctx.createRadialGradient(ox, oy, 4, ox, oy, len * 0.85);
          innerGrad.addColorStop(0, "rgba(255,248,230,0.68)");
          innerGrad.addColorStop(0.45, p.hot ? atm.dangerRgba(0.28) : "rgba(248,238,214,0.22)");
          innerGrad.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = innerGrad;
          ctx.beginPath();
          ctx.moveTo(ox, oy);
          ctx.arc(ox, oy, len * 0.85, p.angle - p.spread * 0.45, p.angle + p.spread * 0.45);
          ctx.closePath();
          ctx.fill();
        }
      } else if (p.kind === "ripple") {
        // Multi-harmonic glowing echo-contour rings
        const cx = box.x + p.x * box.w;
        const cy = box.y + p.y * box.h;
        const rad = p.r * Math.min(box.w, box.h);
        if (quality === "ultra") {
          ctx.strokeStyle = strokeStyleFor(p.tone, p.alpha * 0.32);
          ctx.lineWidth = 5.5;
          ctx.beginPath();
          ctx.arc(cx, cy, rad, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = strokeStyleFor(p.tone, p.alpha * 0.45);
          ctx.lineWidth = 1.1;
          ctx.setLineDash([4, 6]);
          ctx.beginPath();
          ctx.arc(cx, cy, Math.max(4, rad * 0.78), 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.strokeStyle = strokeStyleFor(p.tone, p.alpha * 0.9);
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === "text") {
        const tx = box.x + p.x * box.w;
        const ty = box.y + p.y * box.h;
        const sizePx = p.size === "lg" ? 16 : p.size === "md" ? 13 : 11;
        ctx.fillStyle =
          p.tone === "danger"
            ? atm.dangerHex
            : p.tone === "accent"
              ? atm.accentHex
              : p.tone === "muted"
                ? atm.inkMutedHex
                : atm.inkHex;
        ctx.font = `600 ${sizePx}px ${fontFamily}`;
        ctx.textAlign = p.align ?? "center";
        ctx.textBaseline = "middle";
        ctx.fillText(p.text, tx, ty);
      }
      ctx.restore();
    }

    // Drifting ink-dust & salt-crystal micro-particles across the sketchbook frame
    this.drawAmbientMotes(ctx, box, atm, time, reducedMotion, quality);
  }

  private drawAmbientMotes(
    ctx: CanvasRenderingContext2D,
    box: { x: number; y: number; w: number; h: number },
    atm: BlendedAtmosphere,
    time: number,
    reducedMotion: boolean,
    quality: GraphicsQuality,
  ): void {
    const count = quality === "ultra" ? this.motes.length : quality === "high" ? 32 : 12;
    const motionScale = reducedMotion ? 0.05 : 1;
    ctx.save();
    for (let i = 0; i < count; i++) {
      const m = this.motes[i]!;
      const nx = (((m.x + time * m.speedX * motionScale) % 1) + 1) % 1;
      const ny = (((m.y + time * m.speedY * motionScale) % 1) + 1) % 1;
      const px = box.x + nx * box.w;
      const py = box.y + ny * box.h;
      const pulse = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(time * 1.4 + m.phase));
      ctx.fillStyle =
        atm.bloomWarmth > 0.5
          ? atm.washSecondaryRgba(pulse * 0.72)
          : atm.fogDensity > 0.5
            ? `rgba(250,252,250,${pulse * 0.55})`
            : atm.inkRgba(pulse * 0.36);
      ctx.beginPath();
      ctx.arc(px, py, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private sketchRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    jitter: number,
    seed: number,
    doublePass: boolean,
  ): void {
    const j = (n: number) => Math.sin(seed * 7.3 + n * 13.1) * jitter;
    const overshoot = doublePass ? 2.5 : 0;
    ctx.beginPath();
    ctx.moveTo(x - overshoot + j(1), y + j(2));
    ctx.lineTo(x + w + overshoot + j(3), y + j(4));
    ctx.lineTo(x + w + j(5), y + h + overshoot + j(6));
    ctx.lineTo(x + j(7), y + h + j(8));
    ctx.closePath();
    ctx.stroke();

    if (doublePass) {
      ctx.save();
      ctx.globalAlpha *= 0.35;
      ctx.lineWidth *= 0.7;
      ctx.beginPath();
      ctx.moveTo(x + j(9), y - overshoot + j(10));
      ctx.lineTo(x + w + j(11), y + j(12));
      ctx.lineTo(x + w + overshoot + j(13), y + h + j(14));
      ctx.lineTo(x - overshoot + j(15), y + h + j(16));
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }
  }
}
