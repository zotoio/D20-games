import { Noise2D, SeededRng } from "@demos/core";
import { bloodLoadStats, bloodWasmHref, loadBloodKernels, type BloodKernels } from "@demos/blood-wasm";

const PARTICLES = 4096;
const TILE = 320;
const STONE_RATE = 48000;
const HISTORY = 48;
let tileScratch: HTMLCanvasElement | null = null;

function scratch(): HTMLCanvasElement {
  if (!tileScratch) {
    tileScratch = document.createElement("canvas");
    tileScratch.width = TILE;
    tileScratch.height = TILE;
  }
  return tileScratch;
}

interface Lane {
  pos: Float32Array;
  vel: Float32Array;
  look: Float32Array;
  data: Float32Array;
  tile: Float32Array;
  stoneL: Float32Array;
  stoneR: Float32Array;
}

interface Sample {
  ts: number;
  wasm: number;
}

/** Live TypeScript versus Blood WASM. Starts when the section is on screen. */
export function mountBloodBench(root: ParentNode): void {
  const host = root.querySelector<HTMLElement>("[data-blood-bench]");
  if (!host) return;

  const tsCanvas = host.querySelector<HTMLCanvasElement>("[data-blood-ts]");
  const wasmCanvas = host.querySelector<HTMLCanvasElement>("[data-blood-wasm]");
  const tsMs = host.querySelector<HTMLElement>("[data-blood-ts-ms]");
  const wasmMs = host.querySelector<HTMLElement>("[data-blood-wasm-ms]");
  const tsSpark = host.querySelector<HTMLCanvasElement>("[data-blood-ts-spark]");
  const wasmSpark = host.querySelector<HTMLCanvasElement>("[data-blood-wasm-spark]");
  const badge = host.querySelector<HTMLElement>("[data-blood-speedup]");
  const meta = host.querySelector<HTMLElement>("[data-blood-meta]");
  const stone = host.querySelector<HTMLElement>("[data-blood-stone]");
  const status = host.querySelector<HTMLElement>("[data-blood-status]");
  if (!tsCanvas || !wasmCanvas || !tsMs || !wasmMs || !tsSpark || !wasmSpark || !badge || !meta || !stone || !status) return;

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const tsLane = makeLane();
  const wasmLane = makeLane();
  const history: Sample[] = [];
  let kernels: BloodKernels | null = null;
  let wasmFailed = false;
  let visible = false;
  let started = false;
  let frame = 0;
  let raf = 0;
  let stoneTs = 0;
  let stoneWasm = 0;

  const setStatus = (text: string): void => {
    status.textContent = text;
  };

  const paint = (): void => {
    drawLane(tsCanvas, tsLane);
    drawLane(wasmCanvas, wasmFailed ? tsLane : wasmLane);
  };

  const showNumbers = (ts: number, wasm: number | null): void => {
    tsMs.textContent = `${ts.toFixed(2)} ms`;
    wasmMs.textContent = wasm === null ? "unavailable" : `${wasm.toFixed(2)} ms`;
    drawSpark(tsSpark, history.map((s) => s.ts), "#e8c36a");
    drawSpark(wasmSpark, history.map((s) => s.wasm), "#7dcec4");
    if (wasm === null || wasm <= 0) {
      badge.textContent = "WASM unavailable";
      return;
    }
    const ratio = ts / wasm;
    badge.textContent = ratio >= 1 ? `Blood ${ratio.toFixed(2)}×` : `TypeScript ${(1 / ratio).toFixed(2)}×`;
  };

  const measureStone = (): void => {
    const t0 = performance.now();
    fillStoneTs(tsLane.stoneL, tsLane.stoneR);
    stoneTs = performance.now() - t0;
    if (!kernels) {
      stone.textContent = `Stone impulse at 48 kHz: TypeScript ${stoneTs.toFixed(2)} ms. Blood WASM did not load, so this device stays on TypeScript.`;
      return;
    }
    const t1 = performance.now();
    const pair = kernels.fillImpulse(0, STONE_RATE);
    stoneWasm = performance.now() - t1;
    if (pair) {
      wasmLane.stoneL.set(pair[0]);
      wasmLane.stoneR.set(pair[1]);
    }
    const delta = Math.abs(stoneTs - stoneWasm);
    const verdict =
      delta < 0.15
        ? "The two times are within 0.15 ms on this run."
        : stoneTs < stoneWasm
          ? "TypeScript is faster on this run."
          : "Blood WASM is faster on this run.";
    stone.textContent = `Stone impulse at 48 kHz, measured here: TypeScript ${stoneTs.toFixed(2)} ms, Blood WASM ${stoneWasm.toFixed(2)} ms. ${verdict} D20 only switches to Blood where Blood wins, and only as a player opt-in.`;
  };

  const stepOnce = (animateTerrain: boolean): void => {
    const seed = 17 + (animateTerrain ? frame : 0);
    const t0 = performance.now();
    stepParticlesTs(tsLane, 1 / 60);
    fillFbmTs(seed, tsLane.tile);
    const ts = performance.now() - t0;

    let wasm: number | null = null;
    if (kernels) {
      const t1 = performance.now();
      const stepped = kernels.stepParticles(1 / 60, 0, -1, 0, wasmLane.pos, wasmLane.vel, wasmLane.look, wasmLane.data);
      const grid = kernels.fillFbm(seed, 0, 0, 1, 1, TILE, TILE, 4, 0.021, 0.021);
      wasm = performance.now() - t1;
      if (!stepped || !grid) {
        kernels = null;
        wasmFailed = true;
        wasm = null;
      } else {
        wasmLane.tile.set(grid);
      }
    }

    respawn(tsLane);
    respawn(wasmLane);
    history.push({ ts, wasm: wasm ?? ts });
    if (history.length > HISTORY) history.shift();
    const tsMed = median(history.map((s) => s.ts));
    const wasmMed = kernels ? median(history.map((s) => s.wasm)) : null;
    showNumbers(tsMed, wasmMed);
    paint();
    frame += 1;
  };

  const loop = (): void => {
    raf = 0;
    if (!visible || reduced) return;
    stepOnce(true);
    if (frame % 45 === 0) measureStone();
    raf = requestAnimationFrame(loop);
  };

  const start = async (): Promise<void> => {
    if (started) return;
    started = true;
    setStatus("Loading the shipped Blood module…");
    if (typeof WebAssembly === "undefined") {
      wasmFailed = true;
      setStatus("This browser has no WebAssembly. The TypeScript side still runs.");
    } else {
      kernels = await loadBloodKernels();
      if (!kernels) {
        wasmFailed = true;
        setStatus("Blood WASM did not load. The TypeScript side still runs.");
      }
    }
    await writeMeta(meta, wasmFailed);
    measureStone();
    if (reduced) {
      for (let i = 0; i < 8; i++) stepOnce(false);
      setStatus(wasmFailed ? "Measured without animation. WebAssembly is unavailable." : "Measured without animation, because reduced motion is on.");
      return;
    }
    setStatus(wasmFailed ? "TypeScript is running. Blood WASM is unavailable on this device." : "Running on this device. Kernel time only, not the canvas draw.");
    if (visible) loop();
  };

  const observer = new IntersectionObserver(
    (entries) => {
      visible = entries.some((entry) => entry.isIntersecting);
      if (visible) {
        void start().then(() => {
          if (!reduced && visible && !raf) raf = requestAnimationFrame(loop);
        });
      } else if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
        if (started) setStatus("Paused while off screen.");
      }
    },
    { rootMargin: "40px 0px", threshold: 0 },
  );
  observer.observe(host);
}

function makeLane(): Lane {
  const lane: Lane = {
    pos: new Float32Array(PARTICLES * 3),
    vel: new Float32Array(PARTICLES * 3),
    look: new Float32Array(PARTICLES * 3),
    data: new Float32Array(PARTICLES * 7),
    tile: new Float32Array(TILE * TILE),
    stoneL: new Float32Array(Math.floor(STONE_RATE * 2.1)),
    stoneR: new Float32Array(Math.floor(STONE_RATE * 2.1)),
  };
  const rng = new SeededRng(4096);
  for (let i = 0; i < PARTICLES; i++) {
    lane.pos[i * 3] = (rng.next() - 0.5) * 1.6;
    lane.pos[i * 3 + 1] = 0.15 + rng.next() * 0.7;
    lane.pos[i * 3 + 2] = (rng.next() - 0.5) * 1.6;
    lane.vel[i * 3] = (rng.next() - 0.5) * 0.4;
    lane.vel[i * 3 + 1] = 0.35 + rng.next() * 0.45;
    lane.vel[i * 3 + 2] = (rng.next() - 0.5) * 0.4;
    lane.look[i * 3] = 1.2;
    lane.data[i * 7] = 1.2;
    lane.data[i * 7 + 1] = 2.4;
    lane.data[i * 7 + 3] = 8;
    lane.data[i * 7 + 4] = 1;
    lane.data[i * 7 + 5] = 0.4;
    lane.data[i * 7 + 6] = 0.55;
  }
  return lane;
}

/** Same particle step Helios runs when Blood is off. */
function stepParticlesTs(lane: Lane, dt: number): void {
  for (let i = 0; i < PARTICLES; i++) {
    const o = i * 7;
    const life = lane.data[o + 3]!;
    if (life <= 0) continue;
    const age = (lane.data[o + 2]! += dt);
    if (age >= life) {
      lane.data[o + 3] = 0;
      lane.look[i * 3] = 0;
      continue;
    }
    const t = age / life;
    const drag = Math.exp(-lane.data[o + 5]! * dt);
    const fall = lane.data[o + 6]! * dt;
    for (let k = 0; k < 3; k++) {
      const down = k === 1 ? -1 : 0;
      const v = (lane.vel[i * 3 + k] = lane.vel[i * 3 + k]! * drag + down * fall);
      lane.pos[i * 3 + k]! += v * dt;
    }
    lane.look[i * 3] = lane.data[o]! + (lane.data[o + 1]! - lane.data[o]!) * Math.sqrt(t);
  }
}

function fillFbmTs(seed: number, out: Float32Array): void {
  const noise = new Noise2D(seed);
  for (let iz = 0; iz < TILE; iz++) {
    for (let ix = 0; ix < TILE; ix++) {
      out[iz * TILE + ix] = noise.fbm(ix * 0.021, iz * 0.021, 4);
    }
  }
}

/** Same stone hall impulse Quiet Hours builds in TypeScript. */
function fillStoneTs(left: Float32Array, right: Float32Array): void {
  let seed = 20261228;
  const len = left.length;
  const taps = [0.017, 0.031, 0.049, 0.073, 0.112];
  for (let ch = 0; ch < 2; ch++) {
    const out = ch === 0 ? left : right;
    let lp = 0;
    for (let i = 0; i < len; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const white = (seed / 4294967296) * 2 - 1;
      const t = i / len;
      lp = lp * 0.74 + white * 0.26;
      out[i] = lp * Math.pow(1 - t, 2.45) * 0.58;
    }
    for (let k = 0; k < taps.length; k++) {
      const offset = Math.floor((taps[k]! + ch * 0.0045) * STONE_RATE);
      if (offset < len) out[offset] = (out[offset] ?? 0) + (0.28 / (k + 1)) * (k % 2 === 0 ? 1 : -1);
    }
  }
}

/** Keep the field alive after the timed kernel. Both sides use the same reset. */
function respawn(lane: Lane): void {
  for (let i = 0; i < PARTICLES; i++) {
    const alive = lane.data[i * 7 + 3]! > 0 && lane.pos[i * 3 + 1]! > 0.02;
    if (alive) continue;
    lane.data[i * 7 + 2] = 0;
    lane.data[i * 7 + 3] = 8;
    lane.pos[i * 3 + 1] = 0.08;
    lane.vel[i * 3 + 1] = 0.55 + (i % 9) * 0.04;
    lane.look[i * 3] = 1.2;
  }
}

function drawLane(canvas: HTMLCanvasElement, lane: Lane): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = "#141820";
  ctx.fillRect(0, 0, w, h);
  const tileTop = Math.floor(h * 0.62);
  const image = ctx.createImageData(TILE, TILE);
  for (let i = 0; i < lane.tile.length; i++) {
    const v = Math.max(0, Math.min(255, Math.round((lane.tile[i]! * 0.5 + 0.5) * 255)));
    const o = i * 4;
    image.data[o] = 40 + v * 0.35;
    image.data[o + 1] = 70 + v * 0.45;
    image.data[o + 2] = 48 + v * 0.2;
    image.data[o + 3] = 255;
  }
  const tile = scratch();
  tile.getContext("2d")?.putImageData(image, 0, 0);
  ctx.drawImage(tile, 0, tileTop, w, h - tileTop);
  ctx.fillStyle = "#f3e6c4";
  for (let i = 0; i < PARTICLES; i++) {
    if (lane.data[i * 7 + 3]! <= 0) continue;
    const x = (lane.pos[i * 3]! * 0.42 + 0.5) * w;
    const y = tileTop * (0.92 - Math.max(0, Math.min(1, lane.pos[i * 3 + 1]!)) * 0.82);
    if (y < 2 || y > tileTop - 4) continue;
    ctx.fillRect(x, y, 2.2, 2.2);
  }
}

function drawSpark(canvas: HTMLCanvasElement, values: number[], color: string): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  if (values.length < 2) return;
  const max = Math.max(0.05, ...values);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  values.forEach((value, i) => {
    const x = (i / (values.length - 1)) * (w - 1);
    const y = h - 2 - (value / max) * (h - 4);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

async function writeMeta(meta: HTMLElement, failed: boolean): Promise<void> {
  if (failed) {
    meta.textContent = "Blood WASM did not instantiate on this device.";
    return;
  }
  const stats = bloodLoadStats();
  let gzip = "gzip size unavailable";
  try {
    const response = await fetch(bloodWasmHref());
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (typeof CompressionStream === "function") {
      const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"));
      const packed = new Uint8Array(await new Response(stream).arrayBuffer());
      gzip = `${packed.byteLength.toLocaleString("en-US")} bytes gzipped`;
    }
  } catch {
    gzip = "gzip size unavailable";
  }
  const raw = stats ? `${stats.bytes.toLocaleString("en-US")} bytes` : "size unavailable";
  const inst = stats ? `${stats.instantiateMs.toFixed(2)} ms` : "instantiate time unavailable";
  meta.textContent = `Shipped d20kernels WASM: ${raw}, ${gzip}. Compile plus instantiate on this device: ${inst}.`;
}
