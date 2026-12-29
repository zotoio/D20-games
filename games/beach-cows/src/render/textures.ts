import * as THREE from "three";

function hexToCss(hex: number): string {
  return `#${hex.toString(16).padStart(6, "0")}`;
}

function makeCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D | null } {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  return { canvas, ctx: canvas.getContext("2d") };
}

function hash2d(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

/** Layered long-hair Highland cow coat texture with rich combed strands for PBR clearcoat sheen. */
export function makeCowCoatTexture(coatColor: number, patchColor: number, seed: number): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 256);
  if (ctx) {
    // Rich warm base coat with subtle sunlit crown-to-belly shading.
    ctx.fillStyle = hexToCss(coatColor);
    ctx.fillRect(0, 0, 256, 256);

    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, "rgba(255,244,224,0.22)");
    grad.addColorStop(0.5, "rgba(255,255,255,0)");
    grad.addColorStop(1, "rgba(38,22,12,0.26)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    // Subtle organic Highland tonal shading patches (brindle / undercoat depth).
    ctx.globalAlpha = 0.42;
    ctx.fillStyle = hexToCss(patchColor);
    for (let i = 0; i < 14; i++) {
      const cx = hash2d(i, 1, seed) * 256;
      const cy = hash2d(i, 2, seed) * 256;
      const rx = 24 + hash2d(i, 3, seed) * 44;
      const ry = 32 + hash2d(i, 4, seed) * 52;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, (hash2d(i, 5, seed) - 0.5) * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Layered long shaggy Highland hair locks & golden highlight strands.
    for (let i = 0; i < 520; i++) {
      const x = hash2d(i, 7, seed) * 256;
      const y = hash2d(i, 8, seed) * 256;
      const len = 18 + hash2d(i, 9, seed) * 26;
      const drift = (hash2d(i, 10, seed) - 0.5) * 9;
      const tone = hash2d(i, 11, seed);
      ctx.strokeStyle =
        tone > 0.66
          ? "rgba(255,245,222,0.22)"
          : tone > 0.3
            ? hexToCss(patchColor)
            : "rgba(30,18,10,0.24)";
      ctx.lineWidth = tone > 0.66 ? 1.4 : 2.2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + drift * 0.6, y + len * 0.5, x + drift, y + len);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** Sunlit coastal sand texture (dry or damp wet shoreline). */
export function makeSandTexture(wet: boolean): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 256);
  if (ctx) {
    ctx.fillStyle = wet ? "#8a6f44" : "#e2c98d";
    ctx.fillRect(0, 0, 256, 256);

    // Gentle wind/tide ripples.
    for (let y = 0; y < 256; y += 8) {
      const alpha = wet ? 0.08 : 0.06;
      ctx.fillStyle = y % 16 === 0 ? `rgba(255,248,225,${alpha})` : `rgba(110,88,52,${alpha})`;
      ctx.fillRect(0, y, 256, 4);
    }

    // Fine coastal quartz & shell flecks.
    for (let i = 0; i < 900; i++) {
      const x = hash2d(i, 1, wet ? 11 : 3) * 256;
      const y = hash2d(i, 2, wet ? 11 : 3) * 256;
      const bright = hash2d(i, 3, wet ? 11 : 3) > 0.45;
      ctx.fillStyle = bright ? "rgba(255,252,238,0.22)" : "rgba(104,82,48,0.18)";
      ctx.fillRect(x, y, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 5);
  return tex;
}

/** Coastal pasture & dune meadow grass texture. */
export function makeGrassTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 256);
  if (ctx) {
    ctx.fillStyle = "#527d3b";
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1100; i++) {
      const x = hash2d(i, 1, 21) * 256;
      const y = hash2d(i, 2, 21) * 256;
      const h = 4 + hash2d(i, 3, 21) * 7;
      ctx.fillStyle = i % 3 === 0 ? "#6c9c4c" : i % 3 === 1 ? "#3e652b" : "#89b15c";
      ctx.fillRect(x, y, 2, h);
    }
    // Tiny sunlit clover specks.
    ctx.fillStyle = "rgba(252, 245, 206, 0.35)";
    for (let i = 0; i < 36; i++) {
      ctx.fillRect(hash2d(i, 5, 29) * 256, hash2d(i, 6, 29) * 256, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(7, 4);
  return tex;
}

/** Painted red clapboard barn siding texture. */
export function makeBarnWoodTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 256);
  if (ctx) {
    ctx.fillStyle = "#8f3229";
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 24) {
      ctx.fillStyle = "rgba(255,220,200,0.08)";
      ctx.fillRect(0, y, 256, 4);
      ctx.fillStyle = "rgba(42,10,8,0.34)";
      ctx.fillRect(0, y + 21, 256, 3);
    }
    for (let i = 0; i < 240; i++) {
      ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.07)";
      ctx.fillRect(hash2d(i, 1, 41) * 256, hash2d(i, 2, 41) * 256, 34, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

/** Golden woven straw texture for hay bales. */
export function makeHayTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(128, 128);
  if (ctx) {
    ctx.fillStyle = "#cfa446";
    ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 420; i++) {
      const x = hash2d(i, 1, 55) * 128;
      const y = hash2d(i, 2, 55) * 128;
      ctx.strokeStyle = i % 3 === 0 ? "#e7c76b" : i % 3 === 1 ? "#a77f2b" : "#f4dc90";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 12, y + (hash2d(i, 3, 55) - 0.5) * 6);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** Seamless procedural ocean wave normal map for glossy, sky-reflecting water ripples. */
export function makeWaterNormalTexture(): THREE.CanvasTexture {
  const size = 128;
  const { canvas, ctx } = makeCanvas(size, size);
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const data = img.data;
    const tau = Math.PI * 2;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = (x / size) * tau;
        const v = (y / size) * tau;
        const dx =
          Math.cos(u * 2 + v) * 0.28 +
          Math.cos(u * 4 - v * 2) * 0.16 +
          Math.sin(u * 3 + v * 3) * 0.11;
        const dy =
          Math.sin(v * 3 + u) * 0.34 +
          Math.cos(v * 5 + u * 2) * 0.18 +
          Math.sin(v * 2 - u * 4) * 0.12;
        const nx = -dx;
        const ny = -dy;
        const nz = 1;
        const inv = 1 / Math.hypot(nx, ny, nz);
        const idx = (y * size + x) * 4;
        data[idx] = Math.round((nx * inv * 0.5 + 0.5) * 255);
        data[idx + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
        data[idx + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 6);
  return tex;
}

/** Golden-hour coastal sky dome texture (smooth cerulean zenith to warm sunlit horizon + soft clouds). */
export function makeSkyTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(512, 256);
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, "#1d5d96");
    grad.addColorStop(0.32, "#4b95c9");
    grad.addColorStop(0.52, "#9ecce4");
    grad.addColorStop(0.64, "#f4dec0");
    grad.addColorStop(0.76, "#e6c396");
    grad.addColorStop(1.0, "#4f7d8f");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    // Warm low-angle golden coastal sun glow (18 deg above horizon).
    const sunGrad = ctx.createRadialGradient(340, 146, 4, 340, 146, 90);
    sunGrad.addColorStop(0, "rgba(255,250,226,0.95)");
    sunGrad.addColorStop(0.22, "rgba(255,232,175,0.55)");
    sunGrad.addColorStop(0.65, "rgba(255,204,132,0.16)");
    sunGrad.addColorStop(1, "rgba(255,200,130,0)");
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, 512, 256);

    // Painterly sunlit coastal cumulus clouds.
    for (let i = 0; i < 18; i++) {
      const cx = hash2d(i, 1, 88) * 512;
      const cy = 62 + hash2d(i, 2, 88) * 64;
      const rx = 28 + hash2d(i, 3, 88) * 44;
      const ry = 8 + hash2d(i, 4, 88) * 14;
      const cg = ctx.createRadialGradient(cx, cy - ry * 0.25, 2, cx, cy, rx);
      cg.addColorStop(0, "rgba(255,250,242,0.72)");
      cg.addColorStop(0.55, "rgba(248,238,225,0.34)");
      cg.addColorStop(1, "rgba(248,238,225,0)");
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Paints an editorial wooden signboard or cow floating badge onto a CanvasTexture. */
export function drawBadgeCanvas(
  canvas: HTMLCanvasElement,
  title: string,
  subtitle: string,
  bg: string,
  border: string,
  fg: string,
  subFg = "#f6dca0",
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Rounded pill plaque.
  const r = 18;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.moveTo(r, 4);
  ctx.lineTo(w - r, 4);
  ctx.quadraticCurveTo(w - 4, 4, w - 4, r);
  ctx.lineTo(w - 4, h - r);
  ctx.quadraticCurveTo(w - 4, h - 4, w - r, h - 4);
  ctx.lineTo(r, h - 4);
  ctx.quadraticCurveTo(4, h - 4, 4, h - r);
  ctx.lineTo(4, r);
  ctx.quadraticCurveTo(4, 4, r, 4);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = border;
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = fg;
  ctx.font = "700 32px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (subtitle) {
    ctx.fillText(title, w / 2, h * 0.36);
    ctx.fillStyle = subFg;
    ctx.font = "600 24px system-ui, -apple-system, sans-serif";
    ctx.fillText(subtitle, w / 2, h * 0.72);
  } else {
    ctx.fillText(title, w / 2, h / 2);
  }
}
