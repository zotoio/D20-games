import * as THREE from "three";
import type { MechanicId } from "../content/index.ts";
import { makePlankFloor } from "./environments.ts";
import { type CharcoalSharedUniforms, LIGHT_POOL_COUNT, createParticleMaterial } from "./shaders.ts";
import {
  type SketchObjectMeta,
  disposeObjectTree,
  makeCafeChair3D,
  makeKettle3D,
  makeLantern3D,
  makeSketchPart,
  makeTeaCup3D,
  setBloomRecursive,
  setDrawProgressRecursive,
  setHoverRecursive,
  tagInteractable,
} from "./sketch-kit.ts";
import type { Chapter3DRig, ChapterSyncContext, ChapterSyncResult } from "./chapters3d.ts";

/** 0 = night blue, 1 = dawn gold. Each stage sits closer to dawn than the one before. */
export const STAGE_TEMPERATURE: Readonly<Record<MechanicId, number>> = {
  unquiet_bed: 0,
  crowded_table: 0.25,
  dark_hall: 0.5,
  storm_pane: 0.75,
  open_door: 1,
};

const NIGHT_LIGHT = "#8fa6cc";
const DAWN_LIGHT = "#ffd58a";
const LAMP_LIGHT = "#ffcf7a";

/** Moonlight at the start of the night, warming toward dawn light as the stages advance. */
function windowLightHex(temperature: number): string {
  return mixHex(NIGHT_LIGHT, DAWN_LIGHT, temperature);
}

function mixHex(a: string, b: string, t: number): string {
  return `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`;
}

function rgba(hex: string, alpha: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function paint(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (ctx) draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

type PaneScene = "moon" | "storm" | "dark" | "lit" | "dawn" | "clear";

/** Painted gouache glass for each window: moonlit night, storm, dark house, neighbour's lamp, dawn, clearing sky. */
function paneTexture(scene: PaneScene): THREE.CanvasTexture {
  return paint(256, 320, (ctx, w, h) => {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    if (scene === "moon") {
      sky.addColorStop(0, "#141d33");
      sky.addColorStop(0.65, "#2c3c5e");
      sky.addColorStop(1, "#3b4b6c");
    } else if (scene === "storm") {
      sky.addColorStop(0, "#2b313f");
      sky.addColorStop(0.8, "#4a5262");
      sky.addColorStop(1, "#596275");
    } else if (scene === "dark") {
      sky.addColorStop(0, "#1c2233");
      sky.addColorStop(1, "#2a3246");
    } else if (scene === "clear") {
      sky.addColorStop(0, "#c8dde3");
      sky.addColorStop(1, "#efe4cc");
    } else if (scene === "dawn") {
      sky.addColorStop(0, "#f3e0b4");
      sky.addColorStop(0.55, "#f6cf96");
      sky.addColorStop(0.74, "#e9a77a");
      sky.addColorStop(0.75, "#7f9aa0");
      sky.addColorStop(1, "#3f5a64");
    }
    if (scene === "lit") {
      const glow = ctx.createRadialGradient(w * 0.5, h * 0.45, 8, w * 0.5, h * 0.45, w * 0.75);
      glow.addColorStop(0, "#ffe7a8");
      glow.addColorStop(0.6, "#f0b464");
      glow.addColorStop(1, "#c9803a");
      ctx.fillStyle = glow;
    } else {
      ctx.fillStyle = sky;
    }
    ctx.fillRect(0, 0, w, h);

    const rng = makeRng(scene.length * 97 + w);
    if (scene === "moon") {
      const halo = ctx.createRadialGradient(w * 0.68, h * 0.26, 4, w * 0.68, h * 0.26, w * 0.42);
      halo.addColorStop(0, "rgba(242, 234, 208, 0.5)");
      halo.addColorStop(1, "rgba(242, 234, 208, 0)");
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#f2ead0";
      ctx.beginPath();
      ctx.arc(w * 0.68, h * 0.26, w * 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(120, 138, 170, 0.28)";
      ctx.beginPath();
      ctx.ellipse(w * 0.3, h * 0.62, w * 0.42, h * 0.07, -0.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(120, 138, 170, 0.2)";
      ctx.beginPath();
      ctx.ellipse(w * 0.55, h * 0.44, w * 0.3, h * 0.05, 0.08, 0, Math.PI * 2);
      ctx.fill();
    } else if (scene === "storm") {
      ctx.strokeStyle = "rgba(205, 215, 230, 0.24)";
      ctx.lineWidth = 1.3;
      for (let i = 0; i < 70; i++) {
        const x = rng() * w;
        const y = rng() * h;
        const len = 40 + rng() * 60;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - len * 0.35, y + len);
        ctx.stroke();
      }
    } else if (scene === "dark") {
      ctx.fillStyle = "rgba(120, 140, 170, 0.12)";
      ctx.fillRect(w * 0.1, h * 0.55, w * 0.8, 6);
    } else if (scene === "dawn") {
      const sun = ctx.createRadialGradient(w * 0.46, h * 0.74, 4, w * 0.46, h * 0.74, w * 0.6);
      sun.addColorStop(0, "rgba(255, 214, 122, 0.7)");
      sun.addColorStop(1, "rgba(255, 214, 122, 0)");
      ctx.fillStyle = sun;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#ffd27a";
      ctx.beginPath();
      ctx.arc(w * 0.46, h * 0.74, w * 0.16, Math.PI, 0);
      ctx.fill();
    }

    for (let i = 0; i < 500; i++) {
      ctx.fillStyle = `rgba(40, 46, 58, ${0.03 + rng() * 0.04})`;
      ctx.fillRect(rng() * w, rng() * h, 1.6, 1.6);
    }
  });
}

interface LightPool {
  x: number;
  y: number;
  z: number;
  radius: number;
  color: string;
  strength: number;
}

const tmpPoolColor = new THREE.Color();

/** Writes this frame's light pools into the shared shader uniforms (unused slots are zeroed). */
function writeLightPools(shared: CharcoalSharedUniforms, pools: readonly LightPool[]): void {
  for (let i = 0; i < LIGHT_POOL_COUNT; i++) {
    const pos = shared.uPoolPos.value[i]!;
    const col = shared.uPoolCol.value[i]!;
    const p = pools[i];
    if (!p) {
      pos.set(0, 0, 0, 0);
      col.set(0, 0, 0, 0);
      continue;
    }
    pos.set(p.x, p.y, p.z, p.radius);
    tmpPoolColor.set(p.color);
    col.set(tmpPoolColor.r, tmpPoolColor.g, tmpPoolColor.b, p.strength);
  }
}

interface PartOptions {
  wash?: number;
  rotation?: readonly [number, number, number];
  noEdge?: boolean;
  doubleSide?: boolean;
  emissive?: string;
  emissiveStrength?: number;
}

/** One charcoal-shaded, self-drawing prop placed at a position in its parent. */
function part(
  shared: CharcoalSharedUniforms,
  geo: THREE.BufferGeometry,
  color: string,
  x: number,
  y: number,
  z: number,
  opts: PartOptions = {},
): THREE.Group {
  const g = makeSketchPart(shared, geo, {
    color,
    wash: opts.wash ?? 0.8,
    noEdge: opts.noEdge,
    doubleSide: opts.doubleSide,
    emissive: opts.emissive,
    emissiveStrength: opts.emissiveStrength,
  });
  g.position.set(x, y, z);
  if (opts.rotation) g.rotation.set(opts.rotation[0], opts.rotation[1], opts.rotation[2]);
  return g;
}

interface ShellOptions {
  floor: string;
  wall: string;
  dado: string;
  ceiling: string;
  beam?: string;
  backWall?: boolean;
}

/** Room box for every stage: oak floor, plaster walls with dado, ceiling beams. Camera stands at z≈+2. */
function addHomeShell(shared: CharcoalSharedUniforms, root: THREE.Group, o: ShellOptions): void {
  root.add(makePlankFloor(shared, 8.2, 8.4, -1.2, o.floor));
  for (const side of [-1, 1]) {
    root.add(part(shared, new THREE.BoxGeometry(0.18, 3.6, 8.4), o.wall, side * 4.1, 1.8, -1.2, { wash: 0.74 }));
    root.add(part(shared, new THREE.BoxGeometry(0.06, 1.1, 8.4), o.dado, side * 4.0, 0.55, -1.2, { wash: 0.9 }));
  }
  if (o.backWall !== false) {
    root.add(part(shared, new THREE.BoxGeometry(8.4, 3.6, 0.18), o.wall, 0, 1.8, -5.3, { wash: 0.74 }));
  }
  root.add(part(shared, new THREE.BoxGeometry(8.4, 0.12, 8.4), o.ceiling, 0, 3.66, -1.2, { wash: 0.7 }));
  for (const z of [-4.0, -2.0, 0.0]) {
    root.add(part(shared, new THREE.BoxGeometry(8.2, 0.22, 0.22), o.beam ?? "#4e3e30", 0, 3.45, z, { wash: 0.9 }));
  }
}

interface WindowRig {
  group: THREE.Group;
  pane: THREE.Mesh;
}

/** Four-sided timber window with a painted glass pane; the frame draws itself like the rest of the room. */
function makeWindow(shared: CharcoalSharedUniforms, w: number, h: number, tex: THREE.Texture): WindowRig {
  const group = new THREE.Group();
  const t = 0.1;
  const bars: [number, number, number, number][] = [
    [0, h / 2 + t / 2, w + t * 2, t],
    [0, -h / 2 - t / 2, w + t * 2, t],
    [-w / 2 - t / 2, 0, t, h],
    [w / 2 + t / 2, 0, t, h],
    [0, 0, t * 0.6, h],
    [0, 0, w, t * 0.6],
  ];
  for (const [x, y, bw, bh] of bars) {
    group.add(part(shared, new THREE.BoxGeometry(bw, bh, 0.1), "#4a3d32", x, y, 0, { wash: 0.9 }));
  }
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex }));
  pane.position.z = -0.02;
  pane.userData.skipEdgePass = true;
  group.add(pane);
  return { group, pane };
}

function setPaneTexture(pane: THREE.Mesh, tex: THREE.Texture): void {
  (pane.material as THREE.MeshBasicMaterial).map = tex;
}

function makeHitProxy(radius: number): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 20),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
  );
  mesh.userData.isHitProxy = true;
  return mesh;
}

interface DustRig {
  root: THREE.Points;
  update(time: number): void;
}

/** Slow drifting motes that catch the light pools. */
function makeDust(min: readonly [number, number, number], max: readonly [number, number, number], count: number, color: string, seed: number): DustRig {
  const rng = makeRng(seed);
  const base = new Float32Array(count * 3);
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const alphas = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  const phase = new Float32Array(count);
  const c = new THREE.Color(color);
  for (let i = 0; i < count; i++) {
    base[i * 3] = min[0] + rng() * (max[0] - min[0]);
    base[i * 3 + 1] = min[1] + rng() * (max[1] - min[1]);
    base[i * 3 + 2] = min[2] + rng() * (max[2] - min[2]);
    positions.set(base.subarray(i * 3, i * 3 + 3), i * 3);
    sizes[i] = 0.012 + rng() * 0.018;
    alphas[i] = 0.25 + rng() * 0.4;
    colors.set([c.r, c.g, c.b], i * 3);
    phase[i] = rng() * Math.PI * 2;
  }
  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  geo.setAttribute("position", posAttr);
  geo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute("aAlpha", new THREE.BufferAttribute(alphas, 1));
  geo.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
  const root = new THREE.Points(geo, createParticleMaterial());
  root.frustumCulled = false;
  return {
    root,
    update(time) {
      for (let i = 0; i < count; i++) {
        const p = phase[i]!;
        posAttr.setXYZ(
          i,
          base[i * 3]! + Math.sin(time * 0.21 + p) * 0.22,
          base[i * 3 + 1]! + Math.sin(time * 0.13 + p * 1.7) * 0.12,
          base[i * 3 + 2]! + Math.cos(time * 0.17 + p) * 0.18,
        );
      }
      posAttr.needsUpdate = true;
    },
  };
}

/** Soft radial glow on the floor: additive for light pools, normal blend for fog banks. */
function makeGlowPlane(color: string, width: number, depth: number, opacity: number, y: number, additive: boolean): THREE.Mesh {
  const tex = paint(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, rgba(color, 1));
    g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  mesh.userData.skipEdgePass = true;
  return mesh;
}

function wrapRoom(
  id: MechanicId,
  root: THREE.Group,
  interactables: THREE.Object3D[],
  dust: DustRig,
  sync: (ctx: ChapterSyncContext) => ChapterSyncResult,
  ownedTextures: readonly THREE.Texture[] = [],
): Chapter3DRig {
  return {
    id,
    root,
    interactables,
    sync(ctx) {
      setDrawProgressRecursive(root, ctx.drawProgress);
      setBloomRecursive(root, ctx.completionBloom * 0.22);
      for (const obj of interactables) {
        const meta = obj.userData.sketchInteract as SketchObjectMeta | undefined;
        setHoverRecursive(obj, isSameMeta(ctx.hoveredMeta, meta) ? 1 : 0);
        setBloomRecursive(obj, ctx.completionBloom * (ctx.snapshot.chapterComplete ? 0.7 : 0.15));
      }
      dust.update(ctx.time);
      return sync(ctx);
    },
    dispose() {
      disposeObjectTree(root);
      for (const tex of ownedTextures) tex.dispose();
    },
  };
}

function isSameMeta(a: SketchObjectMeta | null, b: SketchObjectMeta | undefined): boolean {
  if (!a || !b || a.kind !== b.kind) return false;
  if (a.actionId || b.actionId) return a.actionId === b.actionId;
  return a.index === b.index;
}

export function buildUnquietBed(shared: CharcoalSharedUniforms): Chapter3DRig {
  const root = new THREE.Group();
  addHomeShell(shared, root, { floor: "#6f5a4a", wall: "#8f96a6", dado: "#3a4256", ceiling: "#6f7180" });
  const interactables: THREE.Object3D[] = [];

  const moon = makeWindow(shared, 1.5, 1.7, paneTexture("moon"));
  moon.group.position.set(0, 1.7, -5.15);
  tagInteractable(moon.group, { kind: "action", actionId: "arrive_window", label: "Window" });
  interactables.push(moon.group);
  root.add(moon.group);
  for (const cx of [-1.0, 1.0]) {
    root.add(part(shared, new THREE.BoxGeometry(0.42, 2.3, 0.08), "#7d8c7a", cx, 1.45, -4.98, { wash: 0.85 }));
  }

  // Bed runs along the left wall with its headboard on the wall, so the window stays clear from the doorway.
  const bed = new THREE.Group();
  bed.position.set(-3.1, 0, -1.2);
  bed.rotation.y = Math.PI / 2;
  root.add(bed);
  bed.add(part(shared, new THREE.BoxGeometry(2.4, 0.42, 1.5), "#6e5a48", 0, 0.22, 0, { wash: 0.85 }));
  bed.add(part(shared, new THREE.BoxGeometry(2.25, 0.2, 1.42), "#e6dccb", 0, 0.52, 0, { wash: 0.7 }));
  bed.add(part(shared, new THREE.BoxGeometry(2.4, 1.05, 0.12), "#5b4636", 0, 0.75, -0.8));
  for (const px of [-0.5, 0.5]) {
    bed.add(part(shared, new THREE.BoxGeometry(0.72, 0.16, 0.42), "#f1ead9", px, 0.7, -0.62, { wash: 0.6 }));
  }
  bed.add(part(shared, new THREE.BoxGeometry(2.12, 0.16, 1.12), "#4b5673", 0.05, 0.66, 0.32, { wash: 0.85 }));
  bed.add(
    part(shared, new THREE.CylinderGeometry(0.14, 0.14, 1.1, 10), "#3a4358", 0.18, 0.8, -0.15, {
      rotation: [0, 0, Math.PI / 2],
      wash: 0.85,
    }),
  );
  root.add(part(shared, new THREE.BoxGeometry(2.0, 0.03, 3.2), "#8a6a50", -2.9, 0.012, -1.2, { wash: 0.7, noEdge: true }));

  root.add(part(shared, new THREE.BoxGeometry(0.55, 0.6, 0.62), "#6e5a48", -3.6, 0.3, -2.8));
  root.add(part(shared, new THREE.CylinderGeometry(0.09, 0.12, 0.2, 10), "#d8c9a6", -3.6, 0.7, -2.8));
  root.add(
    part(shared, new THREE.ConeGeometry(0.2, 0.24, 12, 1, true), "#e7d7b0", -3.6, 0.92, -2.8, {
      wash: 0.7,
      doubleSide: true,
      emissive: LAMP_LIGHT,
      emissiveStrength: 0.35,
    }),
  );
  root.add(part(shared, new THREE.CylinderGeometry(0.09, 0.09, 0.05, 14), "#d8d2c4", -3.6, 0.76, -3.05, { rotation: [Math.PI / 2, 0, 0], wash: 0.8 }));
  root.add(part(shared, new THREE.CylinderGeometry(0.04, 0.04, 0.12, 8), "#c9d6e0", -3.72, 0.66, -2.55, { wash: 0.4 }));
  for (let i = 0; i < 3; i++) {
    root.add(part(shared, new THREE.BoxGeometry(0.32, 0.02, 0.22), "#efe6d2", -3.45 + i * 0.03, 0.63 + i * 0.02, -2.5, { rotation: [0, 0.2 * i, 0], wash: 0.5 }));
  }

  root.add(part(shared, new THREE.BoxGeometry(0.7, 2.8, 1.8), "#5b4a3c", 3.55, 1.4, -2.8));
  root.add(part(shared, new THREE.BoxGeometry(0.04, 2.6, 0.03), "#2e2620", 3.18, 1.4, -2.8, { noEdge: true }));
  root.add(part(shared, new THREE.BoxGeometry(0.6, 0.08, 0.6), "#7a5f48", 2.5, 0.45, 0.1));
  root.add(part(shared, new THREE.BoxGeometry(0.6, 0.9, 0.08), "#7a5f48", 2.5, 0.9, -0.2));
  root.add(part(shared, new THREE.BoxGeometry(0.5, 0.48, 0.1), "#b5624f", 2.5, 1.0, -0.12, { wash: 0.85 }));
  for (const [lx, lz] of [
    [-0.25, -0.15],
    [0.25, -0.15],
    [-0.25, 0.35],
    [0.25, 0.35],
  ] as const) {
    root.add(part(shared, new THREE.CylinderGeometry(0.03, 0.03, 0.42, 6), "#7a5f48", 2.5 + lx, 0.21, 0.1 + lz));
  }
  root.add(part(shared, new THREE.BoxGeometry(0.5, 0.03, 0.38), "#efe6d2", 1.75, 0.02, 1.95, { rotation: [0, 0.3, 0], wash: 0.5 }));
  root.add(part(shared, new THREE.BoxGeometry(0.06, 0.72, 0.62), "#5b4636", -4.0, 2.0, -2.6));
  root.add(part(shared, new THREE.BoxGeometry(0.02, 0.6, 0.5), "#e8dcc4", -3.97, 2.0, -2.6, { wash: 0.5 }));

  const breath = part(shared, new THREE.TorusGeometry(0.28, 0.025, 8, 24), "#d9a24e", 0, 1.55, -4.7, { wash: 0.4 });
  tagInteractable(breath, { kind: "action", actionId: "breathe", label: "Breathe" });
  interactables.push(breath);
  root.add(breath);
  const breathHit = makeHitProxy(0.34);
  breathHit.position.set(0, 1.55, -4.68);
  tagInteractable(breathHit, { kind: "action", actionId: "breathe", label: "Breathe" });
  interactables.push(breathHit);
  root.add(breathHit);

  root.add(makeGlowPlane(NIGHT_LIGHT, 3.6, 3.6, 0.2, 0.02, true));
  root.add(makeGlowPlane(LAMP_LIGHT, 1.8, 1.8, 0.3, 0.02, true).translateX(-3.6).translateZ(-2.8));
  root.add(makeGlowPlane("#aab7c9", 6.4, 5.0, 0.12, 0.08, false).translateZ(-1.5));
  const dust = makeDust([-1.0, 0.7, -4.4], [1.0, 2.9, -2.0], 40, "#e4ebf5", 11);
  root.add(dust.root);

  const windowLight = windowLightHex(STAGE_TEMPERATURE.unquiet_bed);
  return wrapRoom("unquiet_bed", root, interactables, dust, (ctx) => {
    const arrived = ctx.snapshot.progress > 0.2;
    setBloomRecursive(moon.group, arrived ? 0.55 : 0.2);
    breath.visible = arrived;
    breathHit.visible = arrived;
    tagInteractable(
      moon.group,
      arrived
        ? { kind: "action", actionId: "breathe", label: "Breathe" }
        : { kind: "action", actionId: "arrive_window", label: "Window" },
    );
    writeLightPools(shared, [
      { x: 0, y: 0.6, z: -3.6, radius: 3.4, color: windowLight, strength: 0.42 },
      { x: -3.6, y: 0.9, z: -2.8, radius: 1.6, color: LAMP_LIGHT, strength: 0.6 },
      { x: 0, y: 1.6, z: arrived ? -4.7 : -4.9, radius: 1.2, color: windowLight, strength: arrived ? 0.7 : 0.4 },
    ]);
    return {
      focusWorldPos: new THREE.Vector3(0, 1.5, -4.6),
      targetHintWorldPos: new THREE.Vector3(0, 1.55, arrived ? -4.7 : -5.0),
    };
  });
}

export function buildCrowdedTable(shared: CharcoalSharedUniforms): Chapter3DRig {
  const root = new THREE.Group();
  addHomeShell(shared, root, { floor: "#8a6e55", wall: "#d6c7a8", dado: "#6b5340", ceiling: "#9b8d78" });
  const interactables: THREE.Object3D[] = [];

  const sideWindow = makeWindow(shared, 1.2, 1.4, paneTexture("dark"));
  sideWindow.group.position.set(3.96, 1.8, -2.4);
  sideWindow.group.rotation.y = -Math.PI / 2;
  root.add(sideWindow.group);

  root.add(part(shared, new THREE.BoxGeometry(2.6, 0.12, 1.4), "#6b5340", 0, 0.78, -1.4, { wash: 0.88 }));
  for (const [lx, lz] of [
    [-1.2, -0.55],
    [1.2, -0.55],
    [-1.2, 0.55],
    [1.2, 0.55],
  ] as const) {
    root.add(part(shared, new THREE.CylinderGeometry(0.04, 0.04, 0.72, 6), "#5a4638", lx, 0.36, -1.4 + lz));
  }
  root.add(part(shared, new THREE.BoxGeometry(0.34, 0.02, 0.24), "#efe6d2", -1.15, 0.86, -1.9, { rotation: [0, 0.12, 0], wash: 0.5 }));
  root.add(part(shared, new THREE.BoxGeometry(0.34, 0.02, 0.24), "#efe6d2", -1.1, 0.88, -1.85, { rotation: [0, -0.2, 0], wash: 0.5 }));
  const kettle = makeKettle3D(shared, 0.9);
  kettle.position.set(1.5, 0.84, -1.9);
  root.add(kettle);

  const lamp = makeLantern3D(shared, "#ffd884", 1.1);
  lamp.position.set(0, 1.55, -1.4);
  root.add(lamp);

  const cups: THREE.Group[] = [];
  for (let i = 0; i < 4; i++) {
    const cup = makeTeaCup3D(shared);
    cup.position.set(-0.9 + i * 0.6, 0.9, -1.35);
    tagInteractable(cup, { kind: "action", actionId: `place_${i}`, index: i, label: `Piece ${i + 1}` });
    interactables.push(cup);
    cups.push(cup);
    root.add(cup);
  }

  for (const cx of [-1.5, 1.5]) {
    const chair = makeCafeChair3D(shared);
    chair.position.set(cx, 0, -0.35);
    chair.rotation.y = cx < 0 ? 0.15 : -0.15;
    root.add(chair);
  }

  root.add(part(shared, new THREE.BoxGeometry(0.9, 1.0, 2.6), "#6b5340", -3.45, 0.5, -2.6, { wash: 0.9 }));
  for (let i = 0; i < 3; i++) {
    root.add(part(shared, new THREE.CylinderGeometry(0.2, 0.2, 0.04, 14), "#f0e8d6", -3.45, 1.04 + i * 0.04, -3.0 + i * 0.02, { wash: 0.6 }));
  }
  root.add(part(shared, new THREE.CylinderGeometry(0.07, 0.07, 0.2, 10), "#7d8fa3", -3.45, 1.12, -2.2, { wash: 0.7 }));
  root.add(part(shared, new THREE.CylinderGeometry(0.07, 0.07, 0.2, 10), "#c79a5c", -3.45, 1.12, -1.9, { wash: 0.7 }));

  const shelf = part(shared, new THREE.BoxGeometry(1.4, 0.08, 0.36), "#5a4638", 2.4, 1.35, -4.95, { wash: 0.9 });
  tagInteractable(shelf, { kind: "target", index: 9, simClick: [0.82, 0.34], label: "Shelf" });
  interactables.push(shelf);
  root.add(shelf);
  for (const bx of [1.8, 3.0]) {
    root.add(part(shared, new THREE.BoxGeometry(0.06, 0.22, 0.3), "#4e3e30", bx, 1.22, -4.95, { wash: 0.9 }));
  }
  root.add(part(shared, new THREE.CylinderGeometry(0.09, 0.09, 0.2, 10), "#c79a5c", 2.1, 1.5, -4.95, { wash: 0.7 }));
  root.add(part(shared, new THREE.CylinderGeometry(0.07, 0.07, 0.16, 10), "#7d8fa3", 2.6, 1.48, -4.95, { wash: 0.7 }));

  const dust = makeDust([-1.2, 1.0, -2.2], [1.2, 2.4, -0.6], 26, "#ffe2a6", 23);
  root.add(dust.root);
  root.add(makeGlowPlane(LAMP_LIGHT, 3.2, 3.2, 0.22, 0.02, true).translateZ(-1.4));

  return wrapRoom("crowded_table", root, interactables, dust, (ctx) => {
    const done = new Set(ctx.snapshot.completedGoalIds ?? []);
    const n = done.size;
    setBloomRecursive(lamp, 0.2 + n * 0.18);
    for (let i = 0; i < cups.length; i++) {
      cups[i]!.visible = !done.has(i);
    }
    const next = cups.findIndex((_, i) => !done.has(i));
    writeLightPools(shared, [
      { x: 0, y: 1.1, z: -1.4, radius: 2.6, color: LAMP_LIGHT, strength: 0.7 },
      { x: 3.2, y: 1.5, z: -2.4, radius: 2.2, color: windowLightHex(STAGE_TEMPERATURE.crowded_table), strength: 0.26 },
      { x: 2.4, y: 1.7, z: -4.7, radius: 1.4, color: DAWN_LIGHT, strength: 0.25 + n * 0.18 },
    ]);
    return {
      focusWorldPos: new THREE.Vector3(0, 1.1, -1.4),
      targetHintWorldPos: (next >= 0 ? cups[next]?.position.clone() : undefined) ?? new THREE.Vector3(2.4, 1.4, -3.6),
    };
  });
}

export function buildDarkHall(shared: CharcoalSharedUniforms): Chapter3DRig {
  const root = new THREE.Group();
  addHomeShell(shared, root, { floor: "#5e4d40", wall: "#7f7a80", dado: "#3d3a48", ceiling: "#5a5862" });
  const interactables: THREE.Object3D[] = [];

  root.add(part(shared, new THREE.BoxGeometry(1.3, 0.03, 7.8), "#7b4f3c", 0, 0.012, -1.5, { wash: 0.7, noEdge: true }));
  root.add(part(shared, new THREE.BoxGeometry(0.5, 0.9, 1.4), "#6b5340", -3.5, 0.45, -1.2));
  root.add(part(shared, new THREE.CylinderGeometry(0.09, 0.14, 0.42, 10), "#7d8fa3", -3.5, 1.11, -1.2, { wash: 0.7 }));
  for (let k = 0; k < 3; k++) {
    root.add(part(shared, new THREE.BoxGeometry(0.06, 0.42, 0.34), "#4e3e30", -3.97, 2.0, -3.0 + k * 0.6));
    root.add(part(shared, new THREE.BoxGeometry(0.02, 0.32, 0.26), "#e6dcc8", -3.94, 2.0, -3.0 + k * 0.6, { wash: 0.5 }));
  }
  root.add(part(shared, new THREE.CylinderGeometry(0.035, 0.035, 1.9, 8), "#2e2a26", 3.3, 0.95, -0.9));
  root.add(part(shared, new THREE.CylinderGeometry(0.18, 0.2, 0.05, 12), "#2e2a26", 3.3, 0.03, -0.9));
  root.add(part(shared, new THREE.CylinderGeometry(0.1, 0.24, 0.9, 10), "#3e4a62", 3.3, 1.2, -0.9, { wash: 0.85 }));

  const windowRigs: WindowRig[] = [];
  const darkTex = paneTexture("dark");
  const litTex = paneTexture("lit");
  for (let i = 0; i < 3; i++) {
    const w = makeWindow(shared, 1.4, 1.7, darkTex);
    w.group.position.set(-2.2 + i * 2.2, 1.7, -5.15);
    tagInteractable(w.group, { kind: "action", actionId: `light_${i}`, index: i, label: `Window ${i + 1}` });
    interactables.push(w.group);
    windowRigs.push(w);
    root.add(w.group);
  }

  const dust = makeDust([-3.2, 0.6, -5.0], [3.2, 3.0, -0.5], 36, "#dfe3ea", 31);
  root.add(dust.root);
  root.add(makeGlowPlane("#a9b3c4", 7, 7, 0.14, 0.1, false).translateZ(-2.2));

  return wrapRoom("dark_hall", root, interactables, dust, (ctx) => {
    const done = new Set(ctx.snapshot.completedGoalIds ?? []);
    const next = windowRigs.findIndex((_, i) => !done.has(i));
    const pools: LightPool[] = [{ x: 0, y: 1.2, z: -1.4, radius: 4, color: NIGHT_LIGHT, strength: 0.2 }];
    for (let i = 0; i < windowRigs.length; i++) {
      const rig = windowRigs[i]!;
      const lit = done.has(i);
      setPaneTexture(rig.pane, lit ? litTex : darkTex);
      const mat = rig.pane.material as THREE.MeshBasicMaterial;
      mat.color.setScalar(lit ? 1 : i === next ? 0.75 + 0.25 * Math.sin(ctx.time * 3.2) : 0.6);
      setBloomRecursive(rig.group, lit ? 0.85 : 0.08);
      const x = -2.2 + i * 2.2;
      pools.push({ x, y: 1.4, z: -4.2, radius: 2.0, color: LAMP_LIGHT, strength: lit ? 0.5 : i === next ? 0.28 : 0 });
    }
    writeLightPools(shared, pools);
    return {
      focusWorldPos: new THREE.Vector3(0, 1.6, -4.8),
      targetHintWorldPos: (next >= 0 ? windowRigs[next]?.group.position.clone() : undefined) ?? new THREE.Vector3(0, 1.6, -4.8),
    };
  }, [darkTex, litTex]);
}

export function buildStormPane(shared: CharcoalSharedUniforms): Chapter3DRig {
  const root = new THREE.Group();
  addHomeShell(shared, root, { floor: "#6d5a48", wall: "#9b8f83", dado: "#4a4238", ceiling: "#6d6862" });
  const interactables: THREE.Object3D[] = [];

  const pane = makeWindow(shared, 2.5, 2.2, paneTexture("storm"));
  pane.group.position.set(0, 1.8, -5.1);
  const clearOverlay = new THREE.Mesh(
    new THREE.PlaneGeometry(2.5, 2.2),
    new THREE.MeshBasicMaterial({ map: paneTexture("clear"), transparent: true, opacity: 0, depthWrite: false }),
  );
  clearOverlay.position.z = -0.01;
  clearOverlay.userData.skipEdgePass = true;
  pane.group.add(clearOverlay);
  tagInteractable(pane.group, { kind: "action", actionId: "breathe", label: "Rain pane" });
  interactables.push(pane.group);
  root.add(pane.group);

  const ring = part(shared, new THREE.TorusGeometry(0.34, 0.028, 8, 28), "#d9a24e", 0, 1.7, -4.65, { wash: 0.35 });
  tagInteractable(ring, { kind: "action", actionId: "breathe", label: "Breathe" });
  interactables.push(ring);
  root.add(ring);
  const ringHit = makeHitProxy(0.4);
  ringHit.position.set(0, 1.7, -4.62);
  tagInteractable(ringHit, { kind: "action", actionId: "breathe", label: "Breathe" });
  interactables.push(ringHit);
  root.add(ringHit);

  const cx = -1.5;
  const cz = -2.3;
  root.add(part(shared, new THREE.BoxGeometry(1.3, 0.42, 1.2), "#7f8c74", cx, 0.42, cz));
  root.add(part(shared, new THREE.BoxGeometry(1.3, 0.95, 0.24), "#7f8c74", cx, 0.9, cz - 0.5));
  for (const ax of [-0.6, 0.6]) {
    root.add(part(shared, new THREE.BoxGeometry(0.22, 0.6, 1.2), "#6b7662", cx + ax, 0.78, cz));
  }
  for (const [lx, lz] of [
    [-0.55, -0.45],
    [0.55, -0.45],
    [-0.55, 0.45],
    [0.55, 0.45],
  ] as const) {
    root.add(part(shared, new THREE.CylinderGeometry(0.04, 0.04, 0.2, 6), "#3a332c", cx + lx, 0.1, cz + lz));
  }
  root.add(part(shared, new THREE.BoxGeometry(1.1, 0.14, 1.0), "#c79a5c", cx, 0.66, cz + 0.05, { wash: 0.85 }));
  root.add(part(shared, new THREE.BoxGeometry(0.8, 0.06, 0.5), "#4b5673", cx + 0.2, 0.84, cz + 0.3, { rotation: [0, 0.2, 0.04], wash: 0.85 }));

  root.add(part(shared, new THREE.BoxGeometry(0.5, 0.6, 0.5), "#5b4636", -0.2, 0.3, -3.6));
  const teaCup = makeTeaCup3D(shared, 0.9);
  teaCup.position.set(-0.2, 0.6, -3.6);
  root.add(teaCup);

  root.add(part(shared, new THREE.CylinderGeometry(0.03, 0.03, 2.1, 8), "#2e2a26", 1.6, 1.05, -3.0));
  root.add(part(shared, new THREE.CylinderGeometry(0.2, 0.22, 0.05, 14), "#2e2a26", 1.6, 0.025, -3.0));
  root.add(
    part(shared, new THREE.ConeGeometry(0.26, 0.34, 14, 1, true), "#ead9b0", 1.6, 2.2, -3.0, {
      rotation: [Math.PI, 0, 0],
      doubleSide: true,
      emissive: LAMP_LIGHT,
      emissiveStrength: 0.45,
    }),
  );

  root.add(part(shared, new THREE.BoxGeometry(0.5, 2.6, 2.4), "#5b4636", -3.8, 1.3, -1.6));
  const spines = ["#3e4a62", "#a5654a", "#7f8c74", "#c79a5c"];
  for (const row of [0.7, 1.5, 2.3]) {
    for (let k = 0; k < 6; k++) {
      root.add(part(shared, new THREE.BoxGeometry(0.1, 0.42, 0.14), spines[(k + Math.round(row * 3)) % spines.length]!, -3.52, row, -2.6 + k * 0.3, { wash: 0.85 }));
    }
  }
  root.add(part(shared, new THREE.BoxGeometry(3.6, 0.03, 2.6), "#8c7a65", -0.4, 0.012, -2.0, { wash: 0.7, noEdge: true }));
  root.add(part(shared, new THREE.CylinderGeometry(0.14, 0.16, 0.5, 12), "#3e4a62", 3.4, 0.25, -4.4, { wash: 0.85 }));
  root.add(part(shared, new THREE.CylinderGeometry(0.02, 0.02, 0.9, 6), "#2e2a26", 3.4, 0.95, -4.4, { rotation: [0.15, 0, 0.1] }));

  const dust = makeDust([-2, 0.5, -4.4], [2, 3, -1.5], 30, "#f1e7cf", 41);
  root.add(dust.root);

  return wrapRoom("storm_pane", root, interactables, dust, (ctx) => {
    const rain = ctx.snapshot.rainOverride ?? 1;
    setBloomRecursive(pane.group, 0.15 + (1 - rain) * 0.7);
    (clearOverlay.material as THREE.MeshBasicMaterial).opacity = THREE.MathUtils.clamp((1 - rain) * 0.95, 0, 0.95);
    writeLightPools(shared, [
      { x: 0, y: 1.6, z: -4.4, radius: 3.2, color: windowLightHex(STAGE_TEMPERATURE.storm_pane), strength: 0.2 + 0.25 * rain },
      { x: 1.6, y: 1.9, z: -3.0, radius: 1.8, color: LAMP_LIGHT, strength: 0.75 },
      { x: 0, y: 1.7, z: -4.6, radius: 0.9, color: DAWN_LIGHT, strength: 0.25 + 0.35 * (1 - rain) },
    ]);
    return {
      focusWorldPos: new THREE.Vector3(0, 1.7, -4.7),
      targetHintWorldPos: new THREE.Vector3(0, 1.7, -4.65),
    };
  });
}

export function buildOpenDoor(shared: CharcoalSharedUniforms): Chapter3DRig {
  const root = new THREE.Group();
  addHomeShell(shared, root, { floor: "#8f7458", wall: "#e2d3b8", dado: "#5c6a60", ceiling: "#c9b8a0", backWall: false });
  const interactables: THREE.Object3D[] = [];

  root.add(part(shared, new THREE.BoxGeometry(3.6, 3.6, 0.18), "#e2d3b8", -2.4, 1.8, -5.3, { wash: 0.74 }));
  root.add(part(shared, new THREE.BoxGeometry(3.3, 3.6, 0.18), "#e2d3b8", 2.55, 1.8, -5.3, { wash: 0.74 }));
  root.add(part(shared, new THREE.BoxGeometry(1.5, 0.9, 0.18), "#e2d3b8", 0.15, 3.15, -5.3, { wash: 0.74 }));

  const dawnOutside = new THREE.Mesh(
    new THREE.PlaneGeometry(12, 6),
    new THREE.MeshBasicMaterial({ map: paneTexture("dawn") }),
  );
  dawnOutside.position.set(0, 2.0, -6.2);
  dawnOutside.userData.skipEdgePass = true;
  root.add(dawnOutside);
  root.add(makeGlowPlane("#f0e2c0", 6, 3, 0.25, 0.1, false).translateZ(-5.7));

  const doorPivot = new THREE.Group();
  doorPivot.position.set(-0.6, 0, -5.2);
  doorPivot.rotation.y = -1.0;
  doorPivot.add(part(shared, new THREE.BoxGeometry(1.5, 2.7, 0.08), "#c9a36a", 0.75, 1.35, 0, { wash: 0.5 }));
  tagInteractable(doorPivot, { kind: "action", actionId: "walk_out", label: "Open door" });
  interactables.push(doorPivot);
  root.add(doorPivot);
  root.add(part(shared, new THREE.BoxGeometry(1.6, 0.14, 0.6), "#8c8478", 0.15, 0.07, -5.0, { wash: 0.7 }));

  const sideWindow = makeWindow(shared, 1.2, 1.6, paneTexture("clear"));
  sideWindow.group.position.set(-3.96, 1.8, -2.6);
  sideWindow.group.rotation.y = Math.PI / 2;
  root.add(sideWindow.group);

  root.add(part(shared, new THREE.BoxGeometry(0.7, 0.1, 0.7), "#7a5f48", 2.6, 0.5, -2.6));
  root.add(part(shared, new THREE.BoxGeometry(0.7, 0.8, 0.08), "#7a5f48", 2.6, 0.95, -2.9));
  for (const rx of [-0.3, 0.3]) {
    root.add(part(shared, new THREE.BoxGeometry(0.06, 0.06, 0.9), "#5b4636", 2.6 + rx, 0.12, -2.6));
  }
  root.add(part(shared, new THREE.BoxGeometry(0.5, 0.08, 0.4), "#b5624f", 2.45, 0.6, -2.6, { wash: 0.85 }));
  root.add(part(shared, new THREE.CylinderGeometry(0.18, 0.14, 0.36, 10), "#a86b4c", -3.1, 0.18, -4.4, { wash: 0.88 }));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    root.add(
      part(shared, new THREE.ConeGeometry(0.12, 0.5, 5), "#5a7c58", -3.1 + Math.cos(a) * 0.12, 0.6, -4.4 + Math.sin(a) * 0.12, {
        rotation: [Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5],
        wash: 0.86,
      }),
    );
  }

  const dust = makeDust([-0.6, 0.4, -4.6], [1.4, 2.6, -2.0], 34, "#ffe2a0", 53);
  root.add(dust.root);
  root.add(makeGlowPlane(DAWN_LIGHT, 4, 4, 0.45, 0.02, true).translateX(0.2).translateZ(-3.4));

  return wrapRoom("open_door", root, interactables, dust, (ctx) => {
    writeLightPools(shared, [
      { x: 0.2, y: 0.9, z: -3.4, radius: 3.8, color: DAWN_LIGHT, strength: 0.9 },
      { x: 0.2, y: 1.3, z: -5.0, radius: 1.3, color: "#ffe2a0", strength: 0.55 + 0.1 * Math.sin(ctx.time * 1.4) },
    ]);
    return {
      focusWorldPos: new THREE.Vector3(0.2, 1.3, -5.0),
      targetHintWorldPos: new THREE.Vector3(0.1, 1.3, -5.1),
    };
  });
}
