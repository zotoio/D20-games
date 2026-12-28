import { SeededRng, clamp } from "@demos/core";
import { type BlendedAtmosphere, MECHANICS } from "../content/index.ts";
import type {
  AudioReactivityFrame,
  DrawPrimitive,
  GraphicsQuality,
  SceneSnapshot,
  TextDensity,
} from "../world/index.ts";
import {
  charcoalCircle,
  charcoalHatch,
  charcoalLine,
  charcoalRect,
  charcoalSmudge,
  createCharcoalToothPattern,
} from "./charcoal.ts";
import { SCENE_ART_REGISTRY, type StageBox, drawTitleHarbourSketch } from "./scene-art.ts";

interface DustMote {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly speedX: number;
  readonly speedY: number;
  readonly phase: number;
}

interface TrailMark {
  x: number;
  y: number;
  age: number;
  maxAge: number;
  radius: number;
  pressed: boolean;
  seed: number;
}

interface BurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  maxAge: number;
  r: number;
  accent: boolean;
}

interface RippleRing {
  nx: number;
  ny: number;
  age: number;
  maxAge: number;
  maxRadius: number;
  warm: boolean;
}

interface GuidingFilament {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  age: number;
  maxAge: number;
}

export interface InteractiveHitResult {
  readonly hit: boolean;
  readonly snappedX: number;
  readonly snappedY: number;
  readonly targetX: number;
  readonly targetY: number;
  readonly hoveredIndex: number;
}

export interface PointerRenderInput {
  readonly x: number;
  readonly y: number;
  readonly down: boolean;
  readonly active: boolean;
}

export interface PointerSpringResult {
  readonly tension: number;
  readonly hoveredIndex: number;
  readonly hoverPitch: number;
}

/**
 * Hand-drawn charcoal-on-toothy-cotton-paper + understated Munsell gouache 2D renderer.
 * Features audio-reactive ink breathing, damped analogue pointer spring & charcoal-smudge wake,
 * diegetic harbour tide-ink waveform thread, pooled feedback dust particles, and per-scene
 * Saltmere architectural illustrations.
 */
export class InkSceneRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly toothPattern: CanvasPattern | null;
  private readonly motes: readonly DustMote[];

  // Pre-allocated zero-GC ring buffers for charcoal cursor trail & interactive dust bursts
  private readonly trail: TrailMark[] = Array.from({ length: 28 }, (_, i) => ({
    x: 0,
    y: 0,
    age: 10,
    maxAge: 0.72,
    radius: 6,
    pressed: false,
    seed: i + 1,
  }));
  private trailHead = 0;
  private lastTrailX = -999;
  private lastTrailY = -999;

  private readonly particles: BurstParticle[] = Array.from({ length: 48 }, () => ({
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    age: 10,
    maxAge: 0.6,
    r: 1.5,
    accent: false,
  }));
  private particleHead = 0;

  // Pre-allocated zero-GC ring buffers for luminous ink ripples & guiding charcoal filaments
  private readonly ripples: RippleRing[] = Array.from({ length: 10 }, () => ({
    nx: 0.5,
    ny: 0.5,
    age: 10,
    maxAge: 1.2,
    maxRadius: 54,
    warm: true,
  }));
  private rippleHead = 0;

  private readonly filaments: GuidingFilament[] = Array.from({ length: 6 }, () => ({
    fromX: 0.5,
    fromY: 0.5,
    toX: 0.5,
    toY: 0.5,
    age: 10,
    maxAge: 1.35,
  }));
  private filamentHead = 0;

  // Damped analogue pointer spring in screen pixels
  private springPx = 480;
  private springPy = 270;
  private springVx = 0;
  private springVy = 0;
  private springInit = false;

  private width = 960;
  private height = 540;
  private lastDensity: TextDensity = "minimal";
  private lastHoveredIdx = -1;
  private particleRng = new SeededRng(198407);

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.toothPattern = this.ctx ? createCharcoalToothPattern(this.ctx) : null;
    const rng = new SeededRng(4182);
    const list: DustMote[] = [];
    for (let i = 0; i < 64; i++) {
      list.push({
        x: rng.next(),
        y: rng.next(),
        r: rng.range(0.9, 2.3),
        speedX: rng.range(-0.011, 0.016),
        speedY: rng.range(-0.013, 0.007),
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

  /** Converts a normalized scene coordinate [0..1] into the full-bleed open sketchbook stage area. */
  getStageRect(density: TextDensity = this.lastDensity): StageBox {
    const narrow = this.width < 680;
    const padX = Math.max(12, Math.min(36, this.width * 0.028));
    const topReserve = narrow ? 42 : 44;
    const bottomReserve =
      density === "minimal"
        ? narrow
          ? 182
          : 176
        : density === "balanced"
          ? narrow
            ? 216
            : 210
          : narrow
            ? 256
            : 248;
    const availW = Math.max(240, this.width - padX * 2);
    const availH = Math.max(200, this.height - topReserve - bottomReserve);
    const maxW = Math.min(availW, availH * 1.9);
    const x = (this.width - maxW) * 0.5;
    return { x, y: topReserve, w: maxW, h: availH };
  }

  /**
   * Generous ~68–76px forgiving hit-test + magnetic target lookup across all scene primitives.
   * Ensures zero finicky misses on mouse or touchscreen and identifies the active focal target.
   */
  resolveInteractiveHit(snapshot: SceneSnapshot, nx: number, ny: number): InteractiveHitResult {
    const box = this.getStageRect(this.lastDensity);
    const padX = Math.max(0.036, 32 / Math.max(240, box.w));
    const padY = Math.max(0.042, 32 / Math.max(200, box.h));
    const minCircleR = Math.max(0.072, 38 / Math.max(200, Math.min(box.w, box.h)));

    let focalX = 0.5;
    let focalY = 0.5;
    let bestFocalScore = -1;

    let hitIdx = -1;
    let hitDist = Infinity;
    let snappedX = nx;
    let snappedY = ny;

    for (let i = snapshot.primitives.length - 1; i >= 0; i--) {
      const p = snapshot.primitives[i]!;
      if (p.kind === "rect") {
        if (p.w >= 0.55 && p.h >= 0.45) continue;
        const cx = p.x + p.w * 0.5;
        const cy = p.y + p.h * 0.5;
        const score = (p.active ? 3.5 : p.fill === "accent" ? 2.4 : p.label ? 1.5 : 0.7);
        if (score > bestFocalScore) {
          bestFocalScore = score;
          focalX = cx;
          focalY = cy;
        }
        const insideExact = nx >= p.x && nx <= p.x + p.w && ny >= p.y && ny <= p.y + p.h;
        const insideGenerous =
          nx >= p.x - padX && nx <= p.x + p.w + padX && ny >= p.y - padY && ny <= p.y + p.h + padY;
        if (insideExact || insideGenerous) {
          const d = Math.hypot(nx - cx, ny - cy) * (insideExact ? 0.5 : 1);
          if (d < hitDist) {
            hitDist = d;
            hitIdx = i;
            snappedX = insideExact ? nx : clamp(nx, p.x + p.w * 0.18, p.x + p.w * 0.82);
            snappedY = insideExact ? ny : clamp(ny, p.y + p.h * 0.18, p.y + p.h * 0.82);
          }
        }
      } else if (p.kind === "circle") {
        if (!p.fill && p.r > 0.14) continue;
        const score = (p.active ? 3.8 : p.fill === "accent" ? 2.6 : p.label ? 1.7 : 0.9);
        if (score > bestFocalScore) {
          bestFocalScore = score;
          focalX = p.x;
          focalY = p.y;
        }
        const d = Math.hypot(nx - p.x, ny - p.y);
        const radius = Math.max(minCircleR, p.r * 1.45);
        if (d <= radius && d < hitDist) {
          hitDist = d;
          hitIdx = i;
          // Soft magnetic snap onto circle center when near the rim
          snappedX = d <= p.r * 0.85 ? nx : p.x + (nx - p.x) * 0.35;
          snappedY = d <= p.r * 0.85 ? ny : p.y + (ny - p.y) * 0.35;
        }
      }
    }

    return {
      hit: hitIdx >= 0,
      snappedX: clamp(snappedX, 0.02, 0.98),
      snappedY: clamp(snappedY, 0.02, 0.98),
      targetX: clamp(focalX, 0.08, 0.92),
      targetY: clamp(focalY, 0.12, 0.88),
      hoveredIndex: hitIdx,
    };
  }

  /** Spawns an expanding warm luminous charcoal-gold halo ripple (musical beckon or click bloom). */
  spawnBeckonRipple(nx: number, ny: number, warm = true, maxRadius = 64): void {
    const r = this.ripples[this.rippleHead]!;
    this.rippleHead = (this.rippleHead + 1) % this.ripples.length;
    r.nx = clamp(nx, 0.02, 0.98);
    r.ny = clamp(ny, 0.02, 0.98);
    r.age = 0;
    r.maxAge = warm ? 1.45 : 0.95;
    r.maxRadius = maxRadius;
    r.warm = warm;
  }

  /** Spawns a curving charcoal filament + drifting golden motes guiding the eye from an off-target click to the active target. */
  spawnGuidingFilament(fromX: number, fromY: number, toX: number, toY: number): void {
    this.spawnBeckonRipple(fromX, fromY, false, 44);
    this.spawnBeckonRipple(toX, toY, true, 68);
    const f = this.filaments[this.filamentHead]!;
    this.filamentHead = (this.filamentHead + 1) % this.filaments.length;
    f.fromX = clamp(fromX, 0.02, 0.98);
    f.fromY = clamp(fromY, 0.02, 0.98);
    f.toX = clamp(toX, 0.04, 0.96);
    f.toY = clamp(toY, 0.06, 0.94);
    f.age = 0;
    f.maxAge = 1.4;
  }

  clientToNormalized(clientX: number, clientY: number): [number, number] {
    const bounds = this.canvas.getBoundingClientRect();
    const localX = clientX - bounds.left;
    const localY = clientY - bounds.top;
    const rect = this.getStageRect(this.lastDensity);
    return [
      clamp((localX - rect.x) / Math.max(1, rect.w), 0, 1),
      clamp((localY - rect.y) / Math.max(1, rect.h), 0, 1),
    ];
  }

  /** Clears transient ripples & guiding filaments cleanly on scene/page transitions. */
  clearTransientEffects(): void {
    for (const r of this.ripples) r.age = r.maxAge;
    for (const f of this.filaments) f.age = f.maxAge;
  }

  /** Spawns a subtle charcoal-dust & Munsell gouache feedback burst at a normalized stage coordinate. */
  spawnInteractionBurst(nx: number, ny: number, accent = true, count = 9): void {
    const box = this.getStageRect(this.lastDensity);
    const cx = box.x + nx * box.w;
    const cy = box.y + ny * box.h;
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleHead]!;
      this.particleHead = (this.particleHead + 1) % this.particles.length;
      const a = (i / count) * Math.PI * 2 + this.particleRng.range(-0.35, 0.35);
      const speed = this.particleRng.range(22, 68);
      p.x = cx;
      p.y = cy;
      p.vx = Math.cos(a) * speed;
      p.vy = Math.sin(a) * speed - 8;
      p.age = 0;
      p.maxAge = this.particleRng.range(0.38, 0.72);
      p.r = this.particleRng.range(1.1, 2.8);
      p.accent = accent && i % 2 === 0;
    }
  }

  private stepSpringAndTrail(
    dt: number,
    box: StageBox,
    pointer: PointerRenderInput,
    reducedMotion: boolean,
  ): number {
    const targetX = box.x + pointer.x * box.w;
    const targetY = box.y + pointer.y * box.h;
    if (!this.springInit) {
      this.springPx = targetX;
      this.springPy = targetY;
      this.springInit = true;
    }

    const safeDt = clamp(dt, 0, 0.06);
    if (reducedMotion) {
      this.springPx = targetX;
      this.springPy = targetY;
      this.springVx = 0;
      this.springVy = 0;
    } else if (safeDt > 0) {
      // Weighted analogue spring-damper physics (feels like dragging warm charcoal or brass over cotton paper)
      const stiffness = pointer.down ? 135 : 190;
      const damping = pointer.down ? 17.5 : 22;
      const ax = (targetX - this.springPx) * stiffness - this.springVx * damping;
      const ay = (targetY - this.springPy) * stiffness - this.springVy * damping;
      this.springVx += ax * safeDt;
      this.springVy += ay * safeDt;
      this.springPx += this.springVx * safeDt;
      this.springPy += this.springVy * safeDt;
    }

    for (const m of this.trail) {
      if (m.age < m.maxAge) m.age += safeDt;
    }
    for (const p of this.particles) {
      if (p.age < p.maxAge) {
        p.age += safeDt;
        p.x += p.vx * safeDt;
        p.y += p.vy * safeDt;
        p.vx *= Math.exp(-safeDt * 3.8);
        p.vy *= Math.exp(-safeDt * 3.8);
      }
    }
    for (const r of this.ripples) {
      if (r.age < r.maxAge) r.age += safeDt;
    }
    for (const f of this.filaments) {
      if (f.age < f.maxAge) f.age += safeDt;
    }

    const dist = Math.hypot(this.springPx - this.lastTrailX, this.springPy - this.lastTrailY);
    if (!reducedMotion && pointer.active && dist >= (pointer.down ? 5 : 9)) {
      const m = this.trail[this.trailHead]!;
      this.trailHead = (this.trailHead + 1) % this.trail.length;
      m.x = this.springPx;
      m.y = this.springPy;
      m.age = 0;
      m.maxAge = pointer.down ? 0.85 : 0.62;
      const spd = Math.hypot(this.springVx, this.springVy);
      m.radius = clamp((pointer.down ? 8.5 : 5.5) + spd * 0.008, 4.5, 16);
      m.pressed = pointer.down;
      m.seed = (m.seed + 7) % 997;
      this.lastTrailX = this.springPx;
      this.lastTrailY = this.springPy;
    }

    const stretch = Math.hypot(targetX - this.springPx, targetY - this.springPy);
    return pointer.down ? clamp(stretch / 42, 0, 1) : 0;
  }

  draw(
    dt: number,
    page: "title" | "play" | "ending",
    snapshot: SceneSnapshot,
    atm: BlendedAtmosphere,
    audio: AudioReactivityFrame,
    pointer: PointerRenderInput,
    time: number,
    dyslexiaFont: boolean,
    highContrast: boolean,
    reducedMotion: boolean,
    quality: GraphicsQuality,
    textDensity: TextDensity,
    transitionAlpha: number,
    actBanner: { readonly text: string; readonly alpha: number } | null,
    marginHint: string | null,
  ): PointerSpringResult {
    this.lastDensity = textDensity;
    const ctx = this.ctx;
    if (!ctx) return { tension: 0, hoveredIndex: -1, hoverPitch: 0.5 };

    ctx.clearRect(0, 0, this.width, this.height);
    const baseBox = this.getStageRect(textDensity);
    const motionScale = reducedMotion ? 0.08 : 1;
    const breatheAmp = reducedMotion || quality === "standard" ? 0 : quality === "ultra" ? 1.5 + audio.bass * 1.8 : 0.9;
    const box: StageBox = {
      x: baseBox.x + Math.sin(time * 0.58) * breatheAmp,
      y: baseBox.y + Math.cos(time * 0.46) * breatheAmp,
      w: baseBox.w,
      h: baseBox.h,
    };

    const hitInfo = page === "play" ? this.resolveInteractiveHit(snapshot, pointer.x, pointer.y) : null;
    // Soft magnetic pull toward the active focal target when pointer glides nearby
    let magnetPointer = pointer;
    if (hitInfo && pointer.active && !reducedMotion) {
      const distToFocal = Math.hypot(pointer.x - hitInfo.targetX, pointer.y - hitInfo.targetY);
      if (distToFocal > 0.006 && distToFocal < 0.14) {
        const pull = (1 - distToFocal / 0.14) * 0.22;
        magnetPointer = {
          ...pointer,
          x: pointer.x + (hitInfo.targetX - pointer.x) * pull,
          y: pointer.y + (hitInfo.targetY - pointer.y) * pull,
        };
      }
    }

    const tension = this.stepSpringAndTrail(dt, box, magnetPointer, reducedMotion);

    // Title & Ending screens show the welcoming, non-confronting Saltmere Harbour charcoal sketch!
    if (page === "title" || page === "ending") {
      drawTitleHarbourSketch(ctx, this.width, this.height, atm, audio, time, pointer.x, pointer.y, reducedMotion);
      this.drawAmbientMotes(ctx, { x: 0, y: 0, w: this.width, h: this.height }, atm, audio, time, reducedMotion, quality);
      this.drawRipplesAndFilaments(ctx, { x: 0, y: 0, w: this.width, h: this.height }, atm, time, reducedMotion);
      this.drawCharcoalCursorTrail(ctx, atm, magnetPointer, reducedMotion, highContrast);
      this.drawTideInkWaveform(
        ctx,
        { x: Math.max(24, this.width * 0.08), y: 0, w: this.width - Math.max(48, this.width * 0.16), h: this.height - 14 },
        atm,
        audio,
        time,
        reducedMotion,
      );
      if (transitionAlpha > 0.01) {
        this.drawInkWashVeil(ctx, atm, transitionAlpha);
      }
      this.lastHoveredIdx = -1;
      return { tension, hoveredIndex: -1, hoverPitch: 0.5 };
    }

    const hoveredIndex = hitInfo ? hitInfo.hoveredIndex : -1;
    const hoverPitch = hoveredIndex >= 0 ? clamp(pointer.x, 0, 1) : 0.5;
    this.lastHoveredIdx = hoveredIndex;

    const jitter = atm.inkJitter * (reducedMotion ? 0.12 : 1) + audio.mid * 0.25 * motionScale;
    const inkBreath = 1 + audio.mid * 0.28 * motionScale;
    const fontFamily = dyslexiaFont
      ? '"Barlow Condensed", "Verdana", "Trebuchet MS", sans-serif'
      : '"IBM Plex Mono", ui-monospace, monospace';

    // 1. Open full-bleed cotton paper sketchbook — zero rectangular box frame!
    // Handcrafted Saltmere architectural & environmental charcoal illustration breathes directly on the paper
    ctx.save();
    SCENE_ART_REGISTRY[snapshot.id]({
      ctx,
      box,
      snapshot,
      atm,
      audio,
      time,
      reducedMotion,
      highContrast,
    });
    ctx.restore();

    const fillStyleFor = (fill: string | undefined, alpha: number): string => {
      switch (fill) {
        case "paper":
          return highContrast ? `rgba(252,250,245,${alpha})` : `rgba(248,244,235,${alpha * 0.78})`;
        case "wash":
          return atm.washPrimaryRgba(alpha * 0.46);
        case "wash2":
          return atm.washSecondaryRgba(alpha * 0.46);
        case "ink":
          return atm.inkRgba(alpha * 0.78);
        case "accent":
          return atm.accentRgba(alpha * 0.48);
        case "danger":
          return atm.dangerRgba(alpha * 0.48);
        case "void":
          return atm.inkRgba(alpha * 0.12);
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

    // 3. Draw every interactive primitive in authentic charcoal-sketch style + warm analogue hover luminescence
    for (let idx = 0; idx < snapshot.primitives.length; idx++) {
      const p: DrawPrimitive = snapshot.primitives[idx]!;
      const isHovered = idx === hoveredIndex;
      ctx.save();

      if (p.kind === "wash_bloom") {
        const cx = box.x + p.x * box.w;
        const cy = box.y + p.y * box.h;
        const rad = p.r * Math.min(box.w, box.h) * (1 + audio.mid * 0.18 * motionScale + audio.bass * 0.08 * motionScale);
        const c =
          p.tone === "danger"
            ? atm.dangerRgba(p.alpha * 0.85)
            : p.tone === "secondary"
              ? atm.washSecondaryRgba(p.alpha * 0.85)
              : atm.washPrimaryRgba(p.alpha * 0.85);
        const edgeC =
          p.tone === "danger"
            ? atm.dangerRgba(p.alpha * 0.32)
            : p.tone === "secondary"
              ? atm.washSecondaryRgba(p.alpha * 0.32)
              : atm.washPrimaryRgba(p.alpha * 0.32);
        charcoalSmudge(ctx, cx, cy, rad, c, edgeC);
      } else if (p.kind === "rect") {
        const fallOffset = (p.fallen ?? 0) * 18;
        const rx = box.x + p.x * box.w;
        const ry = box.y + p.y * box.h + fallOffset;
        const rw = p.w * box.w;
        const rh = p.h * box.h;
        const alpha = p.alpha ?? 0.85;
        const isContainerPlate = p.w >= 0.34 && p.h >= 0.24 && !p.sublabel;

        if (isHovered || p.active) {
          // Warm understated Munsell gouache & charcoal luminescence under hovered/active target
          const pulse = 0.5 + 0.5 * Math.sin(time * 2.4 * motionScale + idx);
          charcoalSmudge(
            ctx,
            rx + rw * 0.5,
            ry + rh * 0.5,
            Math.max(rw, rh) * (0.68 + audio.mid * 0.12),
            atm.washSecondaryRgba((isHovered ? 0.26 : 0.14 + pulse * 0.08) + audio.mid * 0.08),
            atm.accentRgba(0.04),
          );
        }

        if (p.fill) {
          // Soft charcoal smudge shadow under foreground cards
          if (quality === "ultra" && p.fill !== "void" && !isContainerPlate) {
            ctx.fillStyle = atm.inkRgba(0.075);
            ctx.fillRect(rx + 3.5, ry + 4.5, rw, rh);
          }
          ctx.fillStyle = fillStyleFor(p.fill, alpha);
          ctx.fillRect(rx, ry, rw, rh);

          // Apply toothy charcoal paper grain texture over fills so paper tooth breaks through darks
          if (this.toothPattern && p.fill !== "paper") {
            ctx.save();
            ctx.globalAlpha = 0.65;
            ctx.fillStyle = this.toothPattern;
            ctx.fillRect(rx, ry, rw, rh);
            ctx.restore();
          }

          // Hand-sketched diagonal charcoal hatching on voids, dark ink blocks & subtle shadows
          if (p.fill === "void" || p.fill === "ink" || p.fill === "danger") {
            charcoalHatch(ctx, rx + 2, ry + 2, rw - 4, rh - 4, atm.inkHex, {
              spacing: p.fill === "ink" ? 6 : 8,
              alpha: p.fill === "void" ? 0.16 : 0.14,
              cross: p.fill === "void",
              seed: idx + 11,
            });
          } else if (!isContainerPlate && quality !== "standard") {
            // Subtle bottom-edge pencil shading on paper tiles/cards
            charcoalHatch(ctx, rx + 2, ry + rh * 0.78, rw - 4, rh * 0.2, atm.inkHex, {
              spacing: 9,
              alpha: 0.07,
              angleDeg: -26,
              seed: idx + 41,
            });
          }
        }

        if (p.stroke) {
          const strokeCol =
            isHovered || p.active ? atm.accentHex : atm.inkRgba(highContrast ? 0.94 : 0.72);
          const strokeW = (isHovered ? 2.3 : p.active ? 2.1 : highContrast ? 1.85 : 1.35) * inkBreath;
          charcoalRect(ctx, {
            x: rx,
            y: ry,
            w: rw,
            h: rh,
            strokeColor: strokeCol,
            smudgeColor: atm.inkRgba(0.32),
            width: strokeW,
            jitter,
            seed: idx + 1,
            dashed: p.dashed,
            doublePass: quality === "ultra" && !p.dashed,
          });
        }

        if (p.label) {
          ctx.fillStyle = isContainerPlate ? atm.inkMutedHex : atm.inkHex;
          ctx.font = `600 ${Math.max(10.5, Math.min(isContainerPlate ? 11.5 : 13.5, box.w * 0.0135))}px ${fontFamily}`;
          ctx.textAlign = "center";
          ctx.textBaseline = isContainerPlate ? "top" : "middle";
          ctx.fillText(
            p.label,
            rx + rw * 0.5,
            isContainerPlate ? ry + 9 : ry + rh * (p.sublabel ? 0.42 : 0.5),
            rw - 14,
          );
        }
        if (p.sublabel) {
          ctx.fillStyle = atm.inkMutedHex;
          ctx.font = `500 ${Math.max(10, Math.min(11.5, box.w * 0.0115))}px ${fontFamily}`;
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
          if (quality === "ultra" && (p.active || isHovered)) {
            charcoalSmudge(
              ctx,
              cx,
              cy,
              rad * (2.0 + audio.mid * 0.35),
              atm.washSecondaryRgba(isHovered ? 0.34 : 0.24),
              atm.accentRgba(0.06),
            );
          }
          ctx.fillStyle = fillStyleFor(p.fill, alpha);
          ctx.beginPath();
          ctx.arc(cx, cy, rad, 0, Math.PI * 2);
          ctx.fill();
          if (this.toothPattern && p.fill !== "paper") {
            ctx.save();
            ctx.beginPath();
            ctx.arc(cx, cy, rad, 0, Math.PI * 2);
            ctx.clip();
            ctx.globalAlpha = 0.6;
            ctx.fillStyle = this.toothPattern;
            ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
            ctx.restore();
          }
        }
        if (p.stroke) {
          charcoalCircle(ctx, cx, cy, rad, {
            strokeColor: isHovered || p.active ? atm.accentHex : atm.inkRgba(highContrast ? 0.95 : 0.74),
            smudgeColor: atm.inkRgba(0.32),
            width: (isHovered ? 2.4 : p.active ? 2.2 : 1.45) * inkBreath,
            jitter: jitter * 0.9,
            seed: idx + 5,
            dashed: p.dashed,
            doublePass: quality === "ultra" && !p.dashed,
          });
        }
        if (p.label) {
          ctx.fillStyle = p.fill === "ink" ? atm.paperHex : atm.inkHex;
          ctx.font = `600 ${Math.max(10, Math.min(12, box.w * 0.0118))}px ${fontFamily}`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(p.label, cx, cy);
        }
      } else if (p.kind === "line") {
        const x1 = box.x + p.x1 * box.w;
        const y1 = box.y + p.y1 * box.h;
        const x2 = box.x + p.x2 * box.w;
        const y2 = box.y + p.y2 * box.h;
        charcoalLine(ctx, x1, y1, x2, y2, {
          color: strokeStyleFor(p.tone, p.alpha ?? 0.82),
          smudgeColor: strokeStyleFor(p.tone, (p.alpha ?? 0.82) * 0.45),
          width: (p.width ?? 2) * inkBreath,
          jitter: jitter * 0.85,
          seed: idx + 19,
          dashed: p.dashed,
          curve: p.curve ? p.curve * box.h : 0,
          dryBrush: quality === "ultra",
        });
      } else if (p.kind === "beam") {
        // Volumetric Fresnel lighthouse beam expanding gently with bass & mid
        const ox = box.x + p.ox * box.w;
        const oy = box.y + p.oy * box.h;
        const len = p.length * Math.min(box.w, box.h) * (1 + audio.bass * 0.1 * motionScale);
        const spread = p.spread * (1 + audio.mid * 0.08 * motionScale);
        const outerGrad = ctx.createRadialGradient(ox, oy, 6, ox, oy, len);
        outerGrad.addColorStop(
          0,
          p.hot ? atm.dangerRgba(p.alpha * (1.35 + audio.mid * 0.25)) : atm.washSecondaryRgba(p.alpha * (1.2 + audio.mid * 0.25)),
        );
        outerGrad.addColorStop(0.55, p.hot ? atm.dangerRgba(p.alpha * 0.42) : atm.washPrimaryRgba(p.alpha * 0.32));
        outerGrad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = outerGrad;
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.arc(ox, oy, len, p.angle - spread, p.angle + spread);
        ctx.closePath();
        ctx.fill();

        // Charcoal ray edges framing the lantern beam like a hand-drawn coastal engraving
        charcoalLine(ctx, ox, oy, ox + Math.cos(p.angle - spread) * len * 0.82, oy + Math.sin(p.angle - spread) * len * 0.82, {
          color: atm.inkRgba(0.18),
          width: 1.0,
          dashed: true,
          seed: 77,
          dryBrush: false,
        });
        charcoalLine(ctx, ox, oy, ox + Math.cos(p.angle + spread) * len * 0.82, oy + Math.sin(p.angle + spread) * len * 0.82, {
          color: atm.inkRgba(0.18),
          width: 1.0,
          dashed: true,
          seed: 78,
          dryBrush: false,
        });

        if (quality === "ultra") {
          const innerGrad = ctx.createRadialGradient(ox, oy, 4, ox, oy, len * 0.84);
          innerGrad.addColorStop(0, `rgba(255,248,230,${0.62 + audio.mid * 0.16})`);
          innerGrad.addColorStop(0.45, p.hot ? atm.dangerRgba(0.26) : "rgba(248,238,214,0.20)");
          innerGrad.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = innerGrad;
          ctx.beginPath();
          ctx.moveTo(ox, oy);
          ctx.arc(ox, oy, len * 0.84, p.angle - spread * 0.44, p.angle + spread * 0.44);
          ctx.closePath();
          ctx.fill();
        }
      } else if (p.kind === "ripple") {
        // Multi-harmonic hand-sketched echo-contour rings expanding on high/transient
        const cx = box.x + p.x * box.w;
        const cy = box.y + p.y * box.h;
        const rad = p.r * Math.min(box.w, box.h) * (1 + audio.transient * 0.18 * motionScale);
        charcoalCircle(ctx, cx, cy, rad, {
          strokeColor: strokeStyleFor(p.tone, p.alpha * 0.9),
          smudgeColor: strokeStyleFor(p.tone, p.alpha * 0.35),
          width: 1.75 + audio.high * 0.7,
          jitter: jitter * 1.1,
          seed: idx + 31,
          doublePass: quality === "ultra",
        });
        if (quality === "ultra") {
          charcoalCircle(ctx, cx, cy, Math.max(4, rad * 0.78), {
            strokeColor: strokeStyleFor(p.tone, p.alpha * 0.46),
            width: 1.0,
            dashed: true,
            seed: idx + 37,
          });
          if (audio.transient > 0.15 || audio.high > 0.25) {
            charcoalCircle(ctx, cx, cy, rad * (1.16 + audio.high * 0.14), {
              strokeColor: strokeStyleFor(p.tone, p.alpha * (0.28 + audio.transient * 0.35)),
              width: 0.9,
              dashed: true,
              seed: idx + 43,
            });
          }
        }
      } else if (p.kind === "text") {
        const tx = box.x + p.x * box.w;
        const ty = box.y + p.y * box.h;
        const sizePx = p.size === "lg" ? 15.5 : p.size === "md" ? 12.5 : 10.5;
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

    // 4. Living diegetic gesture cue (breathing charcoal-gold halo + subtle animated gesture motes)
    if (hitInfo && !snapshot.readyToResolve) {
      this.drawDiegeticGestureCue(
        ctx,
        box,
        hitInfo.targetX,
        hitInfo.targetY,
        MECHANICS[snapshot.id].gestureHint,
        atm,
        audio,
        time,
        reducedMotion,
      );
    }

    // 5. Gentle diegetic affordance whisper tucked cleanly inside the open top-right paper margin
    if (marginHint && !snapshot.readyToResolve) {
      const whisperAlpha = 0.48 + 0.16 * Math.sin(time * 1.8 * motionScale);
      ctx.save();
      ctx.font = `500 10.5px ${fontFamily}`;
      ctx.fillStyle = atm.inkRgba(whisperAlpha);
      ctx.textAlign = "right";
      ctx.textBaseline = "top";
      ctx.fillText(marginHint, box.x + box.w - 10, box.y + 4);
      ctx.restore();
    }

    // 6. Luminous ink-and-paper beckon ripples & off-target guiding charcoal filaments
    this.drawRipplesAndFilaments(ctx, box, atm, time, reducedMotion);

    // 7. Salt-spray & charcoal-dust ambient motes reacting to audio high/transient/bass
    this.drawAmbientMotes(ctx, box, atm, audio, time, reducedMotion, quality);

    // 8. Interactive charcoal-dust & gouache-petal feedback particles
    this.drawBurstParticles(ctx, atm);

    // 9. Ephemeral charcoal-smudge cursor trail & weighted analogue drag-tension tether
    this.drawCharcoalCursorTrail(ctx, atm, magnetPointer, reducedMotion, highContrast);

    // 10. Diegetic live harbour tide-ink waveform thread floating softly above the bottom wash
    this.drawTideInkWaveform(ctx, box, atm, audio, time, reducedMotion);

    // 9. Subtle non-blocking Act transition whisper on canvas
    if (actBanner && actBanner.alpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = actBanner.alpha;
      ctx.font = `600 12px ${fontFamily}`;
      ctx.fillStyle = atm.inkHex;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(actBanner.text, box.x + box.w * 0.5, box.y + 12);
      ctx.restore();
    }

    // 10. Silky ink-wash scene crossfade veil
    if (transitionAlpha > 0.01) {
      this.drawInkWashVeil(ctx, atm, transitionAlpha);
    }

    return { tension, hoveredIndex, hoverPitch };
  }

  private drawAmbientMotes(
    ctx: CanvasRenderingContext2D,
    box: StageBox,
    atm: BlendedAtmosphere,
    audio: AudioReactivityFrame,
    time: number,
    reducedMotion: boolean,
    quality: GraphicsQuality,
  ): void {
    const count = quality === "ultra" ? this.motes.length : quality === "high" ? 32 : 12;
    const motionScale = reducedMotion ? 0.05 : 1;
    const swell = (audio.bass * 0.018 + audio.transient * 0.012) * motionScale;
    const shimmer = 1 + (audio.high * 0.55 + audio.transient * 0.45) * motionScale;

    ctx.save();
    for (let i = 0; i < count; i++) {
      const m = this.motes[i]!;
      const nx = (((m.x + time * m.speedX * motionScale + Math.sin(time * 0.8 + m.phase) * swell) % 1) + 1) % 1;
      const ny = (((m.y + time * m.speedY * motionScale - audio.high * 0.01 * motionScale) % 1) + 1) % 1;
      const px = box.x + nx * box.w;
      const py = box.y + ny * box.h;
      const pulse = clamp((0.22 + 0.34 * (0.5 + 0.5 * Math.sin(time * 1.4 + m.phase))) * shimmer, 0, 0.9);
      ctx.fillStyle =
        atm.bloomWarmth > 0.5
          ? atm.washSecondaryRgba(pulse * 0.68)
          : atm.fogDensity > 0.5
            ? `rgba(250,252,248,${pulse * 0.52})`
            : atm.inkRgba(pulse * 0.38);
      ctx.beginPath();
      ctx.arc(px, py, m.r * (0.9 + audio.high * 0.35 * motionScale), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawDiegeticGestureCue(
    ctx: CanvasRenderingContext2D,
    box: StageBox,
    tx: number,
    ty: number,
    gesture: "tap" | "hold" | "drag" | "trace" | "tune",
    atm: BlendedAtmosphere,
    audio: AudioReactivityFrame,
    time: number,
    reducedMotion: boolean,
  ): void {
    const cx = box.x + tx * box.w;
    const cy = box.y + ty * box.h;
    const m = reducedMotion ? 0.12 : 1;
    const pulse = 0.5 + 0.5 * Math.sin(time * 2.1 * m);
    const haloR = 30 + pulse * 10 + audio.breath * 8 + audio.mid * 8;

    ctx.save();
    // Warm breathing charcoal-gold aura halo inviting the player effortlessly
    const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, haloR * 1.45);
    glow.addColorStop(0, atm.washSecondaryRgba(0.22 + pulse * 0.1 + audio.mid * 0.1));
    glow.addColorStop(0.55, atm.accentRgba(0.08 + pulse * 0.05));
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, haloR * 1.45, 0, Math.PI * 2);
    ctx.fill();

    // Gesture-specific animated diegetic charcoal-gold motion (obvious at a glance without tutorial text)
    if (gesture === "tap") {
      const ringPhase = (time * 0.65 * m) % 1;
      const ringR = 14 + ringPhase * 28;
      charcoalCircle(ctx, cx, cy, ringR, {
        strokeColor: atm.accentRgba((1 - ringPhase) * 0.42),
        width: 1.15,
        dashed: true,
        seed: 401,
      });
    } else if (gesture === "hold") {
      const gather = 1 - ((time * 0.5 * m) % 1);
      charcoalCircle(ctx, cx, cy, 14 + gather * 26, {
        strokeColor: atm.washSecondaryRgba(0.45 * (1 - gather * 0.6)),
        width: 1.35,
        seed: 402,
      });
    } else if (gesture === "drag" || gesture === "trace") {
      // Gentle drifting arc of 4 charcoal-gold motes gliding gracefully across the target
      for (let i = 0; i < 4; i++) {
        const u = ((time * 0.48 * m + i * 0.25) % 1);
        const mx = cx - 28 + u * 56;
        const my = cy - Math.sin(u * Math.PI) * 14;
        const a = Math.sin(u * Math.PI) * 0.58;
        ctx.fillStyle = i % 2 === 0 ? atm.accentRgba(a) : atm.washSecondaryRgba(a * 1.15);
        ctx.beginPath();
        ctx.arc(mx, my, 2.2 + a * 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (gesture === "tune") {
      // Subtle breathing left/right balance arc
      const sway = Math.sin(time * 2.0 * m) * 24;
      charcoalLine(ctx, cx - 26, cy + 26, cx + 26, cy + 26, {
        color: atm.inkRgba(0.24),
        width: 1.0,
        dashed: true,
        seed: 405,
        dryBrush: false,
      });
      ctx.fillStyle = atm.accentRgba(0.62);
      ctx.beginPath();
      ctx.arc(cx + sway, cy + 26, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Two gentle orbiting charcoal-amber dust motes around the living subject
    for (let k = 0; k < 2; k++) {
      const ang = time * (0.9 + k * 0.35) * m + k * Math.PI;
      const ox = cx + Math.cos(ang) * (haloR * 0.72);
      const oy = cy + Math.sin(ang) * (haloR * 0.48);
      ctx.fillStyle = atm.washSecondaryRgba(0.45 + pulse * 0.25);
      ctx.beginPath();
      ctx.arc(ox, oy, 1.9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawRipplesAndFilaments(
    ctx: CanvasRenderingContext2D,
    box: StageBox,
    atm: BlendedAtmosphere,
    time: number,
    reducedMotion: boolean,
  ): void {
    ctx.save();
    // 1. Expanding luminous ink-and-paper beckon / click ripples
    for (const r of this.ripples) {
      if (r.age >= r.maxAge) continue;
      const u = clamp(r.age / r.maxAge, 0, 1);
      const ease = 1 - (1 - u) * (1 - u);
      const fade = (1 - u) * (1 - u);
      const cx = box.x + r.nx * box.w;
      const cy = box.y + r.ny * box.h;
      const rad = 10 + ease * r.maxRadius;

      const grad = ctx.createRadialGradient(cx, cy, rad * 0.25, cx, cy, rad);
      grad.addColorStop(0, "rgba(0,0,0,0)");
      grad.addColorStop(0.75, r.warm ? atm.washSecondaryRgba(fade * 0.22) : atm.washPrimaryRgba(fade * 0.18));
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();

      charcoalCircle(ctx, cx, cy, rad * 0.86, {
        strokeColor: r.warm ? atm.accentRgba(fade * 0.56) : atm.inkRgba(fade * 0.36),
        width: 1.2,
        dashed: !r.warm,
        seed: 511,
      });
    }

    // 2. Curving charcoal guiding filaments + drifting warm motes from off-target clicks to active subject
    for (const f of this.filaments) {
      if (f.age >= f.maxAge) continue;
      const u = clamp(f.age / f.maxAge, 0, 1);
      const fade = Math.sin(u * Math.PI);
      const x1 = box.x + f.fromX * box.w;
      const y1 = box.y + f.fromY * box.h;
      const x2 = box.x + f.toX * box.w;
      const y2 = box.y + f.toY * box.h;
      const mx = (x1 + x2) * 0.5 + (y1 - y2) * 0.16;
      const my = (y1 + y2) * 0.5 + (x2 - x1) * 0.16 - 18;

      ctx.strokeStyle = atm.inkRgba(fade * 0.26);
      ctx.lineWidth = 1.1;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(mx, my, x2, y2);
      ctx.stroke();
      ctx.setLineDash([]);

      // 4 drifting warm golden-charcoal motes gliding along the Bezier toward the target
      if (!reducedMotion) {
        for (let m = 0; m < 4; m++) {
          const t = clamp(u * 1.25 - m * 0.12, 0, 1);
          const inv = 1 - t;
          const px = inv * inv * x1 + 2 * inv * t * mx + t * t * x2;
          const py = inv * inv * y1 + 2 * inv * t * my + t * t * y2;
          const ma = Math.sin(t * Math.PI) * fade * 0.78;
          ctx.fillStyle = m % 2 === 0 ? atm.accentRgba(ma) : atm.washSecondaryRgba(ma * 1.1);
          ctx.beginPath();
          ctx.arc(px, py, 2.4 + Math.sin(time * 6 + m) * 0.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  private drawBurstParticles(ctx: CanvasRenderingContext2D, atm: BlendedAtmosphere): void {
    ctx.save();
    for (const p of this.particles) {
      if (p.age >= p.maxAge) continue;
      const life = 1 - p.age / p.maxAge;
      ctx.fillStyle = p.accent ? atm.accentRgba(life * 0.65) : atm.inkRgba(life * 0.5);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (0.5 + life * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawCharcoalCursorTrail(
    ctx: CanvasRenderingContext2D,
    atm: BlendedAtmosphere,
    pointer: PointerRenderInput,
    reducedMotion: boolean,
    highContrast: boolean,
  ): void {
    if (reducedMotion) return;
    ctx.save();
    // Ephemeral charcoal smudge & graphite dust marks dissolving into cotton-paper tooth
    for (const m of this.trail) {
      if (m.age >= m.maxAge) continue;
      const life = 1 - m.age / m.maxAge;
      const fade = life * life;
      const a = fade * (m.pressed ? 0.22 : 0.11) * (highContrast ? 1.4 : 1);
      charcoalSmudge(
        ctx,
        m.x,
        m.y,
        m.radius * (1.25 - fade * 0.25),
        m.pressed ? atm.inkRgba(a) : atm.inkRgba(a * 0.85),
        atm.washPrimaryRgba(a * 0.3),
      );
      // Tiny dry-brush graphite tooth speckles
      ctx.fillStyle = atm.inkRgba(fade * (m.pressed ? 0.36 : 0.2));
      const ox = Math.sin(m.seed * 3.1) * m.radius * 0.55;
      const oy = Math.cos(m.seed * 5.7) * m.radius * 0.55;
      ctx.fillRect(m.x + ox, m.y + oy, 1.5, 1.5);
    }

    // Subtle weighted charcoal nib & drag-tension tether when pointer is active over canvas
    if (pointer.active) {
      const box = this.getStageRect(this.lastDensity);
      const rawX = box.x + pointer.x * box.w;
      const rawY = box.y + pointer.y * box.h;
      if (pointer.down && Math.hypot(rawX - this.springPx, rawY - this.springPy) > 3) {
        charcoalLine(ctx, this.springPx, this.springPy, rawX, rawY, {
          color: atm.accentRgba(0.45),
          width: 1.2,
          dashed: true,
          seed: 55,
          dryBrush: false,
        });
      }
      charcoalCircle(ctx, this.springPx, this.springPy, pointer.down ? 7 : 4.5, {
        strokeColor: pointer.down ? atm.accentRgba(0.68) : atm.inkRgba(0.32),
        width: pointer.down ? 1.5 : 1.0,
        jitter: 0.5,
        seed: 88,
      });
    }
    ctx.restore();
  }

  /**
   * Diegetic hand-inked harbour tide-ink waveform thread floating softly along the bottom canvas edge.
   * Responds in real time to AnalyserNode waveform + bass heave + breath with zero arcade VU bars.
   */
  private drawTideInkWaveform(
    ctx: CanvasRenderingContext2D,
    box: StageBox,
    atm: BlendedAtmosphere,
    audio: AudioReactivityFrame,
    time: number,
    reducedMotion: boolean,
  ): void {
    const wf = audio.waveform;
    const len = wf.length;
    if (len < 2) return;

    const pad = Math.min(28, box.w * 0.04);
    const startX = box.x + pad;
    const spanW = Math.max(40, box.w - pad * 2);
    const baseY = box.y + box.h - 8;
    const amp = reducedMotion ? 1.2 : 5.5 + audio.bass * 7.5 + audio.transient * 4.5;

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Soft watery gouache under-reflection beneath the charcoal tide thread
    ctx.strokeStyle = atm.washPrimaryRgba(0.22 + audio.mid * 0.14);
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    for (let i = 0; i < len; i++) {
      const u = i / (len - 1);
      const px = startX + u * spanW;
      const sample = wf[i]!;
      const py = baseY + 1.5 - sample * amp * 0.65;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Primary delicate hand-inked charcoal tide-thread
    ctx.strokeStyle = atm.inkRgba(0.32 + audio.rms * 0.28 + audio.breath * 0.1);
    ctx.lineWidth = 1.15 + audio.mid * 0.45;
    ctx.beginPath();
    for (let i = 0; i < len; i++) {
      const u = i / (len - 1);
      const px = startX + u * spanW;
      const heave = Math.sin(u * Math.PI * 2 + time * (reducedMotion ? 0.15 : 1.1)) * (reducedMotion ? 0.4 : 1.6);
      const py = baseY - wf[i]! * amp + heave * Math.sin(u * Math.PI);
      if (i === 0) {
        ctx.moveTo(px, py);
      } else {
        const prevU = (i - 1) / (len - 1);
        const prevX = startX + prevU * spanW;
        ctx.quadraticCurveTo(prevX, py, (prevX + px) * 0.5, py);
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  private drawInkWashVeil(ctx: CanvasRenderingContext2D, atm: BlendedAtmosphere, alpha: number): void {
    ctx.save();
    ctx.fillStyle = atm.paperHex;
    ctx.globalAlpha = clamp(alpha * 0.72, 0, 0.85);
    ctx.fillRect(0, 0, this.width, this.height);
    charcoalSmudge(
      ctx,
      this.width * 0.5,
      this.height * 0.46,
      Math.max(this.width, this.height) * 0.55,
      atm.washPrimaryRgba(alpha * 0.28),
      atm.inkRgba(alpha * 0.08),
    );
    ctx.restore();
  }

  get lastHovered(): number {
    return this.lastHoveredIdx;
  }
}
