import { SeededRng } from "@demos/core";
import * as THREE from "three";

function rgbParts(hex: number): [number, number, number] {
  return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function shadeRgb(hex: number, delta: number): string {
  const [r, g, b] = rgbParts(hex);
  return `rgb(${clampByte(r + delta)},${clampByte(g + delta)},${clampByte(b + delta)})`;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  return [canvas, ctx];
}

function toTexture(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1, srgb = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Converts a grayscale height canvas into a crisp tileable tangent-space PBR Normal Map (Sobel kernel). */
function heightCanvasToNormalTexture(
  srcCanvas: HTMLCanvasElement,
  strength: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const srcCtx = srcCanvas.getContext("2d")!;
  const src = srcCtx.getImageData(0, 0, w, h).data;
  const [outCanvas, outCtx] = makeCanvas(w, h);
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;

  const sample = (x: number, y: number): number => {
    const wx = (x + w) % w;
    const wy = (y + h) % h;
    return src[(wy * w + wx) * 4]! / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const idx = (y * w + x) * 4;
      dst[idx] = clampByte((-dx * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = clampByte((dy * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = clampByte((dz * invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  outCtx.putImageData(outImg, 0, 0);
  return toTexture(outCanvas, repeatX, repeatY, false);
}

/**
 * Photorealistic soft radial Ambient Occlusion contact-shadow texture (deep warm-umber core fading
 * smoothly to transparent) so hooves, huts, pebbles, and mowers sit grounded with zero hard disc edges.
 */
export function createContactAoTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0.0, "rgba(18, 16, 12, 0.78)");
  grad.addColorStop(0.35, "rgba(20, 18, 14, 0.54)");
  grad.addColorStop(0.68, "rgba(24, 22, 16, 0.20)");
  grad.addColorStop(1.0, "rgba(24, 22, 16, 0.0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/** High-craft needle-felted wool colour texture with tangled curly fibres & rich shadow depth (`org1.jpg`). */
export function createWoolTexture(baseHex: number, accentHex: number, seed: number): THREE.CanvasTexture {
  const rng = new SeededRng(seed);
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = shadeRgb(baseHex, -6);
  ctx.fillRect(0, 0, 256, 256);

  // Soft multi-toned felted wool clumping
  for (let i = 0; i < 360; i++) {
    const x = rng.range(0, 256);
    const y = rng.range(0, 256);
    const rad = rng.range(6, 22);
    ctx.fillStyle = i % 3 === 0 ? shadeRgb(accentHex, rng.range(-24, 18)) : shadeRgb(baseHex, rng.range(-28, 22));
    ctx.globalAlpha = rng.range(0.14, 0.34);
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Deep shadow curls beneath outer wool tufts
  for (let i = 0; i < 520; i++) {
    const x = rng.range(0, 256);
    const y = rng.range(0, 256);
    const len = rng.range(8, 24);
    const ang = rng.range(0, Math.PI * 2);
    const bend = rng.range(-0.9, 0.9);
    ctx.strokeStyle = shadeRgb(baseHex, rng.range(-48, -16));
    ctx.globalAlpha = rng.range(0.24, 0.52);
    ctx.lineWidth = rng.range(1.2, 2.8);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      x + Math.cos(ang + bend) * len * 0.55,
      y + Math.sin(ang + bend) * len * 0.55,
      x + Math.cos(ang) * len,
      y + Math.sin(ang) * len,
    );
    ctx.stroke();
  }

  // Fine sunlit outer needle-felted wool strands
  for (let i = 0; i < 950; i++) {
    const x = rng.range(0, 256);
    const y = rng.range(0, 256);
    const len = rng.range(6, 22);
    const ang = rng.range(0, Math.PI * 2);
    const bend = rng.range(-0.75, 0.75);
    ctx.strokeStyle =
      i % 4 === 0 ? shadeRgb(accentHex, rng.range(4, 34)) : shadeRgb(baseHex, rng.range(-18, 36));
    ctx.globalAlpha = rng.range(0.32, 0.72);
    ctx.lineWidth = rng.range(0.8, 2.1);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      x + Math.cos(ang + bend) * len * 0.52,
      y + Math.sin(ang + bend) * len * 0.52,
      x + Math.cos(ang) * len,
      y + Math.sin(ang) * len,
    );
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return toTexture(canvas, 2, 2, true);
}

/** High-frequency grayscale felt fuzz bump map so wool looks softly tufted, never smooth plastic. */
function paintWoolHeightCanvas(seed: number): HTMLCanvasElement {
  const rng = new SeededRng(seed);
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = "#7e7e7e";
  ctx.fillRect(0, 0, 256, 256);

  // Tuft pillows & needle-felted curl mounds
  for (let i = 0; i < 300; i++) {
    const v = Math.round(rng.range(58, 208));
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.globalAlpha = 0.26;
    ctx.beginPath();
    ctx.arc(rng.range(0, 256), rng.range(0, 256), rng.range(4, 15), 0, Math.PI * 2);
    ctx.fill();
  }
  // Dense tangled wool fiber threads
  ctx.globalAlpha = 0.72;
  for (let i = 0; i < 1450; i++) {
    const v = Math.round(rng.range(40, 240));
    ctx.strokeStyle = `rgb(${v},${v},${v})`;
    ctx.lineWidth = rng.range(0.85, 2.2);
    const x = rng.range(0, 256);
    const y = rng.range(0, 256);
    const ang = rng.range(0, Math.PI * 2);
    const len = rng.range(6, 20);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      x + Math.cos(ang + 0.55) * len * 0.5,
      y + Math.sin(ang + 0.55) * len * 0.5,
      x + Math.cos(ang) * len,
      y + Math.sin(ang) * len,
    );
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return canvas;
}

export function createWoolBumpTexture(seed: number): THREE.CanvasTexture {
  return toTexture(paintWoolHeightCanvas(seed), 2, 2, false);
}

/** Tangent-space PBR Normal Map for tactile macro needle-felted wool micro-fibers (`org1.jpg`). */
export function createWoolNormalTexture(seed: number, repeat = 2): THREE.CanvasTexture {
  return heightCanvasToNormalTexture(paintWoolHeightCanvas(seed), 2.1, repeat, repeat);
}

/** Natural weathered horn ring-band texture (subtle ridged keratin grooves). */
function paintHornHeightCanvas(seed: number): HTMLCanvasElement {
  const rng = new SeededRng(seed);
  const [canvas, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 3) {
    const v = Math.round(118 + Math.sin(x * 0.62) * 48 + rng.range(-14, 14));
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, 0, 2.5, 128);
  }
  return canvas;
}

export function createHornBumpTexture(seed: number): THREE.CanvasTexture {
  return toTexture(paintHornHeightCanvas(seed), 2, 1, false);
}

/** Tangent-space Normal Map for weathered Highland horn keratin ridges. */
export function createHornNormalTexture(seed: number): THREE.CanvasTexture {
  return heightCanvasToNormalTexture(paintHornHeightCanvas(seed), 1.8, 2, 1);
}

/** Hand-knitted sweater rib texture for the first-person sleeve and coastal farmers. */
export function createKnitTexture(baseHex: number, seed: number): THREE.CanvasTexture {
  const rng = new SeededRng(seed);
  const [canvas, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = shadeRgb(baseHex, 0);
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 8) {
    for (let x = 0; x < 128; x += 8) {
      ctx.strokeStyle = shadeRgb(baseHex, rng.range(-28, 22));
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(x + 1, y + 1);
      ctx.lineTo(x + 4, y + 7);
      ctx.lineTo(x + 7, y + 1);
      ctx.stroke();
    }
  }
  return toTexture(canvas, 3, 3, true);
}

/**
 * Neutral tactile diorama ground detail texture multiplied with multi-zone vertex colours
 * so mossy turf, dry heather, warm beach sand, and croft earth share rich organic micro-grain.
 */
export function createTerrainDetailTexture(seed: number, repeat = 18): THREE.CanvasTexture {
  const rng = new SeededRng(seed);
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = "#e6e4de";
  ctx.fillRect(0, 0, 256, 256);

  // Soft mottled diorama flock & pebble variation
  for (let i = 0; i < 420; i++) {
    const v = Math.round(rng.range(188, 250));
    ctx.fillStyle = `rgb(${v},${v},${v - 3})`;
    ctx.globalAlpha = rng.range(0.16, 0.36);
    ctx.beginPath();
    ctx.arc(rng.range(0, 256), rng.range(0, 256), rng.range(3, 16), 0, Math.PI * 2);
    ctx.fill();
  }
  // Fine grass / sand ripple micro-strokes
  for (let i = 0; i < 1100; i++) {
    const v = Math.round(rng.range(165, 252));
    ctx.strokeStyle = `rgb(${v},${v},${v - 4})`;
    ctx.globalAlpha = rng.range(0.18, 0.42);
    ctx.lineWidth = rng.range(0.8, 1.8);
    const x = rng.range(0, 256);
    const y = rng.range(0, 256);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + rng.range(-4, 4), y + rng.range(-4, 4));
    ctx.stroke();
  }
  // Tiny organic flecks
  for (let i = 0; i < 650; i++) {
    const v = Math.round(rng.range(140, 255));
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.globalAlpha = rng.range(0.18, 0.45);
    ctx.fillRect(rng.range(0, 255), rng.range(0, 255), rng.range(1, 2.5), rng.range(1, 2.5));
  }
  ctx.globalAlpha = 1;
  return toTexture(canvas, repeat, repeat, true);
}

/** Tactile diorama ground bump & tangent-space normal maps (flocking, moss grain, soil grit & sand ripples). */
function paintTerrainHeightCanvas(seed: number): HTMLCanvasElement {
  const rng = new SeededRng(seed);
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, 256, 256);
  // Subtle wind-swept coastal sand/soil undulation
  for (let y = 0; y < 256; y += 12) {
    ctx.strokeStyle = "rgba(165, 165, 165, 0.25)";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(85, y + 3, 170, y - 3, 256, y);
    ctx.stroke();
  }
  for (let i = 0; i < 720; i++) {
    const v = Math.round(rng.range(45, 222));
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.globalAlpha = 0.3;
    ctx.beginPath();
    ctx.arc(rng.range(0, 256), rng.range(0, 256), rng.range(1.6, 8.5), 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 1400; i++) {
    const v = Math.round(rng.range(36, 240));
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.globalAlpha = 0.42;
    ctx.fillRect(rng.range(0, 254), rng.range(0, 254), rng.range(1, 2.8), rng.range(1, 2.8));
  }
  ctx.globalAlpha = 1;
  return canvas;
}

export function createTerrainBumpTexture(seed: number, repeat = 18): THREE.CanvasTexture {
  return toTexture(paintTerrainHeightCanvas(seed), repeat, repeat, false);
}

export function createTerrainNormalTexture(seed: number, repeat = 22): THREE.CanvasTexture {
  return heightCanvasToNormalTexture(paintTerrainHeightCanvas(seed), 2.3, repeat, repeat);
}

/**
 * Painted photographic Scottish golden-hour coastal sky dome & PMREM HDRI (`org1.jpg`):
 * Deep Hebridean marine blue zenith -> warm golden-amber sunlit coastal horizon mist -> sunlit layered clouds.
 */
export function createCoastalSkyTexture(seed: number): THREE.CanvasTexture {
  const rng = new SeededRng(seed);
  const [canvas, ctx] = makeCanvas(1024, 512);

  // Sky dome equirectangular gradient (y=0 zenith, y=256 horizon, y=512 nadir)
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, "#3b658c"); // deep coastal zenith blue (richer macro photographic contrast!)
  grad.addColorStop(0.2, "#638db0"); // airy Scottish sea-sky
  grad.addColorStop(0.37, "#a8c1cf"); // misty marine band
  grad.addColorStop(0.465, "#f1dfb8"); // warm golden-hour sunlit coastal horizon (`org1.jpg`!)
  grad.addColorStop(0.505, "#e6cda0"); // amber horizon glow
  grad.addColorStop(0.58, "#5d787d"); // distant slate-teal sea reflection under horizon
  grad.addColorStop(1.0, "#2f3c33"); // rich mossy ground bounce for PMREM hemisphere
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  // Crisp low golden-hour coastal sun disc + atmospheric halo (gives realistic catchlights in wet cow eyes!)
  const sunGlow = ctx.createRadialGradient(710, 198, 4, 710, 198, 250);
  sunGlow.addColorStop(0.0, "rgba(255, 252, 236, 1.0)");
  sunGlow.addColorStop(0.06, "rgba(255, 242, 200, 0.95)");
  sunGlow.addColorStop(0.24, "rgba(255, 224, 165, 0.56)");
  sunGlow.addColorStop(0.58, "rgba(242, 208, 164, 0.18)");
  sunGlow.addColorStop(1.0, "rgba(242, 208, 164, 0.0)");
  ctx.fillStyle = sunGlow;
  ctx.fillRect(0, 0, 1024, 360);

  // Layered photographic cumulus & silver-lined coastal cloud banks (warm sunlit tops + cool slate undersides!)
  for (let i = 0; i < 82; i++) {
    const cx = rng.range(0, 1024);
    const cy = rng.range(48, 230);
    const rx = rng.range(42, 165);
    const ry = rng.range(11, 34);
    const nearSun = Math.max(0, 1 - Math.abs(cx - 710) / 360);
    const rTop = Math.round(244 + nearSun * 11);
    const gTop = Math.round(237 + nearSun * 6);
    const bTop = Math.round(224 - nearSun * 14);
    const cg = ctx.createRadialGradient(cx, cy - ry * 0.25, rx * 0.08, cx, cy, rx);
    cg.addColorStop(0, `rgba(${rTop}, ${gTop}, ${bTop}, ${rng.range(0.26, 0.54)})`);
    cg.addColorStop(0.52, `rgba(196, 208, 218, ${rng.range(0.14, 0.28)})`);
    cg.addColorStop(1, "rgba(176, 192, 204, 0)");
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Soft warm coastal sea-mist veil hugging the horizon line
  const mist = ctx.createLinearGradient(0, 218, 0, 276);
  mist.addColorStop(0, "rgba(242, 228, 204, 0)");
  mist.addColorStop(0.52, "rgba(244, 230, 202, 0.52)");
  mist.addColorStop(1, "rgba(204, 212, 206, 0)");
  ctx.fillStyle = mist;
  ctx.fillRect(0, 218, 1024, 58);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.needsUpdate = true;
  return tex;
}

/** Mossy coastal turf with dry grass wisps and tiny wildflower speckles. */
export function createTurfTexture(baseHex: number, seed: number, repeat = 8): THREE.CanvasTexture {
  const rng = new SeededRng(seed);
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = shadeRgb(baseHex, 0);
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 240; i++) {
    ctx.fillStyle = shadeRgb(baseHex, rng.range(-22, 18));
    ctx.globalAlpha = 0.25;
    ctx.beginPath();
    ctx.arc(rng.range(0, 256), rng.range(0, 256), rng.range(6, 24), 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 600; i++) {
    const x = rng.range(0, 256);
    const y = rng.range(0, 256);
    ctx.strokeStyle = i % 5 === 0 ? "#8d7c49" : shadeRgb(baseHex, rng.range(-30, 24));
    ctx.globalAlpha = rng.range(0.35, 0.72);
    ctx.lineWidth = rng.range(0.9, 1.8);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + rng.range(-3, 3), y - rng.range(4, 10));
    ctx.stroke();
  }
  ctx.globalAlpha = 0.9;
  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = i % 2 === 0 ? "#f0ecdc" : "#e3c556";
    ctx.beginPath();
    ctx.arc(rng.range(4, 252), rng.range(4, 252), rng.range(1.4, 2.5), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  return toTexture(canvas, repeat, repeat, true);
}

/** Torn brown peat soil for mower-scarred coastal patches. */
export function createScarredPeatTexture(baseHex: number, seed: number): THREE.CanvasTexture {
  const rng = new SeededRng(seed);
  const [canvas, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = shadeRgb(baseHex, 0);
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 240; i++) {
    ctx.fillStyle = shadeRgb(baseHex, rng.range(-26, 22));
    ctx.globalAlpha = 0.45;
    ctx.fillRect(rng.range(0, 124), rng.range(0, 124), rng.range(3, 12), rng.range(2, 6));
  }
  ctx.strokeStyle = shadeRgb(baseHex, -28);
  ctx.globalAlpha = 0.38;
  ctx.lineWidth = 3;
  for (let y = 16; y < 128; y += 28) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(128, y + rng.range(-5, 5));
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return toTexture(canvas, 2, 2, true);
}

/** Warm coastal sand with subtle shell flecks and wind ripples. */
export function createSandTexture(baseHex: number, seed: number, repeat = 6): THREE.CanvasTexture {
  const rng = new SeededRng(seed);
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = shadeRgb(baseHex, 0);
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 14) {
    ctx.strokeStyle = shadeRgb(baseHex, -12);
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(85, y + 4, 170, y - 4, 256, y);
    ctx.stroke();
  }
  for (let i = 0; i < 550; i++) {
    ctx.fillStyle = shadeRgb(baseHex, rng.range(-28, 22));
    ctx.globalAlpha = rng.range(0.25, 0.55);
    ctx.fillRect(rng.range(0, 255), rng.range(0, 255), rng.range(1, 3), rng.range(1, 3));
  }
  ctx.globalAlpha = 1;
  return toTexture(canvas, repeat, repeat, true);
}

/** Salt-bleached weathered driftwood timber texture with plank grooves and nail heads. */
export function createDriftwoodTexture(baseHex: number, seed: number): THREE.CanvasTexture {
  const rng = new SeededRng(seed);
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = shadeRgb(baseHex, 0);
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 3) {
    ctx.strokeStyle = shadeRgb(baseHex, rng.range(-26, 20));
    ctx.globalAlpha = 0.42;
    ctx.lineWidth = rng.range(1, 2.4);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y + rng.range(-2, 2));
    ctx.stroke();
  }
  // Plank seams & weathered knots
  ctx.strokeStyle = shadeRgb(baseHex, -42);
  ctx.globalAlpha = 0.65;
  ctx.lineWidth = 2.5;
  for (let y = 32; y < 256; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return toTexture(canvas, 1, 1, true);
}

/** Tangent-space Normal Map for weathered timber planks, wood grain, and deep board seams. */
export function createDriftwoodNormalTexture(seed: number): THREE.CanvasTexture {
  const rng = new SeededRng(seed);
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = "#8c8c8c";
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    const v = Math.round(rng.range(92, 182));
    ctx.strokeStyle = `rgb(${v},${v},${v})`;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = rng.range(1, 2.2);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y + rng.range(-1.5, 1.5));
    ctx.stroke();
  }
  ctx.globalAlpha = 0.9;
  ctx.strokeStyle = "#262626";
  ctx.lineWidth = 3;
  for (let y = 32; y < 256; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return heightCanvasToNormalTexture(canvas, 2.2, 1, 1);
}

/** Handcrafted weathered roof shingles for coastal shacks (`org1.jpg` panel 4). */
export function createShingleTexture(baseHex: number, seed: number): THREE.CanvasTexture {
  const rng = new SeededRng(seed);
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = shadeRgb(baseHex, -14);
  ctx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 12; row++) {
    const y = row * 22;
    const offset = (row % 2) * 14;
    for (let x = -14; x < 270; x += 28) {
      ctx.fillStyle = shadeRgb(baseHex, rng.range(-22, 22));
      ctx.fillRect(x + offset + 1, y + 1, 26, 20);
      // Subtle moss lichen fleck on occasional weathered shingles
      if (rng.next() < 0.22) {
        ctx.fillStyle = "rgba(96, 118, 66, 0.42)";
        ctx.fillRect(x + offset + 4, y + 11, rng.range(6, 16), rng.range(4, 8));
      }
      ctx.strokeStyle = shadeRgb(baseHex, -38);
      ctx.lineWidth = 1.6;
      ctx.strokeRect(x + offset + 1, y + 1, 26, 20);
    }
  }
  return toTexture(canvas, 2, 2, true);
}

/** Tangent-space Normal Map for stepped overlapping wooden/slate croft roof shingles. */
export function createShingleNormalTexture(seed: number): THREE.CanvasTexture {
  const rng = new SeededRng(seed);
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = "#505050";
  ctx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 12; row++) {
    const y = row * 22;
    const offset = (row % 2) * 14;
    for (let x = -14; x < 270; x += 28) {
      const g = ctx.createLinearGradient(0, y, 0, y + 20);
      const peak = Math.round(rng.range(180, 232));
      g.addColorStop(0, "rgb(115,115,115)");
      g.addColorStop(0.85, `rgb(${peak},${peak},${peak})`);
      g.addColorStop(1, "rgb(36,36,36)");
      ctx.fillStyle = g;
      ctx.fillRect(x + offset + 1, y + 1, 26, 20);
    }
  }
  return heightCanvasToNormalTexture(canvas, 2.4, 2, 2);
}

/** Riveted weathered galvanized sheet-metal texture with scratches & rust streaks for scrappy robotic mowers (`org1.jpg`). */
export function createTinTexture(baseHex: number, seed: number): THREE.CanvasTexture {
  const rng = new SeededRng(seed);
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = shadeRgb(baseHex, 0);
  ctx.fillRect(0, 0, 256, 256);

  // Brushed galvanized crystal mottling & warm coastal rust streaks
  for (let i = 0; i < 360; i++) {
    const isRust = i % 6 === 0;
    ctx.fillStyle = isRust ? "#964b22" : shadeRgb(baseHex, rng.range(-26, 26));
    ctx.globalAlpha = isRust ? rng.range(0.2, 0.46) : rng.range(0.16, 0.34);
    ctx.fillRect(rng.range(0, 240), rng.range(0, 240), rng.range(6, 28), rng.range(5, 22));
  }
  // Fine horizontal brushed metal grain & bright exposed bare-zinc scratches
  for (let y = 0; y < 256; y += 3) {
    ctx.strokeStyle = shadeRgb(baseHex, rng.range(-20, 20));
    ctx.globalAlpha = 0.2;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  for (let i = 0; i < 38; i++) {
    const x = rng.range(12, 244);
    const y = rng.range(12, 244);
    const ang = rng.range(0, Math.PI * 2);
    const len = rng.range(10, 34);
    ctx.strokeStyle = shadeRgb(baseHex, 52);
    ctx.globalAlpha = rng.range(0.28, 0.58);
    ctx.lineWidth = rng.range(0.8, 1.5);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }
  // Welded seam & raised corner rivets with rust drip halos
  ctx.globalAlpha = 0.78;
  ctx.strokeStyle = shadeRgb(baseHex, -52);
  ctx.lineWidth = 3;
  ctx.strokeRect(6, 6, 244, 244);
  ctx.strokeRect(6, 128, 244, 1.5);
  for (const [rx, ry] of [
    [18, 18],
    [238, 18],
    [18, 238],
    [238, 238],
    [128, 18],
    [128, 238],
    [18, 128],
    [238, 128],
  ]) {
    ctx.fillStyle = "rgba(146, 70, 28, 0.52)";
    ctx.beginPath();
    ctx.arc(rx, ry + 4, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = shadeRgb(baseHex, -58);
    ctx.beginPath();
    ctx.arc(rx, ry, 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = shadeRgb(baseHex, 38);
    ctx.beginPath();
    ctx.arc(rx - 1, ry - 1, 1.9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  return toTexture(canvas, 1, 1, true);
}

/** Tangent-space Normal Map for riveted, scratched, dented galvanized tin mower panels. */
export function createTinNormalTexture(seed: number): THREE.CanvasTexture {
  const rng = new SeededRng(seed);
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, 256, 256);
  // Subtle hammered dents & zinc spangle
  for (let i = 0; i < 160; i++) {
    const v = Math.round(rng.range(92, 168));
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.globalAlpha = 0.24;
    ctx.beginPath();
    ctx.arc(rng.range(0, 256), rng.range(0, 256), rng.range(5, 18), 0, Math.PI * 2);
    ctx.fill();
  }
  // Engraved scratches
  ctx.globalAlpha = 0.65;
  for (let i = 0; i < 42; i++) {
    const x = rng.range(10, 246);
    const y = rng.range(10, 246);
    const ang = rng.range(0, Math.PI * 2);
    const len = rng.range(8, 30);
    ctx.strokeStyle = "#3c3c3c";
    ctx.lineWidth = rng.range(0.9, 1.8);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }
  // Recessed panel weld seams + raised hemispherical rivets
  ctx.globalAlpha = 0.9;
  ctx.strokeStyle = "#282828";
  ctx.lineWidth = 3;
  ctx.strokeRect(6, 6, 244, 244);
  ctx.strokeRect(6, 128, 244, 2);
  for (const [rx, ry] of [
    [18, 18],
    [238, 18],
    [18, 238],
    [238, 238],
    [128, 18],
    [128, 238],
    [18, 128],
    [238, 128],
  ]) {
    const rg = ctx.createRadialGradient(rx, ry, 0.5, rx, ry, 5.2);
    rg.addColorStop(0, "#ffffff");
    rg.addColorStop(0.65, "#c8c8c8");
    rg.addColorStop(1, "#606060");
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(rx, ry, 5.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  return heightCanvasToNormalTexture(canvas, 2.3, 1, 1);
}

/** Spatially-varying roughness map for weathered galvanized tin (shiny bare scratches vs matte rust spots). */
export function createTinRoughnessTexture(seed: number): THREE.CanvasTexture {
  const rng = new SeededRng(seed);
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = "rgb(142,142,142)"; // ~0.56 base galvanized metal roughness
  ctx.fillRect(0, 0, 256, 256);
  // Matte rusty patches (high roughness ~0.88)
  for (let i = 0; i < 65; i++) {
    ctx.fillStyle = "rgba(228,228,228,0.52)";
    ctx.beginPath();
    ctx.arc(rng.range(0, 256), rng.range(0, 256), rng.range(6, 22), 0, Math.PI * 2);
    ctx.fill();
  }
  // Exposed shiny scratched metal streaks (low roughness ~0.26)
  for (let i = 0; i < 36; i++) {
    const x = rng.range(10, 246);
    const y = rng.range(10, 246);
    const ang = rng.range(0, Math.PI * 2);
    const len = rng.range(10, 34);
    ctx.strokeStyle = "rgba(68,68,68,0.75)";
    ctx.lineWidth = rng.range(1, 2);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }
  return toTexture(canvas, 1, 1, false);
}

/** Woven Scottish Royal-Highland wool tartan plaid texture for Lord Archibald's Judge-o-Matic Carriage. */
export function createTartanFabricTexture(seed: number): THREE.CanvasTexture {
  const rng = new SeededRng(seed);
  const [canvas, ctx] = makeCanvas(256, 256);

  // Deep warm madder-crimson Highland wool base
  ctx.fillStyle = "#6c2228";
  ctx.fillRect(0, 0, 256, 256);

  // Classic woven tartan bands: heather-pine green, deep navy-charcoal, and warm ochre-gold overchecks
  const bands: readonly [number, number, string][] = [
    [0, 34, "rgba(32, 62, 46, 0.72)"],
    [128, 34, "rgba(32, 62, 46, 0.72)"],
    [34, 12, "rgba(26, 28, 36, 0.62)"],
    [162, 12, "rgba(26, 28, 36, 0.62)"],
    [82, 14, "rgba(28, 34, 42, 0.52)"],
    [210, 14, "rgba(28, 34, 42, 0.52)"],
    [15, 4, "rgba(208, 162, 68, 0.85)"],
    [143, 4, "rgba(208, 162, 68, 0.85)"],
    [88, 3, "rgba(218, 178, 86, 0.78)"],
    [216, 3, "rgba(218, 178, 86, 0.78)"],
  ];

  // Vertical warp stripes
  for (const [pos, width, color] of bands) {
    ctx.fillStyle = color;
    ctx.fillRect(pos, 0, width, 256);
  }
  // Horizontal weft stripes (semi-transparent to produce authentic diagonal twill intersections)
  for (const [pos, width, color] of bands) {
    ctx.fillStyle = color;
    ctx.fillRect(0, pos, 256, width);
  }

  // Subtle woven diagonal wool twill threads & organic felted fiber fuzz
  for (let i = 0; i < 680; i++) {
    const x = rng.range(0, 256);
    const y = rng.range(0, 256);
    const bright = i % 2 === 0;
    ctx.strokeStyle = bright ? "rgba(246, 232, 206, 0.14)" : "rgba(20, 14, 12, 0.2)";
    ctx.lineWidth = rng.range(0.8, 1.5);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 4, y + 4);
    ctx.stroke();
  }
  return toTexture(canvas, 2, 2, true);
}

/** Rich aged brushed-brass albedo with directional lathe brush strokes, patina edges, and riveted seams. */
export function createBrushedBrassTexture(seed: number): THREE.CanvasTexture {
  const rng = new SeededRng(seed);
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = "#c99a3b";
  ctx.fillRect(0, 0, 256, 256);

  // Warm antique patina mottling
  for (let i = 0; i < 240; i++) {
    const darkPatina = i % 4 === 0;
    ctx.fillStyle = darkPatina ? "#7e5a20" : shadeRgb(0xc99a3b, rng.range(-24, 24));
    ctx.globalAlpha = darkPatina ? rng.range(0.14, 0.34) : rng.range(0.12, 0.28);
    ctx.fillRect(rng.range(0, 236), rng.range(0, 236), rng.range(8, 30), rng.range(6, 24));
  }
  // Fine horizontal brushed-brass grain
  for (let y = 0; y < 256; y += 2) {
    ctx.strokeStyle = shadeRgb(0xd4a644, rng.range(-26, 28));
    ctx.globalAlpha = rng.range(0.14, 0.32);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  // Patinated panel border & brass rivets
  ctx.globalAlpha = 0.72;
  ctx.strokeStyle = "#6c4c18";
  ctx.lineWidth = 4;
  ctx.strokeRect(5, 5, 246, 246);
  for (const [rx, ry] of [
    [16, 16],
    [240, 16],
    [16, 240],
    [240, 240],
    [128, 16],
    [128, 240],
  ]) {
    ctx.fillStyle = "#5c3f12";
    ctx.beginPath();
    ctx.arc(rx, ry, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f2d680";
    ctx.beginPath();
    ctx.arc(rx - 1, ry - 1, 2.0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  return toTexture(canvas, 1, 1, true);
}

/** Spatially-varying roughness map for aged brushed brass (burnished streaks vs matte antique patina). */
export function createBrushedBrassRoughnessTexture(seed: number): THREE.CanvasTexture {
  const rng = new SeededRng(seed);
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = "rgb(112,112,112)";
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 80; i++) {
    ctx.fillStyle = "rgba(196,196,196,0.42)";
    ctx.beginPath();
    ctx.arc(rng.range(0, 256), rng.range(0, 256), rng.range(6, 24), 0, Math.PI * 2);
    ctx.fill();
  }
  for (let y = 0; y < 256; y += 3) {
    const v = Math.round(rng.range(64, 134));
    ctx.strokeStyle = `rgba(${v},${v},${v},0.48)`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  return toTexture(canvas, 1, 1, false);
}

/** Painted weathered wooden Seaside Fair sign texture. */
export function createFairSignTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 224);
  ctx.fillStyle = "#5c4532";
  ctx.fillRect(0, 0, 512, 224);
  ctx.strokeStyle = "#d9c49c";
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 204);

  ctx.fillStyle = "#f2e7d0";
  ctx.font = "700 44px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("SEASIDE FAIR", 256, 76);

  ctx.fillStyle = "#e3be58";
  ctx.font = "700 30px sans-serif";
  ctx.fillText("GOLDEN BELL CONTEST", 256, 126);

  ctx.fillStyle = "#d2c4a8";
  ctx.font = "600 22px sans-serif";
  ctx.fillText("BRUSH · GROW LINEAGE · RESTORE PASTURE", 256, 174);

  return toTexture(canvas, 1, 1, true);
}

/** Crisp floating placard texture for cow tags, shotgun warnings, and gate banners. */
export function createTagTexture(
  title: string,
  subtitle: string,
  bgColor: string,
  borderColor: string,
  textColor = "#f5efe0",
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(320, 96);
  ctx.clearRect(0, 0, 320, 96);
  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.roundRect(6, 6, 308, 84, 14);
  ctx.fill();
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = textColor;
  ctx.textAlign = "center";
  ctx.font = "700 30px sans-serif";
  ctx.fillText(title, 160, subtitle ? 44 : 58);

  if (subtitle) {
    ctx.fillStyle = "#e5cf8e";
    ctx.font = "600 22px monospace";
    ctx.fillText(subtitle, 160, 76);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Stop-motion cardboard judging scorecard texture for Lord Archibald's eccentric antiques. */
export function createScorecardTexture(
  headline: string,
  subtext: string,
  accentHex = "#c94232",
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 176);
  // Warm cream card stock with subtle fiber grain
  ctx.fillStyle = "#f5eedc";
  ctx.beginPath();
  ctx.roundRect(8, 8, 240, 160, 14);
  ctx.fill();

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 8;
  ctx.stroke();

  ctx.strokeStyle = "rgba(92, 69, 50, 0.35)";
  ctx.lineWidth = 2;
  ctx.strokeRect(19, 19, 218, 138);

  ctx.fillStyle = accentHex;
  ctx.textAlign = "center";
  ctx.font = "800 50px sans-serif";
  ctx.fillText(headline, 128, 92);

  ctx.fillStyle = "#3a2e25";
  ctx.font = "700 22px sans-serif";
  ctx.fillText(subtext, 128, 132);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Hand-painted pastel Scottish stripe & wool-knit pattern for the floating teacup lighthouse buoy. */
export function createTeacupPatternTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 128);
  ctx.fillStyle = "#b8d9e6";
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = "#f4efe4";
  ctx.fillRect(0, 0, 256, 18);
  ctx.fillRect(0, 110, 256, 18);
  // Soft hand-stitched coastal wave scallop band
  ctx.strokeStyle = "#4d7f96";
  ctx.lineWidth = 5;
  ctx.beginPath();
  for (let x = 0; x <= 256; x += 32) {
    ctx.arc(x + 16, 64, 16, Math.PI, 0, false);
  }
  ctx.stroke();
  ctx.fillStyle = "#e2be58";
  for (let x = 16; x < 256; x += 32) {
    ctx.beginPath();
    ctx.arc(x, 36, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  return toTexture(canvas, 2, 1, true);
}

/**
 * High-resolution alpha-cutout layered Highland cow hair-card texture:
 * Paints ~220 individual tapered, gently waved hair strands with darker root AO,
 * rich natural auburn/ginger/chestnut/dark-peat strand variation, and sunlit copper/honey tips.
 */
export function createHairCardTexture(
  baseHex: number,
  tipHex: number,
  seed: number,
): THREE.CanvasTexture {
  const rng = new SeededRng(seed + 4111);
  const w = 256;
  const h = 512;
  const [canvas, ctx] = makeCanvas(w, h);
  ctx.clearRect(0, 0, w, h);

  const base = new THREE.Color(baseHex);
  const root = base.clone().multiplyScalar(0.36);
  const mid = base.clone();
  const tip = new THREE.Color(tipHex).lerp(new THREE.Color(0xf4d29c), 0.28);
  const col = new THREE.Color();

  // Soft opaque undercoat near the root so hair cards never show bald gaps against the body
  const underGrad = ctx.createLinearGradient(0, 0, 0, h * 0.62);
  underGrad.addColorStop(0, `rgba(${Math.round(root.r * 255)},${Math.round(root.g * 255)},${Math.round(root.b * 255)},0.96)`);
  underGrad.addColorStop(0.58, `rgba(${Math.round(mid.r * 255)},${Math.round(mid.g * 255)},${Math.round(mid.b * 255)},0.82)`);
  underGrad.addColorStop(1, `rgba(${Math.round(mid.r * 255)},${Math.round(mid.g * 255)},${Math.round(mid.b * 255)},0)`);
  ctx.beginPath();
  ctx.moveTo(w * 0.14, 0);
  ctx.lineTo(w * 0.86, 0);
  ctx.quadraticCurveTo(w * 0.92, h * 0.45, w * 0.5, h * 0.64);
  ctx.quadraticCurveTo(w * 0.08, h * 0.45, w * 0.14, 0);
  ctx.closePath();
  ctx.fillStyle = underGrad;
  ctx.fill();

  // 240 individual curved tapering Highland hair strands with feathered tips!
  for (let i = 0; i < 240; i++) {
    const startX = rng.range(w * 0.1, w * 0.9);
    const centerBias = Math.abs(startX / w - 0.5) * 2; // 0 center, 1 edge
    const strandLen = h * rng.range(0.58, 0.99) * (1 - centerBias * 0.26);
    const wave1 = rng.range(-26, 26);
    const wave2 = rng.range(-34, 34);
    const endX = startX + wave2 * 0.55;
    const width = rng.range(2.2, 6.2);

    const shade = rng.range(-0.14, 0.16);
    const isHighlight = i % 9 === 0;
    const strandMid = col.copy(mid).offsetHSL(rng.range(-0.02, 0.02), rng.range(-0.06, 0.08), shade).clone();
    const strandTip = isHighlight
      ? tip.clone().lerp(new THREE.Color(0xfff0cc), 0.35)
      : tip.clone().offsetHSL(rng.range(-0.02, 0.02), rng.range(-0.05, 0.06), shade * 0.8);

    const g = ctx.createLinearGradient(startX, 0, endX, strandLen);
    g.addColorStop(0, `rgba(${Math.round(root.r * 255)},${Math.round(root.g * 255)},${Math.round(root.b * 255)},0.98)`);
    g.addColorStop(0.32, `rgba(${Math.round(strandMid.r * 255)},${Math.round(strandMid.g * 255)},${Math.round(strandMid.b * 255)},0.96)`);
    g.addColorStop(0.84, `rgba(${Math.round(strandTip.r * 255)},${Math.round(strandTip.g * 255)},${Math.round(strandTip.b * 255)},0.92)`);
    g.addColorStop(1, `rgba(${Math.round(strandTip.r * 255)},${Math.round(strandTip.g * 255)},${Math.round(strandTip.b * 255)},0.0)`);

    ctx.strokeStyle = g;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(startX, 0);
    ctx.bezierCurveTo(
      startX + wave1 * 0.5,
      strandLen * 0.34,
      startX - wave1 * 0.45 + wave2 * 0.3,
      strandLen * 0.68,
      endX,
      strandLen,
    );
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** Longitudinal tangent-space normal map giving Highland hair cards crisp anisotropic-feel strand specular sheen. */
export function createHairCardNormalTexture(seed: number): THREE.CanvasTexture {
  const rng = new SeededRng(seed + 4229);
  const w = 128;
  const h = 128;
  const [canvas, ctx] = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const d = img.data;
  const colShift = new Float32Array(w);
  for (let x = 0; x < w; x++) colShift[x] = rng.range(0, Math.PI * 2);

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const nx =
        Math.sin(x * 0.68 + Math.sin(v * 7.2 + colShift[x % 16]!) * 1.4) * 0.45 +
        Math.sin(x * 1.55 + v * 4.5) * 0.25;
      const ny = Math.cos(v * 6.0 + x * 0.12) * 0.12;
      const nz = Math.sqrt(Math.max(0.1, 1 - nx * nx - ny * ny));
      d[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}
