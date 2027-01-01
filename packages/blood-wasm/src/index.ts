/** Blood 0.0.30 kernels. Loaded only after a player turns the experimental opt-in on. */

export const BLOOD_SETTING_LABEL = "Blood WASM acceleration (experimental)";
export const BLOOD_SETTING_NOTE =
  "Pre-alpha. Off by default. Uses Blood WebAssembly for batched terrain noise, pink-noise beds and particle steps when those paths won the Chrome benchmark. Any load error keeps the TypeScript path.";

export interface BloodKernels {
  fillFbm(
    seed: number,
    originX: number,
    originY: number,
    stepX: number,
    stepY: number,
    width: number,
    height: number,
    octaves: number,
    scaleX: number,
    scaleY: number,
  ): Float32Array | null;
  fillPink(sampleRate: number): readonly [Float32Array, Float32Array] | null;
  stepParticles(
    dt: number,
    downX: number,
    downY: number,
    downZ: number,
    pos: Float32Array,
    vel: Float32Array,
    look: Float32Array,
    data: Float32Array,
  ): boolean;
  /** Shipped `impulse_fill`. Kind 0 is the stone hall. Games keep this on TypeScript. */
  fillImpulse(kind: number, sampleRate: number): readonly [Float32Array, Float32Array] | null;
}

export interface BloodLoadStats {
  bytes: number;
  instantiateMs: number;
}

interface Exports {
  memory: WebAssembly.Memory;
  blood_alloc(size: number, align: number): number;
  blood_free(ptr: number, size: number): void;
  __wasm_call_ctors(): void;
  fill_fbm(
    seed: number,
    originX: number,
    originY: number,
    stepX: number,
    stepY: number,
    width: number,
    height: number,
    octaves: number,
    scaleX: number,
    scaleY: number,
    ptr: number,
    len: number,
  ): number;
  pink_fill(sampleRate: number, left: number, leftLen: number, right: number, rightLen: number): number;
  particles_step(
    dt: number,
    downX: number,
    downY: number,
    downZ: number,
    pos: number,
    posLen: number,
    vel: number,
    velLen: number,
    look: number,
    lookLen: number,
    data: number,
    dataLen: number,
  ): number;
  impulse_fill(kind: number, sampleRate: number, left: number, leftLen: number, right: number, rightLen: number): number;
}

let loaded: BloodKernels | null = null;
let loading: Promise<BloodKernels | null> | null = null;
let wanted = false;
let stats: BloodLoadStats | null = null;

/** Player opt-in. Default off. Turning it on starts the lazy load. */
export function setBloodWanted(on: boolean): void {
  wanted = on;
  if (on) void loadBloodKernels();
}

export function bloodKernels(): BloodKernels | null {
  return wanted ? loaded : null;
}

/** Bytes and compile-plus-instantiate time from the last successful load. */
export function bloodLoadStats(): BloodLoadStats | null {
  return stats;
}

/** URL of the shipped module, for a size check. */
export function bloodWasmHref(): string {
  return new URL("./d20kernels.wasm", import.meta.url).href;
}

/** Lazy-load the module. Any failure returns null and leaves TypeScript in charge. */
export function loadBloodKernels(): Promise<BloodKernels | null> {
  if (loaded) return Promise.resolve(loaded);
  if (!loading) loading = instantiate().catch(() => null);
  return loading;
}

async function wasmBytes(): Promise<ArrayBuffer> {
  const url = new URL("./d20kernels.wasm", import.meta.url);
  if (url.protocol === "file:") {
    const { readFile } = await import("node:fs/promises");
    const buf = await readFile(url);
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error("wasm fetch failed");
  return res.arrayBuffer();
}

async function instantiate(): Promise<BloodKernels | null> {
  const bytes = await wasmBytes();
  const started = performance.now();
  const { instance } = await WebAssembly.instantiate(bytes);
  const instantiateMs = performance.now() - started;
  const e = instance.exports as unknown as Exports;
  if (!e.memory || !e.blood_alloc || !e.fill_fbm || !e.pink_fill || !e.particles_step || !e.impulse_fill) return null;
  e.__wasm_call_ctors();
  stats = { bytes: bytes.byteLength, instantiateMs };
  loaded = bind(e);
  return loaded;
}

function bind(e: Exports): BloodKernels {
  const alloc = (bytes: number): number => {
    const ptr = e.blood_alloc(bytes, 4);
    if (!ptr) throw new Error("alloc");
    return ptr;
  };
  return {
    fillFbm(seed, originX, originY, stepX, stepY, width, height, octaves, scaleX, scaleY) {
      try {
        const n = width * height;
        const ptr = alloc(n * 4);
        const rc = e.fill_fbm(seed >>> 0, originX, originY, stepX, stepY, width, height, octaves, scaleX, scaleY, ptr, n);
        const out = rc === 0 ? new Float32Array(e.memory.buffer, ptr, n).slice() : null;
        e.blood_free(ptr, n * 4);
        return out;
      } catch {
        return null;
      }
    },
    fillPink(sampleRate) {
      try {
        const len = Math.max(1, Math.floor(sampleRate * 4));
        const left = alloc(len * 4);
        const right = alloc(len * 4);
        const rc = e.pink_fill(sampleRate >>> 0, left, len, right, len);
        const pair =
          rc === 0
            ? ([new Float32Array(e.memory.buffer, left, len).slice(), new Float32Array(e.memory.buffer, right, len).slice()] as const)
            : null;
        e.blood_free(left, len * 4);
        e.blood_free(right, len * 4);
        return pair;
      } catch {
        return null;
      }
    },
    stepParticles(dt, downX, downY, downZ, pos, vel, look, data) {
      try {
        const posP = alloc(pos.byteLength);
        const velP = alloc(vel.byteLength);
        const lookP = alloc(look.byteLength);
        const dataP = alloc(data.byteLength);
        new Float32Array(e.memory.buffer, posP, pos.length).set(pos);
        new Float32Array(e.memory.buffer, velP, vel.length).set(vel);
        new Float32Array(e.memory.buffer, lookP, look.length).set(look);
        new Float32Array(e.memory.buffer, dataP, data.length).set(data);
        const rc = e.particles_step(dt, downX, downY, downZ, posP, pos.length, velP, vel.length, lookP, look.length, dataP, data.length);
        if (rc === 0) {
          pos.set(new Float32Array(e.memory.buffer, posP, pos.length));
          vel.set(new Float32Array(e.memory.buffer, velP, vel.length));
          look.set(new Float32Array(e.memory.buffer, lookP, look.length));
          data.set(new Float32Array(e.memory.buffer, dataP, data.length));
        }
        e.blood_free(posP, pos.byteLength);
        e.blood_free(velP, vel.byteLength);
        e.blood_free(lookP, look.byteLength);
        e.blood_free(dataP, data.byteLength);
        return rc === 0;
      } catch {
        return false;
      }
    },
    fillImpulse(kind, sampleRate) {
      try {
        const seconds = kind === 0 ? 2.1 : 4.3;
        const len = Math.max(1, Math.floor(sampleRate * seconds));
        const left = alloc(len * 4);
        const right = alloc(len * 4);
        const rc = e.impulse_fill(kind >>> 0, sampleRate >>> 0, left, len, right, len);
        const pair =
          rc === 0
            ? ([new Float32Array(e.memory.buffer, left, len).slice(), new Float32Array(e.memory.buffer, right, len).slice()] as const)
            : null;
        e.blood_free(left, len * 4);
        e.blood_free(right, len * 4);
        return pair;
      } catch {
        return null;
      }
    },
  };
}
