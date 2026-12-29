import { SeededRng, clamp } from "@demos/core";
import { type AudioEnergyBands, type BlendedAtmosphere, GUIDANCE_TUNING } from "../content/index.ts";
import type { DrawPrimitive, GraphicsQuality, InteractionKind, SceneSnapshot } from "../world/index.ts";
import { SCENE_PAINTERS } from "./scenes.ts";
import {
  type MaraMood,
  drawGhostHandHint,
  drawHarbourCat,
  drawLantern,
  drawMara,
  drawTeaCup,
  drawTownsfolk,
  drawWashingLine,
  drawWoodenBoat,
} from "./sprites.ts";

export type RenderPageMode = "title" | "play" | "ending";

interface DustMote {
  x: number;
  y: number;
  r: number;
  speedScale: number;
  phase: number;
  warm: boolean;
  isAsh: boolean;
  leadWeight: number; // 0 = ambient breeze, 1 = actively drawn along leading flow toward subject
  age: number;
  life: number;
}

interface WindRibbon {
  x: number;
  y: number;
  vx: number;
  vy: number;
  points: { x: number; y: number }[];
  maxPoints: number;
  age: number;
  life: number;
  speed: number;
  phase: number;
  warm: boolean;
  leadBiased: boolean;
}

interface TransitionGust {
  age: number;
  life: number;
  dirX: number;
  dirY: number;
}

interface PointerRipple {
  x: number;
  y: number;
  age: number;
  life: number;
  hit: boolean;
}

interface GuidingFilament {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  ctrlX: number;
  ctrlY: number;
  age: number;
  life: number;
}

interface TrailPoint {
  x: number;
  y: number;
  age: number;
  active: boolean;
}

interface BurstMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  age: number;
  life: number;
}

/**
 * Full-bleed ethereal charcoal-sketch, wet gouache wash, volumetric lantern beam,
 * audio-reactive mote & diegetic guiding filament renderer layered seamlessly above PaperGlRenderer.
 */
export class InkSceneRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly motes: DustMote[];
  private readonly ribbons: WindRibbon[];
  private gust: TransitionGust | null = null;
  private width = 960;
  private height = 540;
  private pointerX = 0.5;
  private pointerY = 0.5;
  private pointerVx = 0;
  private pointerVy = 0;
  private pointerActive = false;
  private movementEnergy = 0;
  private camX = 0;
  private camY = 0;
  private journeyOffset = 0;

  private ripples: PointerRipple[] = [];
  private filaments: GuidingFilament[] = [];
  private trail: TrailPoint[] = [];
  private bursts: BurstMote[] = [];
  private vfxSeed = 19844182;

  private maraX = 0.1;
  private maraY = 0.82;
  private maraGoalX = 0.1;
  private maraGoalY = 0.82;
  private maraFacing: 1 | -1 = 1;
  private maraMood: MaraMood = "idle";
  private celebrationPulse = 0;
  private ghostHintAlpha = 1.0;
  private lastSceneId = "";
  private lastRenderedBox: { x: number; y: number; w: number; h: number } | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    const rng = new SeededRng(4182);
    const list: DustMote[] = [];
    for (let i = 0; i < 96; i++) {
      const isLead = i >= 78;
      list.push({
        x: rng.next(),
        y: rng.next(),
        r: isLead ? rng.range(1.4, 2.7) : rng.range(0.85, 2.35),
        speedScale: rng.range(0.7, 1.38),
        phase: rng.range(0, Math.PI * 2),
        warm: isLead || rng.next() > 0.45,
        isAsh: !isLead && rng.next() < 0.34,
        leadWeight: isLead ? 1.0 : rng.range(0.18, 0.55),
        age: rng.range(0, 6),
        life: rng.range(5.5, 11.5),
      });
    }
    this.motes = list;

    const ribbons: WindRibbon[] = [];
    for (let i = 0; i < 14; i++) {
      const x = rng.next() * 0.85;
      const y = rng.range(0.1, 0.9);
      const phase = rng.range(0, Math.PI * 2);
      const maxPoints = rng.int(26, 38);
      const pts: { x: number; y: number }[] = [];
      // Pre-seed graceful initial curve so coastal breeze ribbons are immediately alive on frame 1
      let sx = x - 0.18;
      let sy = y;
      for (let k = 0; k < maxPoints; k++) {
        pts.push({ x: sx, y: sy });
        sx += 0.0085;
        sy += Math.sin(sx * 6.0 + phase) * 0.0032;
      }
      ribbons.push({
        x: sx,
        y: sy,
        vx: 0.075,
        vy: Math.sin(sx * 6.0 + phase) * 0.02,
        points: pts,
        maxPoints,
        age: rng.range(0.8, 3.6),
        life: rng.range(5.2, 8.8),
        speed: rng.range(0.72, 1.18),
        phase,
        warm: i % 3 === 0,
        leadBiased: i % 2 === 0,
      });
    }
    this.ribbons = ribbons;
  }

  private nextRand(): number {
    this.vfxSeed = (Math.imul(this.vfxSeed, 1664525) + 1013904223) >>> 0;
    return this.vfxSeed / 4294967296;
  }

  resize(width: number, height: number, dpr: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.lastRenderedBox = null;
    this.canvas.width = Math.max(1, Math.round(this.width * dpr));
    this.canvas.height = Math.max(1, Math.round(this.height * dpr));
    if (this.ctx) {
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  /** Converts a normalized scene coordinate [0..1] into the airy safe stage rectangle inside the full-bleed sketchbook. */
  getStageRect(): { x: number; y: number; w: number; h: number } {
    const padX = Math.max(16, Math.min(54, this.width * 0.045));
    const shortLandscape = this.height < 460;
    const topReserve = shortLandscape ? 48 : this.width < 680 ? 60 : 68;
    const bottomReserve = shortLandscape ? 94 : this.width < 680 ? 152 : 138;
    const availW = Math.max(240, this.width - padX * 2);
    const availH = Math.max(220, this.height - topReserve - bottomReserve);
    const maxW = Math.min(availW, availH * 1.76);
    const x = (this.width - maxW) * 0.5;
    return { x, y: topReserve, w: maxW, h: availH };
  }

  clientToNormalized(clientX: number, clientY: number): [number, number] {
    const bounds = this.canvas.getBoundingClientRect();
    const localX = clientX - bounds.left;
    const localY = clientY - bounds.top;
    const rect = this.lastRenderedBox ?? this.getStageRect();
    return [
      clamp((localX - rect.x) / Math.max(1, rect.w), 0, 1),
      clamp((localY - rect.y) / Math.max(1, rect.h), 0, 1),
    ];
  }

  clientToViewport(clientX: number, clientY: number): [number, number] {
    const bounds = this.canvas.getBoundingClientRect();
    return [
      clamp((clientX - bounds.left) / Math.max(1, this.width), 0, 1),
      clamp((clientY - bounds.top) / Math.max(1, this.height), 0, 1),
    ];
  }

  setPointer(nx: number, ny: number, active: boolean): void {
    const dx = nx - this.pointerX;
    const dy = ny - this.pointerY;
    const dist = Math.hypot(dx, dy);
    this.pointerVx = this.pointerVx * 0.62 + clamp(dx * 14, -2.2, 2.2) * 0.38;
    this.pointerVy = this.pointerVy * 0.62 + clamp(dy * 14, -2.2, 2.2) * 0.38;
    // Graceful adaptive movement energy: gentle movement blooms softly; stillness settles calmly to zero
    if (dist > 0.001) {
      this.movementEnergy = Math.min(1, this.movementEnergy + Math.min(0.24, dist * 3.8));
    }
    this.pointerX = nx;
    this.pointerY = ny;
    this.pointerActive = active;
  }

  getMovementEnergy(): number {
    return this.movementEnergy;
  }

  /** Sweeping warm coastal breeze gust of light motes & charcoal wisps carrying gaze into the next beat/Act. */
  triggerTransitionGust(dirX = 1, dirY = -0.18): void {
    const len = Math.max(0.01, Math.hypot(dirX, dirY));
    this.gust = {
      age: 0,
      life: 1.55,
      dirX: dirX / len,
      dirY: dirY / len,
    };
    // Seed extra warm burst wisps rushing across the canvas with the gust
    for (let i = 0; i < 18; i++) {
      this.bursts.push({
        x: this.nextRand() * 0.35,
        y: 0.14 + this.nextRand() * 0.72,
        vx: (0.28 + this.nextRand() * 0.24) * (dirX >= 0 ? 1 : -1),
        vy: -0.06 + (this.nextRand() - 0.5) * 0.12,
        r: 1.6 + this.nextRand() * 2.5,
        age: 0,
        life: 0.9 + this.nextRand() * 0.55,
      });
    }
    if (this.bursts.length > 72) this.bursts.splice(0, this.bursts.length - 72);
  }

  spawnPointerRipple(nx: number, ny: number, hit: boolean): void {
    this.ripples.push({
      x: nx,
      y: ny,
      age: 0,
      life: hit ? GUIDANCE_TUNING.rippleLifetimeSec * 1.15 : GUIDANCE_TUNING.rippleLifetimeSec * 0.92,
      hit,
    });
    if (this.ripples.length > 12) this.ripples.shift();
  }

  spawnGuidingFilament(fromX: number, fromY: number, toX: number, toY: number): void {
    const dx = toX - fromX;
    const dy = toY - fromY;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.03) return;
    // Gentle perpendicular curve arc so the filament drifts organically like ink on damp cotton
    const side = this.nextRand() > 0.5 ? 1 : -1;
    const arc = Math.min(0.18, dist * 0.28) * side;
    const nx = -dy / dist;
    const ny = dx / dist;
    this.filaments.push({
      fromX,
      fromY,
      toX,
      toY,
      ctrlX: (fromX + toX) * 0.5 + nx * arc,
      ctrlY: (fromY + toY) * 0.5 + ny * arc - 0.03,
      age: 0,
      life: GUIDANCE_TUNING.filamentLifetimeSec,
    });
    if (this.filaments.length > 8) this.filaments.shift();
  }

  recordDragTrail(nx: number, ny: number, active: boolean): void {
    const prev = this.trail[this.trail.length - 1];
    if (prev && Math.hypot(nx - prev.x, ny - prev.y) < 0.008) return;
    this.trail.push({ x: nx, y: ny, age: 0, active });
    if (this.trail.length > GUIDANCE_TUNING.trailMaxPoints) this.trail.shift();
  }

  spawnBurst(nx: number, ny: number, count = 12): void {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (this.nextRand() - 0.5) * 0.45;
      const spd = 0.06 + this.nextRand() * 0.14;
      this.bursts.push({
        x: nx,
        y: ny,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 0.03,
        r: 1.5 + this.nextRand() * 2.4,
        age: 0,
        life: 0.75 + this.nextRand() * 0.45,
      });
    }
    if (this.bursts.length > 56) this.bursts.splice(0, this.bursts.length - 56);
  }

  setMaraWalkTarget(nx: number, ny: number): void {
    this.maraGoalX = clamp(nx, 0.08, 0.92);
    this.maraGoalY = clamp(ny, 0.34, 0.86);
    if (Math.abs(this.maraGoalX - this.maraX) > 0.02) {
      this.maraFacing = this.maraGoalX >= this.maraX ? 1 : -1;
    }
  }

  triggerCelebration(cx = 0.5, cy = 0.48): void {
    this.celebrationPulse = 1.0;
    this.spawnBurst(cx, cy, 24);
    this.spawnPointerRipple(cx, cy, true);
    this.triggerTransitionGust(0.85, -0.24);
  }

  setGhostHintActive(active: boolean): void {
    this.ghostHintAlpha = active ? Math.max(this.ghostHintAlpha, 0.94) : Math.min(this.ghostHintAlpha, 0.14);
  }

  private stepVfx(dt: number, actIndex: number, reducedMotion: boolean): void {
    const safeDt = Math.min(0.1, Math.max(0, dt));
    if (this.gust) {
      this.gust.age += safeDt;
      if (this.gust.age >= this.gust.life) this.gust = null;
    }
    this.pointerVx *= 0.92;
    this.pointerVy *= 0.92;
    this.movementEnergy = Math.max(0, this.movementEnergy - safeDt * 0.62);

    // Smooth velvety 2.5D camera parallax following pointer + serene Act journey drift
    const energyTilt = 1 + this.movementEnergy * 0.55;
    const targetCamX = reducedMotion ? 0 : (this.pointerX - 0.5) * 1.0 * energyTilt;
    const targetCamY = reducedMotion ? 0 : (this.pointerY - 0.5) * 0.72 * energyTilt;
    const lerpK = 1 - Math.exp(-safeDt * 2.4);
    this.camX += (targetCamX - this.camX) * lerpK;
    this.camY += (targetCamY - this.camY) * lerpK;
    const targetJourney = actIndex * 0.22;
    this.journeyOffset += (targetJourney - this.journeyOffset) * (1 - Math.exp(-safeDt * 1.2));

    for (const r of this.ripples) r.age += safeDt;
    this.ripples = this.ripples.filter((r) => r.age < r.life);

    for (const f of this.filaments) f.age += safeDt;
    this.filaments = this.filaments.filter((f) => f.age < f.life);

    for (const t of this.trail) t.age += safeDt;
    this.trail = this.trail.filter((t) => t.age < 0.65);

    for (const b of this.bursts) {
      b.age += safeDt;
      b.x += b.vx * safeDt;
      b.y += b.vy * safeDt;
      b.vx *= 0.96;
      b.vy = b.vy * 0.96 - 0.01 * safeDt;
    }
    this.bursts = this.bursts.filter((b) => b.age < b.life);
  }

  draw(
    dt: number,
    snapshot: SceneSnapshot,
    atm: BlendedAtmosphere,
    time: number,
    audio: AudioEnergyBands,
    pageMode: RenderPageMode,
    dyslexiaFont: boolean,
    highContrast: boolean,
    reducedMotion: boolean,
    quality: GraphicsQuality,
    actIndex = 0,
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;

    this.stepVfx(dt, actIndex, reducedMotion);
    ctx.clearRect(0, 0, this.width, this.height);

    const fontFamily = dyslexiaFont
      ? '"Barlow Condensed", "Verdana", "Trebuchet MS", sans-serif'
      : '"IBM Plex Mono", ui-monospace, monospace';

    if (pageMode === "title") {
      this.drawEscherBackdropPlanes(ctx, 0, atm, time, audio, reducedMotion, quality, true);
      this.drawTitleHarbourScene(ctx, atm, time, audio, reducedMotion, quality);
      this.drawBreezeAndLeadingFlow(ctx, dt, [0.72, 0.36], atm, time, audio, reducedMotion, quality, pageMode);
      this.drawVfxOverlay(ctx, this.getStageRect(), atm, audio, time, reducedMotion);
      return;
    }

    if (pageMode === "ending") {
      this.drawEscherBackdropPlanes(ctx, 4, atm, time, audio, reducedMotion, quality, true);
      this.drawEndingDawnScene(ctx, atm, time, audio, reducedMotion, quality);
      this.drawBreezeAndLeadingFlow(ctx, dt, [0.5, 0.48], atm, time, audio, reducedMotion, quality, pageMode);
      this.drawVfxOverlay(ctx, this.getStageRect(), atm, audio, time, reducedMotion);
      return;
    }

    // Serene multi-plane 2.5D Escheresque Saltmere architecture behind the active sketchbook scene
    this.drawEscherBackdropPlanes(ctx, actIndex, atm, time, audio, reducedMotion, quality, false);

    const baseBox = this.getStageRect();
    const breatheAmp =
      reducedMotion || quality === "standard" ? 0 : (quality === "ultra" ? 1.8 : 1.0) * (1 + audio.bass * 0.85);
    const paraAmp = reducedMotion ? 0 : quality === "standard" ? 2.5 : 6.5;
    const box = {
      x: baseBox.x + Math.sin(time * 0.58) * breatheAmp - this.camX * paraAmp,
      y: baseBox.y + Math.cos(time * 0.46) * breatheAmp - this.camY * (paraAmp * 0.65),
      w: baseBox.w,
      h: baseBox.h,
    };
    this.lastRenderedBox = box;

    const jitter = atm.inkJitter * (reducedMotion ? 0.1 : 1) * (1 + audio.mid * 0.18);
    const wobble = (seed: number) => Math.sin(seed * 19.3 + (reducedMotion ? 0 : Math.floor(time * 6) * 0.7)) * jitter;

    // Reset Mara's gentle home anchor when stepping into a new chapter
    if (this.lastSceneId !== snapshot.id) {
      this.lastSceneId = snapshot.id;
      this.ghostHintAlpha = 0.96;
      this.celebrationPulse = 0;
      const startPos = snapshot.playerPos ?? [0.1, 0.82];
      this.maraX = startPos[0];
      this.maraY = startPos[1];
      this.maraGoalX = startPos[0];
      this.maraGoalY = startPos[1];
      this.maraFacing = 1;
    }

    // Smoothly step Mara toward either scene-driven playerPos or last tapped destination
    if (snapshot.playerPos) {
      this.maraGoalX = snapshot.playerPos[0];
      this.maraGoalY = snapshot.playerPos[1];
    }
    const mdx = this.maraGoalX - this.maraX;
    const mdy = this.maraGoalY - this.maraY;
    const mdist = Math.hypot(mdx, mdy);
    if (mdist > 0.01) {
      const k = Math.min(1, Math.max(0.08, dt * 3.8));
      this.maraX += mdx * k;
      this.maraY += mdy * k;
      if (Math.abs(mdx) > 0.015) this.maraFacing = mdx > 0 ? 1 : -1;
      this.maraMood = "walk";
    } else {
      this.maraMood = snapshot.chapterComplete ? "celebrate" : "idle";
    }

    if (this.celebrationPulse > 0) {
      this.celebrationPulse = Math.max(0, this.celebrationPulse - dt * 0.95);
    }

    // Draw cohesive, animated, relatable Saltmere illustrated scene for the current chapter!
    const painter = SCENE_PAINTERS[snapshot.id];
    const scale = clamp(Math.min(box.w / 920, box.h / 540), 0.56, 1.28);
    if (painter) {
      painter({
        ctx,
        box,
        snap: snapshot,
        atm,
        time,
        audio,
        reducedMotion,
        highContrast,
        quality,
        fontFamily,
        maraPos: [this.maraX, this.maraY],
        maraMood: this.maraMood,
        maraFacing: this.maraFacing,
        celebration: this.celebrationPulse,
        scale,
      });

      // Radiant golden completion flourish ring when the chapter lantern lights
      if (this.celebrationPulse > 0.02) {
        const cx = box.x + box.w * 0.5;
        const cy = box.y + box.h * 0.48;
        const rp = 1 - this.celebrationPulse;
        const rad = 28 + rp * Math.min(box.w, box.h) * 0.52;
        ctx.save();
        ctx.strokeStyle = `rgba(232, 184, 102, ${this.celebrationPulse * 0.85})`;
        ctx.lineWidth = 3.2 * this.celebrationPulse;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.stroke();
        const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rad * 0.72);
        cg.addColorStop(0, `rgba(255, 240, 198, ${this.celebrationPulse * 0.34})`);
        cg.addColorStop(1, "rgba(255, 240, 198, 0)");
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(cx, cy, rad * 0.72, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      const hint = snapshot.targetHint ?? snapshot.bloomFocus;
      this.drawLivingTargetCue(ctx, box, hint, snapshot.interactionKind ?? "tap", atm, audio, time, reducedMotion);

      // Gentle ghost-hand gesture hint on first use (or after idle) so players understand immediately without reading!
      if (!snapshot.chapterComplete && this.ghostHintAlpha > 0.05) {
        drawGhostHandHint(
          ctx,
          box.x + hint[0] * box.w + 22,
          box.y + hint[1] * box.h + 22,
          snapshot.interactionKind ?? "tap",
          time,
          atm,
          this.ghostHintAlpha * 0.86,
          reducedMotion,
        );
        this.ghostHintAlpha = Math.max(0.08, this.ghostHintAlpha - dt * 0.04);
      }

      const hintVp: [number, number] = [
        (box.x + hint[0] * box.w) / Math.max(1, this.width),
        (box.y + hint[1] * box.h) / Math.max(1, this.height),
      ];
      this.drawBreezeAndLeadingFlow(ctx, dt, hintVp, atm, time, audio, reducedMotion, quality, pageMode);
      this.drawVfxOverlay(ctx, box, atm, audio, time, reducedMotion);
      return;
    }

    const fillStyleFor = (fill: string | undefined, alpha: number): string => {
      switch (fill) {
        case "paper":
          return highContrast ? `rgba(252,250,245,${alpha})` : `rgba(249,244,235,${alpha * 0.72})`;
        case "wash":
          return atm.washPrimaryRgba(alpha * 0.52);
        case "wash2":
          return atm.washSecondaryRgba(alpha * 0.52);
        case "ink":
          return atm.inkRgba(alpha * 0.82);
        case "accent":
          return atm.accentRgba(alpha * 0.56);
        case "danger":
          return atm.dangerRgba(alpha * 0.54);
        case "void":
          return atm.inkRgba(alpha * 0.11);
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
        const rad = p.r * Math.min(box.w, box.h) * (1 + audio.bass * 0.14 + audio.mid * 0.08);
        const grad = ctx.createRadialGradient(cx, cy, rad * 0.05, cx, cy, rad);
        const c =
          p.tone === "danger"
            ? atm.dangerRgba(p.alpha)
            : p.tone === "secondary"
              ? atm.washSecondaryRgba(p.alpha)
              : atm.washPrimaryRgba(p.alpha);
        const edgeC =
          p.tone === "danger"
            ? atm.dangerRgba(p.alpha * 0.42)
            : p.tone === "secondary"
              ? atm.washSecondaryRgba(p.alpha * 0.42)
              : atm.washPrimaryRgba(p.alpha * 0.42);
        grad.addColorStop(0, c);
        grad.addColorStop(0.72, edgeC);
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
        const radius = Math.min(12, Math.min(rw, rh) * 0.18);
        const alpha = p.alpha ?? 0.85;
        const isContainerPlate = p.w >= 0.34 && p.h >= 0.24 && !p.sublabel;

        if (p.fill) {
          if (isContainerPlate && !highContrast) {
            // Soft feathered wet-gouache backing wash rather than a sharp rectangular plate
            const grad = ctx.createRadialGradient(
              rx + rw * 0.5,
              ry + rh * 0.5,
              Math.min(rw, rh) * 0.08,
              rx + rw * 0.5,
              ry + rh * 0.5,
              Math.max(rw, rh) * 0.62,
            );
            grad.addColorStop(0, fillStyleFor(p.fill, alpha * 0.72));
            grad.addColorStop(0.75, fillStyleFor(p.fill, alpha * 0.32));
            grad.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = grad;
            this.roundedPath(ctx, rx - 8, ry - 8, rw + 16, rh + 16, radius + 12);
            ctx.fill();
          } else {
            if (quality === "ultra" && p.fill !== "void") {
              ctx.fillStyle = atm.inkRgba(0.055);
              this.roundedPath(ctx, rx + 3, ry + 5, rw, rh, radius);
              ctx.fill();
            }
            ctx.fillStyle = fillStyleFor(p.fill, alpha);
            this.roundedPath(ctx, rx, ry, rw, rh, radius);
            ctx.fill();

            // Delicate hand-drawn charcoal hatch accents on active or ink-heavy blocks
            if (quality === "ultra" && p.fill !== "void" && p.fill !== "paper" && rw > 28 && rh > 22) {
              this.drawSubtleHatch(ctx, rx, ry, rw, rh, atm.inkRgba(0.055));
            }
          }
        }

        if (p.active && quality !== "standard") {
          const pulse = 0.55 + 0.45 * Math.sin(time * 2.8 + idx) + audio.bass * 0.35;
          const glow = ctx.createRadialGradient(
            rx + rw * 0.5,
            ry + rh * 0.5,
            Math.min(rw, rh) * 0.25,
            rx + rw * 0.5,
            ry + rh * 0.5,
            Math.max(rw, rh) * 0.78,
          );
          glow.addColorStop(0, `rgba(218, 174, 98, ${0.22 * pulse})`);
          glow.addColorStop(1, "rgba(218, 174, 98, 0)");
          ctx.fillStyle = glow;
          ctx.fillRect(rx - 30, ry - 30, rw + 60, rh + 60);
        }

        if (p.stroke && (!isContainerPlate || highContrast)) {
          ctx.strokeStyle = p.active ? "rgba(186, 134, 54, 0.92)" : atm.inkRgba(highContrast ? 0.92 : 0.56);
          ctx.lineWidth = p.active ? 2.4 : highContrast ? 1.85 : 1.2;
          if (p.dashed) ctx.setLineDash([6, 5]);
          this.sketchRect(ctx, rx, ry, rw, rh, jitter, idx + 1, quality === "ultra" && !p.dashed);
          ctx.setLineDash([]);
        } else if (p.stroke && isContainerPlate && !highContrast) {
          // Delicate whisper baseline under container plates instead of a hard box outline
          ctx.strokeStyle = atm.inkRgba(0.18);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(rx + rw * 0.14, ry + rh);
          ctx.lineTo(rx + rw * 0.86, ry + rh);
          ctx.stroke();
        }

        if (p.label) {
          ctx.fillStyle = isContainerPlate ? atm.inkMutedHex : atm.inkHex;
          ctx.font = `600 ${Math.max(10.5, Math.min(isContainerPlate ? 11.5 : 13.5, box.w * 0.0135))}px ${fontFamily}`;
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
          ctx.font = `500 ${Math.max(9.5, Math.min(11.5, box.w * 0.0115))}px ${fontFamily}`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(p.sublabel, rx + rw * 0.5, ry + rh * 0.68, rw - 10);
        }
      } else if (p.kind === "circle") {
        const cx = box.x + p.x * box.w;
        const cy = box.y + p.y * box.h;
        const rad = p.r * Math.min(box.w, box.h);
        const alpha = p.alpha ?? 0.85;
        if (p.active) {
          const pulse = 0.6 + 0.4 * Math.sin(time * 2.6 + idx) + audio.bass * 0.35;
          const halo = ctx.createRadialGradient(cx, cy, rad * 0.5, cx, cy, rad * 2.35);
          halo.addColorStop(0, `rgba(222, 178, 102, ${0.34 * pulse})`);
          halo.addColorStop(0.5, atm.accentRgba(0.16 * pulse));
          halo.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(cx, cy, rad * 2.35, 0, Math.PI * 2);
          ctx.fill();
        }
        if (p.fill) {
          ctx.fillStyle = fillStyleFor(p.fill, alpha);
          ctx.beginPath();
          ctx.arc(cx, cy, rad, 0, Math.PI * 2);
          ctx.fill();
        }
        if (p.stroke) {
          ctx.strokeStyle = p.active ? "rgba(186, 134, 54, 0.94)" : atm.inkRgba(highContrast ? 0.95 : 0.68);
          ctx.lineWidth = p.active ? 2.5 : 1.4;
          if (p.dashed) ctx.setLineDash([5, 4]);
          ctx.beginPath();
          ctx.arc(cx + wobble(idx), cy + wobble(idx + 5), rad, 0, Math.PI * 2);
          ctx.stroke();
          if (quality === "ultra" && !p.dashed) {
            ctx.strokeStyle = atm.inkRgba(0.22);
            ctx.lineWidth = 0.9;
            ctx.beginPath();
            ctx.arc(cx - wobble(idx + 2) * 0.6, cy + wobble(idx + 8) * 0.6, rad + 1.8, 0.2, Math.PI * 1.85);
            ctx.stroke();
          }
          ctx.setLineDash([]);
        }
        if (p.label) {
          ctx.fillStyle = p.fill === "ink" ? atm.paperHex : atm.inkHex;
          const basePx = Math.max(9.5, Math.min(11.5, box.w * 0.0115));
          const fitPx = Math.min(basePx, Math.max(7.8, (rad * 1.62) / Math.max(3, p.label.length * 0.56)));
          ctx.font = `600 ${fitPx.toFixed(1)}px ${fontFamily}`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(p.label, cx, cy, Math.max(18, rad * 1.72));
        }
      } else if (p.kind === "line") {
        const x1 = box.x + p.x1 * box.w;
        const y1 = box.y + p.y1 * box.h;
        const x2 = box.x + p.x2 * box.w;
        const y2 = box.y + p.y2 * box.h;
        ctx.lineCap = "round";
        if (quality === "ultra" && !p.dashed) {
          ctx.strokeStyle = strokeStyleFor(p.tone, (p.alpha ?? 0.82) * 0.26);
          ctx.lineWidth = (p.width ?? 2) + 3.0;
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
        const ox = box.x + p.ox * box.w;
        const oy = box.y + p.oy * box.h;
        const len = p.length * Math.min(box.w, box.h) * (1 + audio.mid * 0.08);
        const outerGrad = ctx.createRadialGradient(ox, oy, 6, ox, oy, len);
        outerGrad.addColorStop(0, p.hot ? atm.dangerRgba(p.alpha * 1.38) : `rgba(244, 218, 162, ${p.alpha * 1.25})`);
        outerGrad.addColorStop(0.55, p.hot ? atm.dangerRgba(p.alpha * 0.45) : atm.washPrimaryRgba(p.alpha * 0.34));
        outerGrad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = outerGrad;
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.arc(ox, oy, len, p.angle - p.spread, p.angle + p.spread);
        ctx.closePath();
        ctx.fill();

        if (quality === "ultra") {
          const innerGrad = ctx.createRadialGradient(ox, oy, 4, ox, oy, len * 0.88);
          innerGrad.addColorStop(0, "rgba(255,248,224,0.72)");
          innerGrad.addColorStop(0.45, p.hot ? atm.dangerRgba(0.28) : "rgba(250,236,198,0.26)");
          innerGrad.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = innerGrad;
          ctx.beginPath();
          ctx.moveTo(ox, oy);
          ctx.arc(ox, oy, len * 0.88, p.angle - p.spread * 0.45, p.angle + p.spread * 0.45);
          ctx.closePath();
          ctx.fill();
        }
      } else if (p.kind === "ripple") {
        const cx = box.x + p.x * box.w;
        const cy = box.y + p.y * box.h;
        const rad = p.r * Math.min(box.w, box.h);
        if (quality === "ultra") {
          ctx.strokeStyle = strokeStyleFor(p.tone, p.alpha * 0.32);
          ctx.lineWidth = 5.5;
          ctx.beginPath();
          ctx.arc(cx, cy, rad, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = strokeStyleFor(p.tone, p.alpha * 0.42);
          ctx.lineWidth = 1.05;
          ctx.setLineDash([4, 6]);
          ctx.beginPath();
          ctx.arc(cx, cy, Math.max(4, rad * 0.78), 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.strokeStyle = strokeStyleFor(p.tone, p.alpha * 0.9);
        ctx.lineWidth = 1.85;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === "text") {
        const tx = box.x + p.x * box.w;
        const ty = box.y + p.y * box.h;
        const sizePx = p.size === "lg" ? 16 : p.size === "md" ? 12.5 : 10.5;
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

    // Living subject cue halo + gentle orbiting motes around the primary interactive target
    const hint = snapshot.targetHint ?? snapshot.bloomFocus;
    this.drawLivingTargetCue(ctx, box, hint, snapshot.interactionKind ?? "tap", atm, audio, time, reducedMotion);

    // Full-bleed Saltmere coastal breeze ribbons, ash flecks, lantern motes & organic leading flow toward active subject
    const hintVp: [number, number] = [
      (box.x + hint[0] * box.w) / Math.max(1, this.width),
      (box.y + hint[1] * box.h) / Math.max(1, this.height),
    ];
    this.drawBreezeAndLeadingFlow(ctx, dt, hintVp, atm, time, audio, reducedMotion, quality, pageMode);

    // Zero-dead-click ink ripples, guiding curved filaments, analog drag ink trail & bursts
    this.drawVfxOverlay(ctx, box, atm, audio, time, reducedMotion);
  }

  /** Ethereal living Saltmere harbour sketchbook painted across the full viewport on the opening screen. */
  private drawTitleHarbourScene(
    ctx: CanvasRenderingContext2D,
    atm: BlendedAtmosphere,
    time: number,
    audio: AudioEnergyBands,
    reducedMotion: boolean,
    quality: GraphicsQuality,
  ): void {
    const w = this.width;
    const h = this.height;
    const t = reducedMotion ? time * 0.08 : time;
    const horizonY = h * 0.58;
    const lhX = w * 0.72;
    const lhTopY = horizonY - h * 0.23;

    ctx.save();
    // 1. Soft misty distant headland silhouettes painted in smudged charcoal wash
    ctx.fillStyle = atm.inkRgba(0.11);
    ctx.beginPath();
    ctx.moveTo(0, horizonY + 4);
    ctx.quadraticCurveTo(w * 0.14, horizonY - h * 0.08, w * 0.34, horizonY - h * 0.03);
    ctx.quadraticCurveTo(w * 0.56, horizonY - h * 0.11, w * 0.79, horizonY - h * 0.06);
    ctx.quadraticCurveTo(w * 0.92, horizonY - h * 0.09, w, horizonY - h * 0.04);
    ctx.lineTo(w, horizonY + 4);
    ctx.closePath();
    ctx.fill();

    // Near charcoal cliff holding the Saltmere Head lantern
    ctx.fillStyle = atm.inkRgba(0.22);
    ctx.beginPath();
    ctx.moveTo(w * 0.55, horizonY + 6);
    ctx.quadraticCurveTo(w * 0.66, horizonY - h * 0.07, lhX, horizonY - h * 0.055);
    ctx.quadraticCurveTo(w * 0.85, horizonY - h * 0.045, w, horizonY + 6);
    ctx.closePath();
    ctx.fill();

    // Sketched tiny cottages along the harbour cliff with warm amber windows
    const cottages = [0.16, 0.21, 0.25, 0.61, 0.65, 0.81];
    cottages.forEach((cx, i) => {
      const px = w * cx;
      const py = horizonY - h * (0.015 + (i % 3) * 0.008);
      const cw = 18 + (i % 2) * 8;
      const ch = 12 + (i % 3) * 4;
      ctx.fillStyle = atm.inkRgba(0.32);
      ctx.fillRect(px, py - ch, cw, ch);
      const flicker = 0.55 + 0.45 * Math.sin(t * 1.4 + i * 2.1) + audio.mid * 0.25;
      const wg = ctx.createRadialGradient(px + cw * 0.5, py - ch * 0.45, 1, px + cw * 0.5, py - ch * 0.45, 14);
      wg.addColorStop(0, `rgba(246, 206, 128, ${0.58 * flicker})`);
      wg.addColorStop(1, "rgba(246, 206, 128, 0)");
      ctx.fillStyle = wg;
      ctx.beginPath();
      ctx.arc(px + cw * 0.5, py - ch * 0.45, 14, 0, Math.PI * 2);
      ctx.fill();
    });

    // 2. Lighthouse rotating warm Fresnel beam sweeping softly through sea-fog
    const beamAngle = -Math.PI * 0.92 + Math.sin(t * 0.36) * 0.42;
    const beamLen = Math.max(w, h) * 0.72;
    const beamGrad = ctx.createRadialGradient(lhX, lhTopY, 6, lhX, lhTopY, beamLen);
    beamGrad.addColorStop(0, `rgba(255, 236, 186, ${0.44 + audio.bass * 0.2})`);
    beamGrad.addColorStop(0.32, `rgba(232, 198, 134, ${0.18 + audio.mid * 0.1})`);
    beamGrad.addColorStop(1, "rgba(232, 198, 134, 0)");
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(lhX, lhTopY);
    ctx.arc(lhX, lhTopY, beamLen, beamAngle - 0.16, beamAngle + 0.16);
    ctx.closePath();
    ctx.fill();

    // Sketched lighthouse tower
    ctx.fillStyle = atm.inkRgba(0.56);
    ctx.beginPath();
    ctx.moveTo(lhX - 11, horizonY - h * 0.048);
    ctx.lineTo(lhX - 6, lhTopY + 8);
    ctx.lineTo(lhX + 6, lhTopY + 8);
    ctx.lineTo(lhX + 11, horizonY - h * 0.048);
    ctx.closePath();
    ctx.fill();

    // Warm glowing lantern crown
    const lGlow = ctx.createRadialGradient(lhX, lhTopY, 2, lhX, lhTopY, 44 + audio.bass * 24);
    lGlow.addColorStop(0, "rgba(255, 245, 210, 0.92)");
    lGlow.addColorStop(0.35, `rgba(240, 196, 118, ${0.38 + audio.mid * 0.2})`);
    lGlow.addColorStop(1, "rgba(240, 196, 118, 0)");
    ctx.fillStyle = lGlow;
    ctx.beginPath();
    ctx.arc(lhX, lhTopY, 44 + audio.bass * 24, 0, Math.PI * 2);
    ctx.fill();

    // 3. Soft shimmering harbour waterline & breathing ink reflections
    const lineCount = quality === "ultra" ? 26 : 14;
    for (let i = 0; i < lineCount; i++) {
      const k = i / lineCount;
      const ry = horizonY + 8 + k * k * (h - horizonY - 12);
      const wave = Math.sin(t * 0.95 + i * 0.72) * (10 + k * 24);
      const len = 36 + (1 - k * 0.4) * (90 + audio.bass * 36);
      const rx = lhX - len * 0.5 + wave;
      ctx.strokeStyle =
        i % 3 === 0 ? `rgba(242, 206, 138, ${0.14 + (1 - k) * 0.16})` : atm.inkRgba(0.08 + (1 - k) * 0.08);
      ctx.lineWidth = 1.0 + k * 1.1;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx + len, ry);
      ctx.stroke();
    }

    // Whisper-soft horizon charcoal stroke
    ctx.strokeStyle = atm.inkRgba(0.24);
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(0, horizonY);
    ctx.lineTo(w, horizonY);
    ctx.stroke();

    // Relatable animated coastal life on the Title Harbour: bobbing ferry, swaying washing line, Mara & sleepy cat!
    const titleScale = clamp(Math.min(w / 1180, h / 720), 0.65, 1.25);
    drawWoodenBoat(ctx, w * 0.36 + Math.sin(t * 0.4) * 14, horizonY + h * 0.06, titleScale * 0.85, t, atm, 0.82, true, reducedMotion);
    drawWashingLine(ctx, w * 0.07, horizonY - h * 0.035, w * 0.19, horizonY - h * 0.03, t, atm, 4, reducedMotion);
    drawMara(ctx, w * 0.23, horizonY, titleScale * 0.92, t, atm, {
      facing: 1,
      mood: "idle",
      lanternGlow: 1.28,
      reducedMotion,
    });
    drawHarbourCat(ctx, w * 0.275, horizonY, titleScale * 0.72, t, atm, reducedMotion);

    // Subtle pointer-following misty reflection ripple on the water
    if (this.pointerActive && this.pointerY > 0.52) {
      const px = this.pointerX * w;
      const py = this.pointerY * h;
      ctx.strokeStyle = "rgba(232, 198, 134, 0.28)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(px, py, 24 + Math.sin(t * 2.2) * 5, 5, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Luminous Saltmere dawn rooftop clay-lantern scene rendered across the full viewport on Ending screens. */
  private drawEndingDawnScene(
    ctx: CanvasRenderingContext2D,
    atm: BlendedAtmosphere,
    time: number,
    audio: AudioEnergyBands,
    reducedMotion: boolean,
    _quality: GraphicsQuality,
  ): void {
    const w = this.width;
    const h = this.height;
    const t = reducedMotion ? time * 0.08 : time;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const baseR = Math.min(w, h) * 0.26;

    ctx.save();
    // Rising golden dawn radiance
    const dawn = ctx.createRadialGradient(cx, h * 0.68, 12, cx, h * 0.68, Math.max(w, h) * 0.65);
    dawn.addColorStop(0, `rgba(255, 224, 168, ${0.32 + audio.shimmer * 0.14})`);
    dawn.addColorStop(0.45, atm.washSecondaryRgba(0.18));
    dawn.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = dawn;
    ctx.fillRect(0, 0, w, h);

    // Delicate orbital rings around the rooftop clay lantern
    for (let i = 0; i < 3; i++) {
      const r = baseR * (0.62 + i * 0.36);
      ctx.strokeStyle = atm.inkRgba(0.16 - i * 0.03);
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 8]);
      ctx.beginPath();
      ctx.ellipse(cx, cy, r * 1.18, r * 0.42, -0.06 + i * 0.04, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      const ang = t * (0.34 - i * 0.07) + i * 2.1;
      const ox = cx + Math.cos(ang) * r * 1.18;
      const oy = cy + Math.sin(ang) * r * 0.42;
      const mg = ctx.createRadialGradient(ox, oy, 1, ox, oy, 16 + audio.mid * 8);
      mg.addColorStop(0, "rgba(250, 214, 144, 0.8)");
      mg.addColorStop(1, "rgba(250, 214, 144, 0)");
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(ox, oy, 16 + audio.mid * 8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Soft calm horizon line below
    const hy = h * 0.76;
    ctx.strokeStyle = atm.inkRgba(0.2);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, hy);
    ctx.lineTo(w, hy);
    ctx.stroke();

    // Hopeful animated dawn scene: Mara & Nora sharing morning warmth beside steaming tea cups, cat & lantern!
    const endScale = clamp(Math.min(w / 1180, h / 720), 0.65, 1.22);
    drawLantern(ctx, w * 0.5, Math.max(76, h * 0.14), endScale * 1.22, t, atm, true, "#e8b866", reducedMotion);
    drawMara(ctx, w * 0.16, hy, endScale * 1.05, t, atm, {
      facing: 1,
      mood: "celebrate",
      lanternGlow: 1.2,
      reducedMotion,
    });
    drawTownsfolk(ctx, w * 0.84, hy, endScale * 1.05, "nora", t, atm, {
      facing: -1,
      react: "wave",
      reducedMotion,
    });
    drawTeaCup(ctx, w * 0.22, hy - 4, endScale * 0.88, t, atm, true, reducedMotion);
    drawTeaCup(ctx, w * 0.78, hy - 4, endScale * 0.88, t + 1.1, atm, true, reducedMotion);
    drawHarbourCat(ctx, w * 0.28, hy, endScale * 0.82, t, atm, reducedMotion);
    drawWoodenBoat(ctx, w * 0.68, hy + 18, endScale * 0.82, t, atm, 0.86, true, reducedMotion);
    ctx.restore();
  }

  /** Unmistakable living charcoal-gold breathing halo & gesture signifier around the active subject. */
  private drawLivingTargetCue(
    ctx: CanvasRenderingContext2D,
    box: { x: number; y: number; w: number; h: number },
    hint: readonly [number, number],
    kind: InteractionKind,
    atm: BlendedAtmosphere,
    audio: AudioEnergyBands,
    time: number,
    reducedMotion: boolean,
  ): void {
    const cx = box.x + hint[0] * box.w;
    const cy = box.y + hint[1] * box.h;
    const t = reducedMotion ? 0 : time;
    const beat = 0.5 + 0.5 * Math.sin(t * 2.1);
    const baseR = 26 + beat * 9 + audio.bass * 14;

    ctx.save();
    // Soft warm charcoal-gold luminous aura
    const aura = ctx.createRadialGradient(cx, cy, 4, cx, cy, baseR * 2.1);
    aura.addColorStop(0, `rgba(232, 188, 108, ${0.18 + audio.mid * 0.14})`);
    aura.addColorStop(0.55, atm.accentRgba(0.08));
    aura.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(cx, cy, baseR * 2.1, 0, Math.PI * 2);
    ctx.fill();

    // Subtle gesture-specific ring (communicates tap vs drag/trace vs hold vs dial wordlessly)
    ctx.strokeStyle = `rgba(196, 146, 66, ${0.32 + beat * 0.22})`;
    ctx.lineWidth = 1.25;
    if (kind === "drag" || kind === "trace") {
      ctx.setLineDash([4, 7]);
      ctx.beginPath();
      ctx.arc(cx, cy, baseR + 4, t * 0.55, t * 0.55 + Math.PI * 1.45);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (kind === "dial") {
      ctx.setLineDash([2, 6]);
      ctx.beginPath();
      ctx.arc(cx, cy, baseR + 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      ctx.beginPath();
      ctx.arc(cx, cy, baseR * (0.78 + beat * 0.26), 0, Math.PI * 2);
      ctx.stroke();
    }

    // Two gentle orbiting warm luminous motes beckoning the eye
    if (!reducedMotion) {
      for (let i = 0; i < 2; i++) {
        const ang = t * (0.85 + i * 0.35) + i * Math.PI;
        const mx = cx + Math.cos(ang) * (baseR + 6);
        const my = cy + Math.sin(ang) * (baseR + 6);
        ctx.fillStyle = `rgba(248, 214, 144, ${0.55 + audio.high * 0.35})`;
        ctx.beginPath();
        ctx.arc(mx, my, 2.0 + audio.shimmer * 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawVfxOverlay(
    ctx: CanvasRenderingContext2D,
    box: { x: number; y: number; w: number; h: number },
    atm: BlendedAtmosphere,
    audio: AudioEnergyBands,
    _time: number,
    _reducedMotion: boolean,
  ): void {
    const toPx = (nx: number, ny: number): [number, number] => [box.x + nx * box.w, box.y + ny * box.h];

    ctx.save();
    // 1. Tactile analog drag ink ribbon trail
    if (this.trail.length > 1) {
      for (let i = 1; i < this.trail.length; i++) {
        const a = this.trail[i - 1]!;
        const b = this.trail[i]!;
        const alpha = Math.max(0, 1 - b.age / 0.65);
        const [x1, y1] = toPx(a.x, a.y);
        const [x2, y2] = toPx(b.x, b.y);
        ctx.strokeStyle = b.active
          ? `rgba(218, 168, 86, ${alpha * 0.42})`
          : atm.inkRgba(alpha * 0.18);
        ctx.lineWidth = (b.active ? 3.2 : 1.6) * alpha + 0.4;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
    }

    // 2. Luminous expanding ink ripples (on every single click/touch anywhere!)
    for (const r of this.ripples) {
      const k = r.age / r.life;
      const ease = 1 - Math.pow(1 - k, 2.6);
      const alpha = (1 - k) * (r.hit ? 0.78 : 0.62);
      const [cx, cy] = toPx(r.x, r.y);
      const rad = 10 + ease * (r.hit ? 68 : 54);
      const grad = ctx.createRadialGradient(cx, cy, Math.max(1, rad - 10), cx, cy, rad + 8);
      grad.addColorStop(0, "rgba(0,0,0,0)");
      grad.addColorStop(0.55, r.hit ? `rgba(232, 184, 102, ${alpha * 0.48})` : atm.accentRgba(alpha * 0.36));
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, rad + 8, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = r.hit ? `rgba(214, 162, 74, ${alpha})` : atm.inkRgba(alpha * 0.62);
      ctx.lineWidth = 1.6 * (1 - k) + 0.5;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 3. Curving warm charcoal-gold guiding filament + drifting mote straight toward active target
    for (const f of this.filaments) {
      const k = f.age / f.life;
      const fade = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
      const progress = Math.min(1, k * 1.18);
      const ease = 1 - Math.pow(1 - progress, 2.2);
      const [sx, sy] = toPx(f.fromX, f.fromY);
      const [cx, cy] = toPx(f.ctrlX, f.ctrlY);
      const [ex, ey] = toPx(f.toX, f.toY);

      ctx.strokeStyle = `rgba(214, 166, 84, ${0.42 * fade})`;
      ctx.lineWidth = 1.5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      const steps = 16;
      for (let i = 1; i <= steps; i++) {
        const u = (i / steps) * ease;
        const inv = 1 - u;
        const px = inv * inv * sx + 2 * inv * u * cx + u * u * ex;
        const py = inv * inv * sy + 2 * inv * u * cy + u * u * ey;
        ctx.lineTo(px, py);
      }
      ctx.stroke();

      // Leading glowing warm mote gliding along the filament
      const inv = 1 - ease;
      const mx = inv * inv * sx + 2 * inv * ease * cx + ease * ease * ex;
      const my = inv * inv * sy + 2 * inv * ease * cy + ease * ease * ey;
      const mg = ctx.createRadialGradient(mx, my, 1, mx, my, 14 + audio.shimmer * 6);
      mg.addColorStop(0, `rgba(255, 232, 178, ${0.95 * fade})`);
      mg.addColorStop(0.5, `rgba(226, 176, 92, ${0.45 * fade})`);
      mg.addColorStop(1, "rgba(226, 176, 92, 0)");
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(mx, my, 14 + audio.shimmer * 6, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Warm golden dust burst motes on meaningful interaction / completion
    for (const b of this.bursts) {
      const k = b.age / b.life;
      const alpha = (1 - k) * 0.85;
      const [bx, by] = toPx(b.x, b.y);
      ctx.fillStyle = `rgba(242, 198, 118, ${alpha})`;
      ctx.beginPath();
      ctx.arc(bx, by, b.r * (1 - k * 0.45), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * Minimalist, serene multi-plane 2.5D Escheresque charcoal architecture.
   * Deliberately sparse with generous warm cotton-paper negative space so it feels relaxing, never busy.
   */
  private drawEscherBackdropPlanes(
    ctx: CanvasRenderingContext2D,
    actIndex: number,
    atm: BlendedAtmosphere,
    time: number,
    audio: AudioEnergyBands,
    reducedMotion: boolean,
    quality: GraphicsQuality,
    isFramelessPage: boolean,
  ): void {
    const w = this.width;
    const h = this.height;
    const t = reducedMotion ? 0 : time;
    const move = this.movementEnergy;
    const breathe = Math.sin(t * 0.28) * 3.5;

    // Parallax offsets across depth planes (far < mid < near margin)
    const farX = -this.camX * 8 - this.journeyOffset * 38;
    const farY = -this.camY * 5 + breathe * 0.4;
    const midX = -this.camX * 18 - this.journeyOffset * 82;
    const midY = -this.camY * 11 + breathe * 0.75;
    const nearX = -this.camX * 30;

    const lineBaseAlpha = isFramelessPage ? 0.14 : 0.11;
    const washAlpha = isFramelessPage ? 0.055 : 0.038;

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Plane 1 — Far distant misty viaduct / horizon line (minimalist, barely there)
    const horY = h * 0.62 + farY;
    ctx.strokeStyle = atm.inkRgba(lineBaseAlpha * 0.68);
    ctx.lineWidth = 0.85;
    const archSpan = Math.max(110, w * 0.14);
    const startArch = Math.floor((-archSpan + (farX % archSpan)) / archSpan) * archSpan;
    ctx.beginPath();
    for (let x = startArch - archSpan; x < w + archSpan * 2; x += archSpan) {
      const px = x + ((farX % archSpan) + archSpan) % archSpan;
      ctx.moveTo(px, horY + 18);
      ctx.arc(px + archSpan * 0.5, horY + 18, archSpan * 0.46, Math.PI, 0, false);
    }
    ctx.stroke();

    // Plane 2 — Single poetic mid-ground Escheresque motif per Act (sparse hairline + gentle wash)
    const cx = w * (0.22 + ((actIndex % 2) * 0.56)) + (midX % (w * 0.18));
    const cy = h * 0.52 + midY;
    ctx.strokeStyle = atm.inkRgba(lineBaseAlpha * (1 + audio.bass * 0.28 + move * 0.22));
    ctx.fillStyle = atm.inkRgba(washAlpha);
    ctx.lineWidth = quality === "standard" ? 0.9 : 1.05;

    const drawStairRibbon = (ox: number, oy: number, steps: number, dx: number, dy: number, flipY: number) => {
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      let sx = ox;
      let sy = oy;
      for (let i = 0; i < steps; i++) {
        ctx.lineTo(sx + dx, sy);
        ctx.lineTo(sx + dx, sy + dy * flipY);
        sx += dx;
        sy += dy * flipY;
      }
      ctx.stroke();
      // Subtle 2.5D underside extrusion line
      ctx.save();
      ctx.strokeStyle = atm.inkRgba(lineBaseAlpha * 0.45);
      ctx.beginPath();
      ctx.moveTo(ox, oy + 12 * flipY);
      ctx.lineTo(sx, sy + 12 * flipY);
      ctx.stroke();
      ctx.restore();
    };

    const drawSkyDoorway = (ox: number, oy: number, dw: number, dh: number) => {
      // Soft glowing dawn-sky opening inside a minimal charcoal arch doorway
      const glow = ctx.createLinearGradient(ox, oy - dh, ox, oy);
      glow.addColorStop(0, `rgba(246, 224, 178, ${0.14 + audio.shimmer * 0.08 + move * 0.06})`);
      glow.addColorStop(1, "rgba(246, 224, 178, 0.0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.moveTo(ox - dw * 0.5, oy);
      ctx.lineTo(ox - dw * 0.5, oy - dh * 0.55);
      ctx.arc(ox, oy - dh * 0.55, dw * 0.5, Math.PI, 0, false);
      ctx.lineTo(ox + dw * 0.5, oy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    };

    const motif = actIndex % 5;
    if (motif === 0) {
      // Harbour Dusk: stairs gently meeting their calm mirrored reflection across the waterline
      drawStairRibbon(w * 0.08 + midX * 0.25, h * 0.64 + midY * 0.35, 5, 22, -12, 1);
      drawStairRibbon(w * 0.08 + midX * 0.25, h * 0.67 + midY * 0.35, 5, 22, -12, -1);
      drawSkyDoorway(w * 0.87 + midX * 0.18, h * 0.66 + midY * 0.28, 38, 72);
    } else if (motif === 1) {
      // Switchboard Towers: calm cantilevered walkway + floating ascending stair ribbon
      ctx.beginPath();
      ctx.moveTo(w * 0.05 + midX * 0.2, h * 0.34 + midY * 0.25);
      ctx.lineTo(w * 0.26 + midX * 0.2, h * 0.34 + midY * 0.25);
      ctx.stroke();
      drawStairRibbon(w * 0.78 + midX * 0.22, h * 0.72 + midY * 0.32, 4, 24, -14, 1);
      drawSkyDoorway(w * 0.12 + midX * 0.18, h * 0.74 + midY * 0.25, 34, 68);
    } else if (motif === 2) {
      // Echo Vaults: two quiet arched cloister doorways opening onto sky wash
      drawSkyDoorway(w * 0.1 + midX * 0.2, h * 0.68 + midY * 0.3, 44, 92);
      drawSkyDoorway(w * 0.9 + midX * 0.2, h * 0.54 + midY * 0.26, 36, 76);
      // Inverted slender arch crown connecting top space
      ctx.beginPath();
      ctx.arc(cx, cy - h * 0.36, Math.min(w, h) * 0.22, Math.PI * 0.12, Math.PI * 0.88, false);
      ctx.stroke();
    } else if (motif === 3) {
      // Inverted Sea-Wall: mirrored calm arch bridges floating in negative space
      const bx = w * 0.84 + midX * 0.2;
      const by = h * 0.5 + midY * 0.3;
      ctx.beginPath();
      ctx.arc(bx, by, 68, Math.PI, 0, false);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(bx, by + 18, 68, 0, Math.PI, false);
      ctx.stroke();
      drawStairRibbon(w * 0.06 + midX * 0.2, h * 0.44 + midY * 0.25, 4, 20, 12, 1);
    } else {
      // Dawn Rooftop Sanctuary: open skyward stair ribbon & luminous terrace doorway
      drawStairRibbon(w * 0.06 + midX * 0.2, h * 0.78 + midY * 0.25, 6, 20, -14, 1);
      drawSkyDoorway(w * 0.88 + midX * 0.2, h * 0.64 + midY * 0.24, 48, 96);
    }

    // Plane 3 — Barely-there foreground outer-margin pier silhouettes (subtle 2.5D depth framing, zero clutter)
    if (quality !== "standard") {
      ctx.strokeStyle = atm.inkRgba(lineBaseAlpha * 0.42);
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      // Left slender arched silhouette far off center
      ctx.moveTo(Math.max(12, w * 0.028) + nearX * 0.25, h * 0.14);
      ctx.quadraticCurveTo(w * 0.015 + nearX * 0.25, h * 0.5, w * 0.032 + nearX * 0.25, h * 0.92);
      // Right whisper line balancing negative space
      ctx.moveTo(w - Math.max(12, w * 0.028) + nearX * 0.25, h * 0.18);
      ctx.quadraticCurveTo(w * 0.985 + nearX * 0.25, h * 0.54, w * 0.968 + nearX * 0.25, h * 0.88);
      ctx.stroke();
    }

    ctx.restore();
  }

  /** Computes organic Saltmere coastal breeze velocity, bent gently toward the active subject & curled around pointer wake. */
  private sampleBreezeFlow(
    x: number,
    y: number,
    targetX: number,
    targetY: number,
    time: number,
    audio: AudioEnergyBands,
    leadBias: number,
  ): [number, number] {
    const moveBoost = 1 + this.movementEnergy * 1.15;
    const baseVx = (0.048 + audio.mid * 0.024) * moveBoost;
    const wave =
      Math.sin(x * 5.2 + time * 0.55) * 0.026 +
      Math.cos(y * 6.4 - time * 0.42) * 0.018;
    let vx = baseVx + wave * 0.5;
    let vy = Math.sin(x * 4.4 - time * 0.38) * 0.022 - 0.008;

    // Gentle leading flow: bend currents gracefully toward the active interactive subject
    if (leadBias > 0.01) {
      const dx = targetX - x;
      const dy = targetY - y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.02 && dist < 0.72) {
        const pull = leadBias * (1 - dist / 0.72) * (0.068 + audio.shimmer * 0.032);
        vx += (dx / dist) * pull;
        vy += (dy / dist) * pull;
      }
    }

    // Organic wake curl around the player's mouse / touch motion
    if (this.pointerActive) {
      const px = x - this.pointerX;
      const py = y - this.pointerY;
      const pd = Math.hypot(px, py);
      if (pd > 0.006 && pd < 0.19) {
        const falloff = 1 - pd / 0.19;
        // Soft parting + gentle swirl following pointer velocity
        vx += (this.pointerVx * 0.11 + (px / pd) * 0.045) * falloff;
        vy += (this.pointerVy * 0.11 + (py / pd) * 0.045) * falloff;
      }
    }

    // Sweeping warm coastal breeze gust on mechanic completion / choice / Act transition
    if (this.gust) {
      const gT = this.gust.age / this.gust.life;
      const env = Math.sin(Math.min(1, gT) * Math.PI);
      const boost = env * env * 0.28;
      vx += this.gust.dirX * boost;
      vy += this.gust.dirY * boost;
    }

    return [vx, vy];
  }

  /**
   * Minimalist living Saltmere breeze ribbons, charcoal-ash flecks, warm lantern motes,
   * and curving leading-flow streams gliding organically toward the active subject.
   */
  private drawBreezeAndLeadingFlow(
    ctx: CanvasRenderingContext2D,
    dt: number,
    target: readonly [number, number],
    atm: BlendedAtmosphere,
    time: number,
    audio: AudioEnergyBands,
    reducedMotion: boolean,
    quality: GraphicsQuality,
    pageMode: RenderPageMode,
  ): void {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    const motionScale = reducedMotion ? 0.12 : 1.0;
    const ribbonCount = quality === "ultra" ? 10 : quality === "high" ? 7 : 4;
    const moteCount = quality === "ultra" ? 56 : quality === "high" ? 36 : 18;
    const leadActive = pageMode === "play" ? 1.0 : pageMode === "title" ? 0.6 : 0.22;

    ctx.save();
    ctx.lineCap = "round";

    // 1. Whisper-thin tapered ink & mist wind ribbons
    for (let i = 0; i < ribbonCount; i++) {
      const rb = this.ribbons[i]!;
      rb.age += safeDt * motionScale;
      const [fx, fy] = this.sampleBreezeFlow(
        rb.x,
        rb.y,
        target[0],
        target[1],
        time,
        audio,
        rb.leadBiased ? leadActive * 0.95 : 0.18,
      );
      rb.vx = rb.vx * 0.86 + fx * 0.14;
      rb.vy = rb.vy * 0.86 + fy * 0.14;
      rb.x += rb.vx * rb.speed * safeDt * motionScale;
      rb.y += rb.vy * rb.speed * safeDt * motionScale;

      rb.points.push({ x: rb.x, y: rb.y });
      if (rb.points.length > rb.maxPoints) rb.points.shift();

      const outOfBounds = rb.x > 1.08 || rb.x < -0.08 || rb.y > 1.08 || rb.y < -0.08;
      if (rb.age > rb.life || outOfBounds) {
        rb.age = 0;
        rb.x = this.gust && this.gust.dirX < 0 ? 1.03 : -0.03;
        rb.y = 0.1 + this.nextRand() * 0.8;
        rb.points = [{ x: rb.x, y: rb.y }];
      }

      if (rb.points.length < 3) continue;
      const lifeFade = Math.sin(Math.min(1, rb.age / rb.life) * Math.PI);
      const baseAlpha =
        (rb.warm ? 0.36 : 0.21) *
        lifeFade *
        (0.82 + this.movementEnergy * 0.45 + audio.shimmer * 0.28 + (this.gust ? 0.45 : 0));

      // Draw delicately tapered ribbon segments
      const n = rb.points.length;
      for (let k = 1; k < n; k++) {
        const u = k / n;
        const taper = Math.sin(u * Math.PI);
        const p0 = rb.points[k - 1]!;
        const p1 = rb.points[k]!;
        if (Math.hypot(p1.x - p0.x, p1.y - p0.y) > 0.12) continue;
        ctx.strokeStyle = rb.warm
          ? `rgba(222, 174, 96, ${baseAlpha * taper})`
          : atm.inkRgba(baseAlpha * taper);
        ctx.lineWidth = (rb.warm ? 1.8 : 1.25) * (0.45 + taper * 0.95);
        ctx.beginPath();
        ctx.moveTo(p0.x * this.width, p0.y * this.height);
        ctx.lineTo(p1.x * this.width, p1.y * this.height);
        ctx.stroke();
      }
    }

    // 2. Sparse charcoal-ash flecks, warm lantern paper motes & luminous leading-flow sparks
    for (let i = 0; i < moteCount; i++) {
      const m = this.motes[i]!;
      m.age += safeDt * motionScale;
      const [fx, fy] = this.sampleBreezeFlow(
        m.x,
        m.y,
        target[0],
        target[1],
        time,
        audio,
        m.leadWeight * leadActive,
      );
      m.x += fx * m.speedScale * safeDt * motionScale;
      m.y += fy * m.speedScale * safeDt * motionScale;

      const arrived = m.leadWeight > 0.8 && Math.hypot(m.x - target[0], m.y - target[1]) < 0.045;
      if (m.age > m.life || arrived || m.x > 1.05 || m.x < -0.05 || m.y > 1.05 || m.y < -0.05) {
        m.age = 0;
        if (m.leadWeight > 0.8) {
          // Spawn softly upstream so leading motes continually drift gracefully toward the live subject
          m.x = Math.max(0.02, Math.min(0.94, target[0] - 0.18 - this.nextRand() * 0.34));
          m.y = Math.max(0.06, Math.min(0.94, target[1] + (this.nextRand() - 0.5) * 0.42));
        } else {
          m.x = this.nextRand() * 0.25 - 0.03;
          m.y = 0.04 + this.nextRand() * 0.92;
        }
      }

      const lifeFade = Math.sin(Math.min(1, m.age / m.life) * Math.PI);
      const pulse =
        lifeFade *
        (0.28 + 0.36 * (0.5 + 0.5 * Math.sin(time * 1.4 + m.phase))) *
        (0.85 + audio.shimmer * 0.5 + this.movementEnergy * 0.35);

      const px = m.x * this.width;
      const py = m.y * this.height;
      if (m.isAsh) {
        ctx.fillStyle = atm.inkRgba(Math.min(0.36, pulse * 0.42));
      } else if (m.warm) {
        ctx.fillStyle = `rgba(244, 206, 136, ${Math.min(0.82, pulse * (m.leadWeight > 0.8 ? 0.95 : 0.64))})`;
      } else {
        ctx.fillStyle = atm.fogDensity > 0.45
          ? `rgba(250, 250, 246, ${Math.min(0.65, pulse * 0.55)})`
          : atm.inkRgba(Math.min(0.32, pulse * 0.36));
      }
      ctx.beginPath();
      ctx.arc(px, py, m.r * (0.85 + audio.high * 0.28), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private roundedPath(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    const rr = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  private drawSubtleHatch(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
  ): void {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 0.8;
    const step = 10;
    ctx.beginPath();
    for (let d = 6; d < w + h - 6; d += step) {
      const x1 = x + Math.max(4, d - h + 4);
      const y1 = y + Math.min(h - 4, d);
      const x2 = x + Math.min(w - 4, d);
      const y2 = y + Math.max(4, d - w + 4);
      if (x2 > x1 && y1 > y2) {
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
      }
    }
    ctx.stroke();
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
      ctx.globalAlpha *= 0.34;
      ctx.lineWidth *= 0.68;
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
