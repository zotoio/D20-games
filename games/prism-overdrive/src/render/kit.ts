import * as THREE from "three";
import type { EffectLevels } from "../content/effects.ts";
import { toLinear } from "../content/munsell.ts";
import { ROLES, type Palette } from "../content/palette.ts";
import type { CircuitDef } from "../content/circuits.ts";
import type { V3 } from "../world/vec.ts";
import type { Beat } from "../content/beat.ts";
import { HAZE, NOISE, SHARED, SKY } from "./glsl.ts";

/** What every part of the picture is told, once a frame. */
export interface Frame {
  time: number;
  dt: number;
  camera: THREE.PerspectiveCamera;
  beat: Beat;
  levels: EffectLevels;
}

/** A piece of the picture. It owns what it allocates, and gives it back in dispose. */
export interface Part {
  readonly object: THREE.Object3D;
  update?(f: Frame): void;
  dispose(): void;
}

export type Uniforms = Record<string, THREE.IUniform>;

/** Uniforms that all materials share. Changing one changes it everywhere. */
export class Shared {
  readonly uniforms = {
    uTime: { value: 0 },
    uPulse: { value: 0 },
    uBass: { value: 0 },
    uMid: { value: 0 },
    uHigh: { value: 0 },
    uReact: { value: 1 },
    uHaze: { value: 0.001 },
    uSpace: { value: 0 },
    uView: { value: new THREE.Vector2(1, 1) },
    /** Screen-space aperture: centre xy (0..1), radius z (0 shut, >=1.85 open), feather w. */
    uTear: { value: new THREE.Vector4(0.5, 0.52, 0, 0.04) },
    uBands: { value: new Float32Array(16) },
    uPal: { value: ROLES.map(() => new THREE.Color()) },
    uSun: { value: new THREE.Vector3(0.4, 0.35, -0.8).normalize() },
  };
  private readonly rgb: [number, number, number] = [0, 0, 0];

  constructor(def: CircuitDef) {
    this.uniforms.uHaze.value = def.haze;
    this.uniforms.uSpace.value = def.ground === "void" ? 1 : 0;
    this.uniforms.uSun.value.set(0.52, def.ground === "void" ? 0.3 : 0.24, -0.82).normalize();
  }

  colour(role: (typeof ROLES)[number]): THREE.Color {
    return this.uniforms.uPal.value[ROLES.indexOf(role)]!;
  }

  paint(p: Palette): void {
    ROLES.forEach((r, i) => this.uniforms.uPal.value[i]!.setRGB(...toLinear(p[r], this.rgb)));
  }

  update({ time, beat, levels }: Frame): void {
    const u = this.uniforms;
    const k = levels.audio;
    u.uTime.value = time;
    u.uReact.value = k;
    u.uPulse.value = Math.min(1.5, beat.pulse * k);
    u.uBass.value = Math.min(1.5, beat.bass * k);
    u.uMid.value = Math.min(1.5, beat.mid * k);
    u.uHigh.value = Math.min(1.5, beat.high * k);
    for (let i = 0; i < 16; i++) u.uBands.value[i] = Math.min(1.5, beat.bands[i]! * k);
  }
}

/** Keeps hold of everything that has to be given back to the graphics card. */
export class Bin {
  private readonly held = new Set<{ dispose(): void }>();
  keep<T extends { dispose(): void }>(thing: T): T {
    this.held.add(thing);
    return thing;
  }
  empty(): void {
    for (const t of this.held) t.dispose();
    this.held.clear();
  }
}

export const LIB = NOISE + SHARED + SKY + HAZE;

const TEAR = /* glsl */ `
#ifdef TORN
  if (uTear.z > 0.001 && tearEdge(gl_FragCoord.xy / max(uView, vec2(1.))) < 0.) discard;
#endif
#ifdef WOVEN
  if (uTear.z < 1.8 && tearEdge(gl_FragCoord.xy / max(uView, vec2(1.))) >= 0.) discard;
#endif
`;

/** Marks every material under `object` to belong to either the circuit (`TORN`) or a rift (`WOVEN`). */
export function markTear(object: THREE.Object3D, side: "TORN" | "WOVEN"): void {
  object.traverse((o) => {
    if (!(o instanceof THREE.Mesh || o instanceof THREE.Points)) return;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of list) {
      if (!(m instanceof THREE.Material)) continue;
      m.defines = { ...(m.defines ?? {}), [side]: 1 };
      m.needsUpdate = true;
    }
  });
}

/** A material written from scratch. It gets the shared uniforms and shader library. */
export function shader(shared: Shared, o: { vertex: string; fragment: string; uniforms?: Uniforms } & Partial<THREE.ShaderMaterialParameters>): THREE.ShaderMaterial {
  const { vertex, fragment, uniforms, ...rest } = o;
  return new THREE.ShaderMaterial({
    ...rest,
    uniforms: { ...shared.uniforms, ...uniforms },
    vertexShader: LIB + vertex,
    fragmentShader: LIB + fragment.replace("void main() {", `void main() {\n${TEAR}`),
  });
}

export interface Patch {
  uniforms?: Uniforms;
  /** Declarations, and code run once `transformed` is known. */
  vertexHead?: string;
  vertex?: string;
  fragmentHead?: string;
  /** May change `diffuseColor`, before lighting. */
  colour?: string;
  /** May change `roughnessFactor`. */
  rough?: string;
  /** May add to `totalEmissiveRadiance`. `normal`, `vViewPosition` and `facing`, the cosine to the eye, are known. */
  glow?: string;
}
let patches = 0;

/** Adds to one of Three's physical materials: the shared library, our haze, and whatever the patch says. */
export function patch<M extends THREE.MeshStandardMaterial>(material: M, shared: Shared, p: Patch = {}): M {
  const id = `patch${patches++}`;
  material.customProgramCacheKey = () => `${id}:${material.defines?.TORN ? "T" : material.defines?.WOVEN ? "W" : ""}`;
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared.uniforms, p.uniforms);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>\n${LIB}\nvarying vec3 vWorld;\n${p.vertexHead ?? ""}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${p.vertex ?? ""}`)
      .replace("#include <project_vertex>", "#include <project_vertex>\n{ vec4 w = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\nw = instanceMatrix * w;\n#endif\nvWorld = (modelMatrix * w).xyz; }");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\n${LIB}\nvarying vec3 vWorld;\n${p.fragmentHead ?? ""}`)
      .replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>\n${TEAR}`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${p.colour ?? ""}`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\n${p.rough ?? ""}`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n{ float facing = clamp(dot(normal, normalize(vViewPosition)), 0., 1.);\n${p.glow ?? ""} }`)
      .replace("#include <fog_fragment>", "gl_FragColor.rgb = hazed(gl_FragColor.rgb, normalize((vec4(-vViewPosition, 0.) * viewMatrix).xyz), length(vViewPosition));");
  };
  return material;
}

const [vx, vy, vz] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
/** A matrix from a place on the road. The model's right is +x, up is +y and ahead is -z. */
export function stand(m: THREE.Matrix4, p: V3, r: V3, u: V3, t: V3, size: V3 | number = 1): THREE.Matrix4 {
  const [a, b, c] = typeof size === "number" ? [size, size, size] : size;
  m.makeBasis(vx.set(...r).multiplyScalar(a), vy.set(...u).multiplyScalar(b), vz.set(...t).multiplyScalar(-c));
  return m.setPosition(p[0], p[1], p[2]);
}

export interface Item {
  matrix: THREE.Matrix4;
  /** One value for each number in `extra`, in the same order. */
  extra?: readonly number[];
}

/**
 * Many copies of one shape, split into groups that are near each other so that the ones out of sight are skipped.
 * `extra` names a vec4 the shader can read for each copy.
 */
export function crowd(items: readonly Item[], shape: THREE.BufferGeometry, material: THREE.Material, bin: Bin, cell = 320, reach = 0): THREE.Group {
  const group = new THREE.Group();
  const cells = new Map<string, Item[]>();
  for (const i of items) {
    const e = i.matrix.elements;
    const key = `${Math.floor(e[12]! / cell)},${Math.floor(e[14]! / cell)}`;
    const list = cells.get(key);
    if (list) list.push(i);
    else cells.set(key, [i]);
  }
  for (const list of cells.values()) {
    const g = bin.keep(new THREE.BufferGeometry());
    g.index = shape.index;
    for (const [name, a] of Object.entries(shape.attributes)) g.setAttribute(name, a);
    for (const { start, count, materialIndex } of shape.groups) g.addGroup(start, count, materialIndex);
    const extra = new Float32Array(list.length * 4);
    const mesh = bin.keep(new THREE.InstancedMesh(g, material, list.length));
    list.forEach((item, i) => {
      mesh.setMatrixAt(i, item.matrix);
      extra.set(item.extra ?? [0, 0, 0, 0], i * 4);
    });
    g.setAttribute("aExtra", new THREE.InstancedBufferAttribute(extra, 4));
    mesh.computeBoundingSphere();
    mesh.boundingSphere!.radius += reach;
    group.add(mesh);
  }
  return group;
}

/** Builds a mesh out of rows of points, joined into a sheet. */
export class Sheet {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly index: number[] = [];
  readonly road: number[] = [];

  get count(): number {
    return this.position.length / 3;
  }
  point(p: V3, n: V3, a = 0, b = 0, c = 0, d = 0): void {
    this.position.push(...p);
    this.normal.push(...n);
    this.road.push(a, b, c, d);
  }
  /** Joins the last row of `across` points to the one before it. The front faces up when points run left to right and rows run ahead. */
  join(across: number, flip = false): void {
    const b = this.count - across;
    const a = b - across;
    for (let i = 0; i < across - 1; i++) {
      if (flip) this.index.push(a + i, b + i, a + i + 1, a + i + 1, b + i, b + i + 1);
      else this.index.push(a + i, a + i + 1, b + i, a + i + 1, b + i + 1, b + i);
    }
  }
  build(name = "aRoad"): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute(name, new THREE.Float32BufferAttribute(this.road, 4));
    g.setIndex(this.index);
    return g;
  }
}
