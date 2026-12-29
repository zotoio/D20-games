import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  CAMERA_BOB_PITCH_MAX,
  CAMERA_BOB_ROLL_MAX,
  CAMERA_BOB_SPRINT_M,
  CAMERA_BOB_WALK_M,
  RUN_CYCLE_MPS,
  RUN_CYCLE_SEC,
  SPRINT_CYCLE_MPS,
  SPRINT_CYCLE_SEC,
  WALK_CYCLE_MPS,
  WALK_CYCLE_SEC,
  cameraBobTarget,
} from "../src/game/gait.ts";
import { defOf } from "../src/content/settings/index.ts";

const MODELS_DIR = path.resolve(import.meta.dirname, "../public/assets/models");

interface GlbDoc {
  json: any;
  bin: Buffer;
}

function parseGlb(filePath: string): GlbDoc {
  const buf = readFileSync(filePath);
  let offset = 12;
  let json: any = null;
  let bin = Buffer.alloc(0);
  while (offset + 8 <= buf.length) {
    const chunkLen = buf.readUInt32LE(offset);
    const chunkType = buf.readUInt32LE(offset + 4);
    const chunkData = buf.subarray(offset + 8, offset + 8 + chunkLen);
    if (chunkType === 0x4e4f534a) json = JSON.parse(chunkData.toString("utf8"));
    else if (chunkType === 0x004e4942) bin = chunkData;
    offset += 8 + chunkLen;
  }
  if (!json) throw new Error(`no JSON in ${filePath}`);
  return { json, bin };
}

function readFloats(doc: GlbDoc, idx: number): number[][] {
  const acc = doc.json.accessors[idx];
  const bv = doc.json.bufferViews[acc.bufferView];
  const comps = acc.type === "SCALAR" ? 1 : acc.type === "VEC2" ? 2 : acc.type === "VEC3" ? 3 : 4;
  const byteOffset = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const stride = bv.byteStride ?? comps * 4;
  const rows: number[][] = [];
  for (let i = 0; i < acc.count; i++) {
    const row: number[] = [];
    const base = byteOffset + i * stride;
    for (let c = 0; c < comps; c++) row.push(doc.bin.readFloatLE(base + c * 4));
    rows.push(row);
  }
  return rows;
}

function lerp(a: number[], b: number[], t: number): number[] {
  return a.map((v, i) => v + (b[i]! - v) * t);
}

function slerp(a: number[], b: number[], t: number): number[] {
  let bx = b[0]!, by = b[1]!, bz = b[2]!, bw = b[3]!;
  let cos = a[0]! * bx + a[1]! * by + a[2]! * bz + a[3]! * bw;
  if (cos < 0) {
    bx = -bx; by = -by; bz = -bz; bw = -bw; cos = -cos;
  }
  if (cos > 0.9995) return lerp(a, [bx, by, bz, bw], t);
  const theta = Math.acos(Math.min(1, cos));
  const s = Math.sin(theta);
  const w1 = Math.sin((1 - t) * theta) / s;
  const w2 = Math.sin(t * theta) / s;
  return [a[0]! * w1 + bx * w2, a[1]! * w1 + by * w2, a[2]! * w1 + bz * w2, a[3]! * w1 + bw * w2];
}

function sampleChannel(doc: GlbDoc, anim: any, node: number, pathName: string, time: number): number[] | null {
  const ch = anim.channels.find((c: any) => c.target.node === node && c.target.path === pathName);
  if (!ch) return null;
  const samp = anim.samplers[ch.sampler];
  const times = readFloats(doc, samp.input).map((r) => r[0]!);
  const values = readFloats(doc, samp.output);
  if (time <= times[0]!) return values[0]!;
  if (time >= times[times.length - 1]!) return values[values.length - 1]!;
  let i = 0;
  while (i < times.length - 2 && times[i + 1]! < time) i++;
  const t0 = times[i]!;
  const t1 = times[i + 1]!;
  const u = (time - t0) / Math.max(1e-6, t1 - t0);
  return pathName === "rotation" ? slerp(values[i]!, values[i + 1]!, u) : lerp(values[i]!, values[i + 1]!, u);
}

function quatMul(a: number[], b: number[]): number[] {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

function rotate(q: number[], v: number[]): number[] {
  const qv = [v[0]!, v[1]!, v[2]!, 0];
  const qi = [-q[0]!, -q[1]!, -q[2]!, q[3]!];
  const r = quatMul(quatMul(q, qv), qi);
  return [r[0]!, r[1]!, r[2]!];
}

function nodeWorld(doc: GlbDoc, anim: any, time: number): Map<number, { t: number[]; r: number[] }> {
  const nodes = doc.json.nodes as any[];
  const parent = new Map<number, number>();
  nodes.forEach((n, i) => {
    for (const c of n.children ?? []) parent.set(c, i);
  });
  const cache = new Map<number, { t: number[]; r: number[] }>();
  const world = (i: number): { t: number[]; r: number[] } => {
    const hit = cache.get(i);
    if (hit) return hit;
    const n = nodes[i]!;
    const lt = sampleChannel(doc, anim, i, "translation", time) ?? n.translation ?? [0, 0, 0];
    const lr = sampleChannel(doc, anim, i, "rotation", time) ?? n.rotation ?? [0, 0, 0, 1];
    const p = parent.get(i);
    const out = p === undefined ? { t: lt, r: lr } : (() => {
      const pw = world(p);
      const rt = rotate(pw.r, lt);
      return { t: [pw.t[0]! + rt[0]!, pw.t[1]! + rt[1]!, pw.t[2]! + rt[2]!], r: quatMul(pw.r, lr) };
    })();
    cache.set(i, out);
    return out;
  };
  nodes.forEach((_, i) => world(i));
  return cache;
}

function clipDuration(doc: GlbDoc, anim: any): number {
  let max = 0;
  for (const s of anim.samplers) {
    const times = readFloats(doc, s.input);
    max = Math.max(max, times[times.length - 1]![0]!);
  }
  return max;
}

function footSlipPerStep(file: string, clipName: string, speed: number): number {
  const doc = parseGlb(path.join(MODELS_DIR, file));
  const anim = doc.json.animations.find((a: any) => a.name === clipName);
  expect(anim, `${file} missing ${clipName}`).toBeTruthy();
  const foot = doc.json.nodes.findIndex((n: any) => n.name === "Foot.L");
  expect(foot).toBeGreaterThanOrEqual(0);
  const duration = clipDuration(doc, anim);
  const hz = 60;
  const n = Math.max(8, Math.round(duration * hz));
  const pts: { y: number; z: number }[] = [];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * duration;
    const w = nodeWorld(doc, anim, t).get(foot)!;
    pts.push({ y: w.t[1]!, z: w.t[2]! });
  }
  const minY = Math.min(...pts.map((p) => p.y));
  let worst = 0;
  let i = 0;
  while (i < pts.length - 1) {
    while (i < pts.length - 1 && pts[i]!.y > minY + 0.035) i++;
    const start = i;
    while (i < pts.length - 1 && pts[i]!.y <= minY + 0.035) i++;
    const end = i;
    if (end - start < 2) continue;
    const dt = duration / n;
    const dir = Math.sign(pts[end]!.z - pts[start]!.z) || 1;
    let slip = 0;
    for (let k = start; k < end; k++) {
      const dz = pts[k + 1]!.z - pts[k]!.z;
      slip += Math.abs(dz - dir * speed * dt);
    }
    worst = Math.max(worst, slip);
  }
  return worst;
}

describe("locomotion stride matches ground speed", () => {
  it("authors walk, run, and sprint at the playback cycle lengths", () => {
    const doc = parseGlb(path.join(MODELS_DIR, "resistance-trooper.glb"));
    const walk = doc.json.animations.find((a: any) => a.name === "Walk");
    const run = doc.json.animations.find((a: any) => a.name === "Run");
    const sprint = doc.json.animations.find((a: any) => a.name === "Sprint");
    expect(clipDuration(doc, walk)).toBeGreaterThan(WALK_CYCLE_SEC - 0.08);
    expect(clipDuration(doc, walk)).toBeLessThan(WALK_CYCLE_SEC + 0.08);
    expect(clipDuration(doc, run)).toBeGreaterThan(RUN_CYCLE_SEC - 0.08);
    expect(clipDuration(doc, run)).toBeLessThan(RUN_CYCLE_SEC + 0.08);
    expect(clipDuration(doc, sprint)).toBeGreaterThan(SPRINT_CYCLE_SEC - 0.08);
    expect(clipDuration(doc, sprint)).toBeLessThan(SPRINT_CYCLE_SEC + 0.08);
  });

  it("keeps planted-foot slip under 5 cm per step on Walk, Run, and Sprint", () => {
    const files = ["resistance-trooper.glb", "resistance-human.glb"];
    for (const file of files) {
      const walkSlip = footSlipPerStep(file, "Walk", WALK_CYCLE_MPS);
      const runSlip = footSlipPerStep(file, "Run", RUN_CYCLE_MPS);
      const sprintSlip = footSlipPerStep(file, "Sprint", SPRINT_CYCLE_MPS);
      expect(walkSlip, `${file} walk slip ${walkSlip.toFixed(3)} m`).toBeLessThan(0.05);
      expect(runSlip, `${file} run slip ${runSlip.toFixed(3)} m`).toBeLessThan(0.05);
      expect(sprintSlip, `${file} sprint slip ${sprintSlip.toFixed(3)} m`).toBeLessThan(0.05);
    }
  });

  it("leans the run and sprint forward from the hips", () => {
    const doc = parseGlb(path.join(MODELS_DIR, "resistance-trooper.glb"));
    for (const clip of ["Run", "Sprint"]) {
      const anim = doc.json.animations.find((a: any) => a.name === clip);
      const hips = doc.json.nodes.findIndex((n: any) => n.name === "Hips");
      const head = doc.json.nodes.findIndex((n: any) => n.name === "Head");
      const duration = clipDuration(doc, anim);
      let sum = 0;
      const samples = 12;
      for (let i = 0; i < samples; i++) {
        const world = nodeWorld(doc, anim, (i / samples) * duration);
        // Game forward is local -Z after the Y-up export.
        sum += world.get(hips)!.t[2]! - world.get(head)!.t[2]!;
      }
      const lean = sum / samples;
      expect(lean, `${clip} forward lean ${lean.toFixed(3)} m`).toBeGreaterThan(0.04);
    }
  });

  it("keeps the default camera bob inside the neck-stabilised range", () => {
    const bob = defOf("headBob");
    expect(bob.label).toBe("Camera bob");
    expect(bob.kind === "range" ? bob.def : 0).toBe(0.6);
    let walk = 0;
    let sprint = 0;
    let pitch = 0;
    let roll = 0;
    for (let i = 0; i < 48; i++) {
      const stride = i / 48;
      const w = cameraBobTarget(stride, 1.4, false);
      const s = cameraBobTarget(stride, 8.2, true);
      walk = Math.max(walk, -w.y);
      sprint = Math.max(sprint, -s.y);
      pitch = Math.max(pitch, Math.abs(s.pitch));
      roll = Math.max(roll, Math.abs(s.roll));
    }
    expect(walk).toBeCloseTo(CAMERA_BOB_WALK_M);
    expect(sprint).toBeCloseTo(CAMERA_BOB_SPRINT_M);
    expect(CAMERA_BOB_WALK_M * 0.6).toBeGreaterThan(0.014);
    expect(CAMERA_BOB_SPRINT_M * 0.6).toBeGreaterThan(0.032);
    expect(CAMERA_BOB_SPRINT_M * 0.6).toBeLessThan(0.045);
    expect(pitch).toBeLessThanOrEqual(CAMERA_BOB_PITCH_MAX);
    expect(roll).toBeLessThanOrEqual(CAMERA_BOB_ROLL_MAX);
  });

  it("records the Quaternius library as CC0 with no extra restriction", () => {
    const licence = readFileSync(path.resolve(import.meta.dirname, "../docs/UAL-CC0-LICENSE.txt"), "utf8");
    const note = readFileSync(path.resolve(import.meta.dirname, "../docs/UAL-CC0.md"), "utf8");
    expect(licence).toContain("CC0 1.0 Universal");
    expect(licence).toContain("Waiver");
    expect(licence.toLowerCase()).not.toContain("all rights reserved");
    expect(note).toContain("CC0 1.0 Universal");
    expect(note).toContain("quaternius.com/packs/universalanimationlibrary.html");
  });
});
