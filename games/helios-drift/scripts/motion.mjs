import { spawn } from "node:child_process";

export const FFMPEG = process.env.FFMPEG ?? "ffmpeg";
/** Size flow is measured at. Results are given in pixels of a 1920-wide picture. */
export const W = 480;
export const H = 270;
const UP = 1920 / W;
const BLOCK = 32;
const REACH = 15;

/** Reads raw frames of `size` bytes from ffmpeg, one at a time. */
export async function* frames(args, size) {
  const p = spawn(FFMPEG, ["-loglevel", "error", ...args, "-f", "rawvideo", "-"], { stdio: ["ignore", "pipe", "inherit"] });
  let buf = Buffer.allocUnsafe(size);
  let n = 0;
  try {
    for await (const chunk of p.stdout) {
      let o = 0;
      while (o < chunk.length) {
        const k = Math.min(size - n, chunk.length - o);
        chunk.copy(buf, n, o, o + k);
        n += k;
        o += k;
        if (n === size) {
          yield buf;
          buf = Buffer.allocUnsafe(size);
          n = 0;
        }
      }
    }
  } finally {
    p.kill();
  }
}

/** The small grey picture that goes with one at full measuring size. */
export function halve(f) {
  const half = new Uint8Array((W / 2) * (H >> 1));
  for (let y = 0; y < H >> 1; y++)
    for (let x = 0; x < W / 2; x++) {
      const i = y * 2 * W + x * 2;
      half[(y * W) / 2 + x] = (f[i] + f[i + 1] + f[i + W] + f[i + W + 1] + 2) >> 2;
    }
  return half;
}

/** Every frame as small grey pictures at full and half size, ready for `flow`. */
export async function small(input, extra = []) {
  const out = [];
  for await (const f of frames([...input, ...extra, "-vf", `scale=${W}:${H}:flags=area,format=gray`], W * H)) out.push({ full: f, half: halve(f) });
  return out;
}

function sad(a, b, w, x, y, dx, dy, n, step, worst) {
  let s = 0;
  for (let j = 0; j < n; j += step) {
    let p = (y + j) * w + x;
    let q = (y + j + dy) * w + x + dx;
    for (let i = 0; i < n; i += step, p += step, q += step) s += Math.abs(a[p] - b[q]);
    if (s > worst) return s;
  }
  return s;
}

/**
 * How the picture moves from one frame to the next, by matching blocks. `speed` is the mean length of the shift over
 * every block that has something to match, still ones included, in pixels of a 1920-wide picture. `x`, `y` and `zoom`
 * are the best single slide and push through them: a push-in has a positive zoom.
 */
export function flow(a, b, gap = 1) {
  const hw = W / 2;
  const hh = H >> 1;
  const v = [];
  for (let y = 0; y + BLOCK <= H; y += 24)
    for (let x = 0; x + BLOCK <= W; x += 24) {
      let lo = 255;
      let hi = 0;
      for (let j = 0; j < BLOCK; j += 2)
        for (let i = 0; i < BLOCK; i += 2) {
          const p = a.full[(y + j) * W + x + i];
          if (p < lo) lo = p;
          if (p > hi) hi = p;
        }
      if (hi - lo < 14) continue;
      const count = (BLOCK / 2) ** 2;
      const still = sad(a.full, b.full, W, x, y, 0, 0, BLOCK, 2, 1e9);
      if (still / count < 0.35) {
        v.push([x, y, 0, 0]);
        continue;
      }
      // Coarse, at half size, then to the pixel, then between pixels.
      const n = BLOCK / 2;
      const hx = x >> 1;
      const hy = y >> 1;
      let best = sad(a.half, b.half, hw, hx, hy, 0, 0, n, 1, 1e9);
      let bx = 0;
      let by = 0;
      for (let dy = Math.max(-REACH, -hy); dy <= Math.min(REACH, hh - n - hy); dy++)
        for (let dx = Math.max(-REACH, -hx); dx <= Math.min(REACH, hw - n - hx); dx++) {
          const s = sad(a.half, b.half, hw, hx, hy, dx, dy, n, 1, best);
          if (s < best) [best, bx, by] = [s, dx, dy];
        }
      let fine = 1e9;
      let fx = 0;
      let fy = 0;
      for (let dy = by * 2 - 2; dy <= by * 2 + 2; dy++)
        for (let dx = bx * 2 - 2; dx <= bx * 2 + 2; dx++) {
          if (x + dx < 0 || y + dy < 0 || x + dx + BLOCK > W || y + dy + BLOCK > H) continue;
          const s = sad(a.full, b.full, W, x, y, dx, dy, BLOCK, 2, fine);
          if (s < fine) [fine, fx, fy] = [s, dx, dy];
        }
      // Nothing in the next frame looks like this block, so it says nothing.
      if (fine / count > 14 || (fine > still * 0.93 && still / count > 2.5)) continue;
      if (fine > still * 0.93) {
        v.push([x, y, 0, 0]);
        continue;
      }
      const at = (dx, dy) => (x + dx < 0 || y + dy < 0 || x + dx + BLOCK > W || y + dy + BLOCK > H ? null : sad(a.full, b.full, W, x, y, dx, dy, BLOCK, 2, 1e9));
      const between = (l, r) => (l === null || r === null || l + r - 2 * fine <= 0 ? 0 : Math.max(-0.5, Math.min(0.5, (l - r) / (2 * (l + r - 2 * fine)))));
      v.push([x, y, fx + between(at(fx - 1, fy), at(fx + 1, fy)), fy + between(at(fx, fy - 1), at(fx, fy + 1))]);
    }
  if (v.length < 4) return { speed: 0, x: 0, y: 0, zoom: 0, blocks: v.length };
  let speed = 0;
  let mx = 0;
  let my = 0;
  for (const [, , dx, dy] of v) {
    speed += Math.hypot(dx, dy);
    mx += dx;
    my += dy;
  }
  mx /= v.length;
  my /= v.length;
  let cx = 0;
  let cy = 0;
  for (const [x, y] of v) {
    cx += x;
    cy += y;
  }
  cx /= v.length;
  cy /= v.length;
  let num = 0;
  let den = 0;
  for (const [x, y, dx, dy] of v) {
    num += (x - cx) * (dx - mx) + (y - cy) * (dy - my);
    den += (x - cx) ** 2 + (y - cy) ** 2;
  }
  const zoom = den ? num / den : 0;
  // The slide at the middle of the picture, with the push taken out.
  const mid = [mx + zoom * (W / 2 - BLOCK / 2 - cx), my + zoom * (H / 2 - BLOCK / 2 - cy)];
  return { speed: ((speed / v.length) * UP) / gap, x: (mid[0] * UP) / gap, y: (mid[1] * UP) / gap, zoom: zoom / gap, blocks: v.length };
}

/** Movement over the last (or first) few frames beside a cut, the middle one of the readings by speed. */
export function beside(pics) {
  const list = pics.slice(1).map((p, i) => flow(pics[i], p));
  list.sort((a, b) => a.speed - b.speed);
  return list[list.length >> 1];
}

/** The slide and push of a flow as one unit vector, so that directions can be compared. A push counts by how far it moves the picture on average. */
export function heading(f) {
  const push = f.zoom * 520;
  const l = Math.hypot(f.x, f.y, push) || 1;
  return [f.x / l, f.y / l, push / l];
}

/** Share of pixels that change from each frame to the next, at full size. */
export async function changes(input) {
  const size = 1920 * 1080;
  const out = [];
  let was = null;
  for await (const f of frames([...input, "-vf", "format=gray"], size)) {
    if (was) {
      let n = 0;
      for (let i = 0; i < size; i++) {
        const d = f[i] - was[i];
        if (d > 2 || d < -2) n++;
      }
      out.push(n / size);
    }
    was = f;
  }
  return out;
}

/** Stretches of more than half a second in which hardly anything moves, as [first frame, length]. */
export function stills(shares, least = 0.0005, most = 30) {
  const out = [];
  let from = 0;
  for (let i = 0; i <= shares.length; i++) {
    if (i < shares.length && shares[i] < least) continue;
    if (i - from > most) out.push([from, i - from]);
    from = i + 1;
  }
  return out;
}
