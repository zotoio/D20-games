import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { gaitClip, strideRate } from "../src/render/creatures/gait.ts";

describe("wildlife gait", () => {
  it("picks walk, trot, run and flee from ground speed", () => {
    expect(gaitClip("roam", 0.05, 1, 5, null, true)).toBe("idle");
    expect(gaitClip("roam", 0.8, 1, 5, null, true)).toBe("walk");
    expect(gaitClip("roam", 1.6, 1, 5, null, true)).toBe("trot");
    expect(gaitClip("flee", 4.2, 1, 5, null, true)).toBe("flee");
    expect(gaitClip("roam", 1, 1, 5, "hurtL", true)).toBe("hurtL");
    expect(gaitClip("dead", 0, 1, 5, null, false)).toBe("death");
  });

  it("raises stride rate with speed so a cycle covers the distance moved", () => {
    const slow = strideRate(0.8, "walk", 1);
    const fast = strideRate(1.6, "walk", 1);
    expect(fast).toBeGreaterThan(slow);
    expect(strideRate(0.84 / 1.1, "walk", 1)).toBeCloseTo(1, 5);
    const fleeStride = 0.84 * 1.55;
    expect(strideRate(fleeStride / 0.54, "flee", 1)).toBeCloseTo(1, 5);
    // A short measured stride must speed the cycle up until one loop covers the ground moved.
    const stride = 0.16;
    const seconds = 1.167;
    const speed = 0.9;
    const rate = strideRate(speed, "walk", 1, stride, seconds);
    expect(rate).toBeCloseTo((speed * seconds) / stride, 5);
    expect(rate).toBeGreaterThan(strideRate(speed, "walk", 1, 0.84, seconds));
  });

  it("advances a mixer when the stride clock steps", () => {
    const root = new THREE.Object3D();
    const track = new THREE.NumberKeyframeTrack(".position[x]", [0, 1], [0, 1]);
    const clip = new THREE.AnimationClip("walk", 1, [track]);
    const mixer = new THREE.AnimationMixer(root);
    const action = mixer.clipAction(clip);
    action.setEffectiveTimeScale(strideRate(1.7, "walk", 1));
    action.play();
    mixer.update(0.25);
    expect(action.time).toBeGreaterThan(0.2);
    expect(root.position.x).toBeGreaterThan(0.2);
  });

  it("matches the shipped tapir stride to ground speed", () => {
    const manifest = JSON.parse(readFileSync(new URL("../public/assets/wildlife/manifest.json", import.meta.url), "utf8")) as { id: string; stride: number; walkSec: number }[];
    const tapir = manifest.find((row) => row.id === "moss-tapir");
    expect(tapir).toBeTruthy();
    const speed = tapir!.stride / tapir!.walkSec;
    expect(strideRate(speed, "walk", 1, tapir!.stride, tapir!.walkSec)).toBeCloseTo(1, 5);
    expect(strideRate(speed * 2, "walk", 1, tapir!.stride, tapir!.walkSec)).toBeCloseTo(2, 5);
  });

  it("ships walk, flee and death clips on the restyled tapir", () => {
    const buf = readFileSync(new URL("../public/assets/wildlife/moss-tapir-lod0.glb", import.meta.url));
    const jsonLen = buf.readUInt32LE(12);
    const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8")) as { animations?: { name: string }[] };
    const names = new Set((gltf.animations ?? []).map((a) => a.name));
    for (const clip of ["walk", "trot", "run", "flee", "hurtL", "death"]) expect(names.has(clip), clip).toBe(true);
  });

  it("keeps the ridge-ram body skinned so the walk cycle can move the legs", () => {
    const buf = readFileSync(new URL("../public/assets/wildlife/ridge-ram-lod0.glb", import.meta.url));
    const jsonLen = buf.readUInt32LE(12);
    const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8")) as {
      meshes?: { name?: string; primitives: { attributes: Record<string, number> }[] }[];
      nodes?: { mesh?: number; skin?: number }[];
    };
    const body = gltf.nodes?.find((node) => node.mesh !== undefined && gltf.meshes?.[node.mesh]?.name === "Stag");
    expect(body?.skin).toBe(0);
    expect(gltf.meshes?.[body?.mesh ?? -1]?.primitives[0]?.attributes.JOINTS_0).toBeGreaterThanOrEqual(0);
  });
});
