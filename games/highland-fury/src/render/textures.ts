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
export function createWoolBumpTexture(seed: number): THREE.CanvasTexture {
  const rng = new SeededRng(seed);
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = "#7e7e7e";
  ctx.fillRect(0, 0, 256, 256);

  // Tuft pillows
  for (let i = 0; i < 240; i++) {
    const v = Math.round(rng.range(68, 198));
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.globalAlpha = 0.25;
    ctx.beginPath();
    ctx.arc(rng.range(0, 256), rng.range(0, 256), rng.range(5, 16), 0, Math.PI * 2);
    ctx.fill();
  }
  // Fine tangled wool threads
  ctx.globalAlpha = 0.7;
  for (let i = 0; i < 1100; i++) {
    const v = Math.round(rng.range(50, 230));
    ctx.strokeStyle = `rgb(${v},${v},${v})`;
    ctx.lineWidth = rng.range(0.9, 2.3);
    const x = rng.range(0, 256);
    const y = rng.range(0, 256);
    const ang = rng.range(0, Math.PI * 2);
    const len = rng.range(6, 18);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      x + Math.cos(ang + 0.5) * len * 0.5,
      y + Math.sin(ang + 0.5) * len * 0.5,
      x + Math.cos(ang) * len,
      y + Math.sin(ang) * len,
    );
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return toTexture(canvas, 2, 2, false);
}

/** Natural weathered horn ring-band texture (subtle ridged keratin grooves). */
export function createHornBumpTexture(seed: number): THREE.CanvasTexture {
  const rng = new SeededRng(seed);
  const [canvas, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 4) {
    const v = Math.round(115 + Math.sin(x * 0.55) * 42 + rng.range(-12, 12));
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, 0, 3, 128);
  }
  return toTexture(canvas, 2, 1, false);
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

/** Tactile diorama ground bump map (miniature flocking, moss grain, and sand micro-ripples). */
export function createTerrainBumpTexture(seed: number, repeat = 18): THREE.CanvasTexture {
  const rng = new SeededRng(seed);
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 550; i++) {
    const v = Math.round(rng.range(60, 210));
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.globalAlpha = 0.28;
    ctx.beginPath();
    ctx.arc(rng.range(0, 256), rng.range(0, 256), rng.range(2, 10), 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 900; i++) {
    const v = Math.round(rng.range(50, 225));
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.globalAlpha = 0.35;
    ctx.fillRect(rng.range(0, 254), rng.range(0, 254), rng.range(1, 3), rng.range(1, 3));
  }
  ctx.globalAlpha = 1;
  return toTexture(canvas, repeat, repeat, false);
}

/**
 * Painted atmospheric Scottish coastal sky dome texture (`org1.jpg`):
 * Warm golden-ivory coastal horizon mist rising into pale cerulean sea-sky with soft sunlit cloud wisps.
 */
export function createCoastalSkyTexture(seed: number): THREE.CanvasTexture {
  const rng = new SeededRng(seed);
  const [canvas, ctx] = makeCanvas(1024, 512);

  // Sky dome equirectangular gradient (y=0 zenith, y=256 horizon, y=512 nadir)
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, "#6892b4"); // crisp coastal upper blue
  grad.addColorStop(0.24, "#92b3c8"); // airy Hebridean sky
  grad.addColorStop(0.41, "#cad7db"); // misty marine layer
  grad.addColorStop(0.485, "#efe6d4"); // warm golden-cream sunlit coastal horizon (`org1.jpg`!)
  grad.addColorStop(0.515, "#d7cfbe"); // horizon haze band
  grad.addColorStop(0.62, "#6c8687"); // distant sea reflection under horizon
  grad.addColorStop(1.0, "#3b4a42"); // earthy ground bounce for PMREM hemisphere
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  // Soft warm coastal sun glow near the horizon-right (matches golden directional sun)
  const sunGlow = ctx.createRadialGradient(710, 185, 8, 710, 185, 220);
  sunGlow.addColorStop(0.0, "rgba(255, 248, 224, 0.92)");
  sunGlow.addColorStop(0.22, "rgba(255, 236, 194, 0.52)");
  sunGlow.addColorStop(0.55, "rgba(244, 226, 196, 0.18)");
  sunGlow.addColorStop(1.0, "rgba(244, 226, 196, 0.0)");
  ctx.fillStyle = sunGlow;
  ctx.fillRect(0, 0, 1024, 340);

  // Layered wispy coastal cumulus & soft overcast cloud banks across upper sky
  for (let i = 0; i < 65; i++) {
    const cx = rng.range(0, 1024);
    const cy = rng.range(52, 232);
    const rx = rng.range(48, 165);
    const ry = rng.range(12, 36);
    const warm = cy > 150 ? 250 : 244;
    const cg = ctx.createRadialGradient(cx, cy - ry * 0.15, rx * 0.1, cx, cy, rx);
    cg.addColorStop(0, `rgba(${warm}, ${warm - 4}, ${warm - 12}, ${rng.range(0.18, 0.42)})`);
    cg.addColorStop(0.55, `rgba(222, 228, 232, ${rng.range(0.1, 0.22)})`);
    cg.addColorStop(1, "rgba(210, 218, 224, 0)");
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Soft sea-mist veil hugging the horizon line
  const mist = ctx.createLinearGradient(0, 215, 0, 275);
  mist.addColorStop(0, "rgba(240, 234, 220, 0)");
  mist.addColorStop(0.55, "rgba(238, 232, 218, 0.55)");
  mist.addColorStop(1, "rgba(215, 218, 212, 0)");
  ctx.fillStyle = mist;
  ctx.fillRect(0, 215, 1024, 60);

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
      if (rng.next() < 0.16) {
        ctx.fillStyle = "rgba(104, 122, 74, 0.35)";
        ctx.fillRect(x + offset + 4, y + 11, rng.range(6, 15), rng.range(4, 7));
      }
      ctx.strokeStyle = shadeRgb(baseHex, -38);
      ctx.lineWidth = 1.6;
      ctx.strokeRect(x + offset + 1, y + 1, 26, 20);
    }
  }
  return toTexture(canvas, 2, 2, true);
}

/** Riveted weathered galvanized sheet-metal texture with rust streaks for scrappy robotic mowers (`org1.jpg`). */
export function createTinTexture(baseHex: number, seed: number): THREE.CanvasTexture {
  const rng = new SeededRng(seed);
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = shadeRgb(baseHex, 0);
  ctx.fillRect(0, 0, 256, 256);

  // Brushed galvanized crystal mottling & warm coastal rust streaks
  for (let i = 0; i < 320; i++) {
    const isRust = i % 7 === 0;
    ctx.fillStyle = isRust ? "#964f27" : shadeRgb(baseHex, rng.range(-22, 22));
    ctx.globalAlpha = isRust ? rng.range(0.18, 0.42) : rng.range(0.16, 0.32);
    ctx.fillRect(rng.range(0, 240), rng.range(0, 240), rng.range(6, 28), rng.range(5, 22));
  }
  // Fine horizontal brushed metal grain
  for (let y = 0; y < 256; y += 3) {
    ctx.strokeStyle = shadeRgb(baseHex, rng.range(-18, 18));
    ctx.globalAlpha = 0.18;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  // Welded seam & raised corner rivets with tiny rust halos
  ctx.globalAlpha = 0.72;
  ctx.strokeStyle = shadeRgb(baseHex, -46);
  ctx.lineWidth = 3;
  ctx.strokeRect(6, 6, 244, 244);
  ctx.strokeRect(6, 128, 244, 1);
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
    ctx.fillStyle = "rgba(146, 74, 34, 0.45)";
    ctx.beginPath();
    ctx.arc(rx, ry + 3, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = shadeRgb(baseHex, -56);
    ctx.beginPath();
    ctx.arc(rx, ry, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = shadeRgb(baseHex, 30);
    ctx.beginPath();
    ctx.arc(rx - 1, ry - 1, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  return toTexture(canvas, 1, 1, true);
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
