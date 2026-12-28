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

/** Tactile needle-felted wool colour texture with tangled organic fibres. */
export function createWoolTexture(baseHex: number, accentHex: number, seed: number): THREE.CanvasTexture {
  const rng = new SeededRng(seed);
  const [canvas, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = shadeRgb(baseHex, 0);
  ctx.fillRect(0, 0, 128, 128);

  // Soft felt mottling
  for (let i = 0; i < 180; i++) {
    const x = rng.range(0, 128);
    const y = rng.range(0, 128);
    const rad = rng.range(4, 15);
    ctx.fillStyle = i % 3 === 0 ? shadeRgb(accentHex, rng.range(-18, 14)) : shadeRgb(baseHex, rng.range(-22, 18));
    ctx.globalAlpha = rng.range(0.14, 0.34);
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Criss-crossing curved wool fibre strands
  for (let i = 0; i < 420; i++) {
    const x = rng.range(0, 128);
    const y = rng.range(0, 128);
    const len = rng.range(5, 16);
    const ang = rng.range(0, Math.PI * 2);
    const bend = rng.range(-0.6, 0.6);
    ctx.strokeStyle = i % 4 === 0 ? shadeRgb(accentHex, rng.range(-12, 24)) : shadeRgb(baseHex, rng.range(-28, 28));
    ctx.globalAlpha = rng.range(0.28, 0.65);
    ctx.lineWidth = rng.range(0.8, 2.0);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      x + Math.cos(ang + bend) * len * 0.5,
      y + Math.sin(ang + bend) * len * 0.5,
      x + Math.cos(ang) * len,
      y + Math.sin(ang) * len,
    );
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return toTexture(canvas, 2, 2, true);
}

/** High-frequency grayscale felt fuzz bump map so wool looks softly fuzzy, never smooth plastic. */
export function createWoolBumpTexture(seed: number): THREE.CanvasTexture {
  const rng = new SeededRng(seed);
  const [canvas, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 520; i++) {
    const v = Math.round(rng.range(70, 215));
    ctx.strokeStyle = `rgb(${v},${v},${v})`;
    ctx.lineWidth = rng.range(1.0, 2.4);
    const x = rng.range(0, 128);
    const y = rng.range(0, 128);
    const ang = rng.range(0, Math.PI * 2);
    const len = rng.range(4, 13);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }
  return toTexture(canvas, 2, 2, false);
}

/** Hand-knitted sweater rib texture for the first-person sleeve and coastal farmers. */
export function createKnitTexture(baseHex: number, seed: number): THREE.CanvasTexture {
  const rng = new SeededRng(seed);
  const [canvas, ctx] = makeCanvas(64, 64);
  ctx.fillStyle = shadeRgb(baseHex, 0);
  ctx.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 6) {
    for (let x = 0; x < 64; x += 6) {
      ctx.strokeStyle = shadeRgb(baseHex, rng.range(-24, 20));
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x + 1, y + 1);
      ctx.lineTo(x + 3, y + 5);
      ctx.lineTo(x + 5, y + 1);
      ctx.stroke();
    }
  }
  return toTexture(canvas, 3, 3, true);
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
  // Tufted grass blades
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
  // Tiny coastal daisies & buttercups (matching org1.jpg!)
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
  for (let i = 0; i < 220; i++) {
    ctx.fillStyle = shadeRgb(baseHex, rng.range(-26, 22));
    ctx.globalAlpha = 0.45;
    ctx.fillRect(rng.range(0, 124), rng.range(0, 124), rng.range(3, 12), rng.range(2, 6));
  }
  // Mower wheel scuff lines
  ctx.strokeStyle = shadeRgb(baseHex, -28);
  ctx.globalAlpha = 0.35;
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

/** Salt-bleached weathered driftwood timber texture. */
export function createDriftwoodTexture(baseHex: number, seed: number): THREE.CanvasTexture {
  const rng = new SeededRng(seed);
  const [canvas, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = shadeRgb(baseHex, 0);
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 3) {
    ctx.strokeStyle = shadeRgb(baseHex, rng.range(-22, 16));
    ctx.globalAlpha = 0.4;
    ctx.lineWidth = rng.range(1, 2.2);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(128, y + rng.range(-2, 2));
    ctx.stroke();
  }
  // Plank grooves
  ctx.strokeStyle = shadeRgb(baseHex, -35);
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 2;
  for (let y = 32; y < 128; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(128, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return toTexture(canvas, 1, 1, true);
}

/** Handcrafted weathered roof shingles for coastal shacks (org1.jpg panel 4). */
export function createShingleTexture(baseHex: number, seed: number): THREE.CanvasTexture {
  const rng = new SeededRng(seed);
  const [canvas, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = shadeRgb(baseHex, -10);
  ctx.fillRect(0, 0, 128, 128);
  for (let row = 0; row < 8; row++) {
    const y = row * 16;
    const offset = (row % 2) * 10;
    for (let x = -10; x < 138; x += 20) {
      ctx.fillStyle = shadeRgb(baseHex, rng.range(-18, 18));
      ctx.fillRect(x + offset + 1, y + 1, 18, 14);
      ctx.strokeStyle = shadeRgb(baseHex, -34);
      ctx.lineWidth = 1.2;
      ctx.strokeRect(x + offset + 1, y + 1, 18, 14);
    }
  }
  return toTexture(canvas, 2, 2, true);
}

/** Riveted weathered galvanized sheet-metal texture for the scrappy robotic mowers (org1.jpg). */
export function createTinTexture(baseHex: number, seed: number): THREE.CanvasTexture {
  const rng = new SeededRng(seed);
  const [canvas, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = shadeRgb(baseHex, 0);
  ctx.fillRect(0, 0, 128, 128);

  // Matte galvanized blotches + subtle rust flecks
  for (let i = 0; i < 160; i++) {
    ctx.fillStyle = i % 9 === 0 ? "#8f4d28" : shadeRgb(baseHex, rng.range(-18, 16));
    ctx.globalAlpha = i % 9 === 0 ? 0.24 : 0.28;
    ctx.fillRect(rng.range(0, 120), rng.range(0, 120), rng.range(4, 18), rng.range(4, 16));
  }
  // Panel border seam & corner rivets
  ctx.globalAlpha = 0.65;
  ctx.strokeStyle = shadeRgb(baseHex, -42);
  ctx.lineWidth = 2;
  ctx.strokeRect(4, 4, 120, 120);
  ctx.fillStyle = shadeRgb(baseHex, -52);
  for (const [rx, ry] of [
    [12, 12],
    [116, 12],
    [12, 116],
    [116, 116],
    [64, 12],
    [64, 116],
  ]) {
    ctx.beginPath();
    ctx.arc(rx, ry, 2.8, 0, Math.PI * 2);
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
