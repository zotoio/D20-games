import * as THREE from "three";
import { Noise2D, hash2, smoothstep } from "@demos/core";
import { caveSample } from "../world/sample.ts";
import type { BoxMaterial, World } from "../world/types.ts";
import { Kit } from "./kit.ts";
import { patch, triplanar, type MaterialLibrary } from "./materials.ts";
import { PAL } from "./palette.ts";

const FACADE = /* glsl */ `
float facadeLit = 0.0; float facadeGlass = 0.0; vec3 facadeCol = vec3(0.0);
{
  vec3 an = abs(normalize(vTNor));
  if (an.y < 0.5) {
    float hc = an.x > 0.5 ? vTPos.z : vTPos.x;
    vec2 cell = vec2(hc / 2.3, vTPos.y / 3.4);
    vec2 id = floor(cell); vec2 f = fract(cell);
    float aa = fwidth(cell.x) + fwidth(cell.y);
    float win = smoothstep(0.1 - aa, 0.1 + aa, f.x) * smoothstep(0.9 + aa, 0.9 - aa, f.x) * smoothstep(0.22 - aa, 0.22 + aa, f.y) * smoothstep(0.86 + aa, 0.86 - aa, f.y);
    float mull = smoothstep(0.035 + aa, 0.035, abs(f.x - 0.5));
    win *= 1.0 - mull * 0.9;
    facadeGlass = win * smoothstep(1.4, 0.4, aa);
    float r = h21(id + floor(vRnd * 97.0));
    float band = h21(vec2(id.y, floor(vRnd * 31.0)));
    float on = step(0.74 - band * 0.34, r);
    facadeCol = mix(vec3(1.0, 0.68, 0.38), vec3(0.62, 0.86, 1.0), step(0.86, r));
    facadeCol = mix(facadeCol, vec3(1.0, 0.16, 0.08), step(0.972, h21(id * 1.7 + 3.0)));
    facadeLit = facadeGlass * on * (0.35 + 0.65 * h21(id + 5.0)) * (0.72 + 0.28 * f.y);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.022, 0.03, 0.036), facadeGlass);
    diffuseColor.rgb *= 1.0 - 0.25 * smoothstep(0.16, 0.0, f.y) * (1.0 - facadeGlass);
  }
}`;

const HAZARD = /* glsl */ `
{
  float st = step(0.5, fract((vTPos.x + vTPos.y + vTPos.z) * 0.9));
  diffuseColor.rgb = mix(vec3(0.03), vec3(0.72, 0.36, 0.05), st) * (0.55 + 0.6 * triAlb.a);
}`;

function glowMaterial(color: number, strength: number, key: string, pulse: number, mains = false): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({ color });
  mat.color.multiplyScalar(strength);
  return patch(mat, `glow-${key}`, (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      "#include <map_fragment>",
      `float gl = 1.0 - ${pulse.toFixed(2)} * (0.5 + 0.5 * sin(uTime * 1.9 + vWPos.x * 0.11 + vWPos.y * 0.3 + vWPos.z * 0.09));
       diffuseColor.rgb *= gl * mix(0.62, 1.0, uNight + uUnder)${mains ? " * mains()" : ""};`,
    );
  });
}

/** Every static box on the island, one instanced draw per surface type. */
export class Structures {
  readonly group = new THREE.Group();
  private readonly materials: THREE.Material[] = [];

  constructor(world: World, lib: MaterialLibrary) {
    const std = () => new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1 });
    const concrete = lib.pair("concrete");
    const metal = lib.pair("metal");
    const mats: Record<BoxMaterial, THREE.Material> = {
      concrete: triplanar(std(), "concrete", { pair: concrete, tile: 0.16, boxWear: 0.55, metal: "metalnessFactor = 0.0;" }),
      dark: triplanar(std(), "dark", { pair: metal, tile: 0.3, boxWear: 1.1, bump: 0.7, rough: "roughnessFactor = clamp(roughnessFactor * 1.3 + 0.12, 0.0, 1.0);", metal: "metalnessFactor *= 0.55;" }),
      facade: triplanar(std(), "facade", {
        pair: concrete,
        tile: 0.16,
        boxWear: 0.3,
        color: FACADE,
        rough: "roughnessFactor = mix(roughnessFactor, 0.06 + 0.1 * triAlb.a, facadeGlass);",
        metal: "metalnessFactor = facadeGlass * 0.35;",
        emissive: "totalEmissiveRadiance += facadeCol * facadeLit * mix(0.28, 1.7, uNight) * mains();",
      }),
      metal: triplanar(std(), "metal", { pair: metal, tile: 0.34, boxWear: 0.8, rough: "roughnessFactor = clamp(roughnessFactor + 0.1, 0.0, 1.0);", metal: "metalnessFactor *= 0.6;" }),
      stone: triplanar(std(), "stone", { pair: lib.pair("stone"), tile: 0.22, boxWear: 0.35, bump: 1.3, metal: "metalnessFactor = 0.0;" }),
      hazard: triplanar(std(), "hazard", { pair: metal, tile: 0.4, boxWear: 0.7, color: HAZARD, metal: "metalnessFactor = 0.1;" }),
      canvas: triplanar(std(), "canvas", { pair: lib.pair("sand"), tile: 0.9, bump: 0.35, boxWear: 0.2, color: "diffuseColor.rgb *= 1.5;", metal: "metalnessFactor = 0.0;" }),
      glow: glowMaterial(PAL.aegis, 3.4, "aegis", 0.35),
      glowWarm: glowMaterial(0xffb066, 3.2, "warm", 0.06, true),
      glowCool: glowMaterial(PAL.human, 2.4, "cool", 0.15),
    };
    this.materials.push(...Object.values(mats));
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const up = new THREE.Vector3(0, 1, 0);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const groups = new Map<BoxMaterial, typeof world.boxes>();
    for (const b of world.boxes) {
      const list = groups.get(b.mat);
      if (list) list.push(b);
      else groups.set(b.mat, [b]);
    }
    for (const [name, boxes] of groups) {
      const mesh = new THREE.InstancedMesh(geo, mats[name], boxes.length);
      const glow = name.startsWith("glow");
      boxes.forEach((b, i) => {
        m.compose(new THREE.Vector3(b.x, b.y + b.h / 2, b.z), q.setFromAxisAngle(up, b.yaw), new THREE.Vector3(b.w, b.h, b.d));
        mesh.setMatrixAt(i, m);
        if (!glow) mesh.setColorAt(i, new THREE.Color(b.tint));
      });
      mesh.castShadow = !glow;
      mesh.receiveShadow = !glow;
      mesh.computeBoundingSphere();
      this.group.add(mesh);
    }
    this.group.add(this.rocks(world, lib));
  }

  private rocks(world: World, lib: MaterialLibrary): THREE.Group {
    const group = new THREE.Group();
    const noise = new Noise2D(99);
    const shapes = [0, 1, 2].map((v) => {
      const g = new THREE.IcosahedronGeometry(1, 3);
      const p = g.attributes.position!;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const y = p.getY(i);
        const z = p.getZ(i);
        const n = noise.get(x * 1.1 + v * 9, z * 1.1 + y * 0.8) * 0.28 + noise.ridged(x * 1.7 + y, z * 1.7 + v * 5, 2) * 0.24;
        const flat = Math.min(1, 0.82 / Math.max(0.2, Math.abs(y * 0.9 + x * 0.3)));
        const k = (0.78 + n) * (0.85 + 0.15 * flat);
        p.setXYZ(i, x * k * 1.12, y * k * 0.78, z * k);
      }
      g.computeVertexNormals();
      return g;
    });
    const mats = [
      triplanar(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), "rock-basalt", { pair: lib.pair("basalt"), tile: 0.3, space: "world", bump: 1.2 }),
      triplanar(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), "rock-moss", {
        pair: lib.pair("basalt"),
        tile: 0.3,
        space: "world",
        bump: 1.2,
        color: "float mo = smoothstep(0.35, 0.85, normalize(vTNor).y + (triAlb.a - 0.5) * 0.8); diffuseColor.rgb = mix(diffuseColor.rgb * 1.7, vec3(0.1, 0.14, 0.045) * (0.6 + triAlb.a), mo * 0.8);",
      }),
    ];
    this.materials.push(...mats);
    const m = new THREE.Matrix4();
    for (const kind of [0, 1]) {
      for (let v = 0; v < 3; v++) {
        const list = world.rocks.filter((r, i) => r.kind === kind && i % 3 === v);
        if (!list.length) continue;
        const mesh = new THREE.InstancedMesh(shapes[v]!, mats[kind]!, list.length);
        list.forEach((r, i) => {
          m.compose(new THREE.Vector3(r.x, r.y, r.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(hash2(i, v, 3) * 0.5, r.rot, hash2(i, v, 4) * 0.4)), new THREE.Vector3(r.s, r.s, r.s));
          mesh.setMatrixAt(i, m);
        });
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.computeBoundingSphere();
        group.add(mesh);
      }
    }
    return group;
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) {
        o.geometry.dispose();
        o.dispose();
      }
    });
    for (const m of this.materials) m.dispose();
  }
}

/** Cave interior: surface nets over the analytic cave field, plus crystals and stalactites. */
export class CaveMesh {
  readonly group = new THREE.Group();
  private readonly disposables: { dispose(): void }[] = [];

  constructor(world: World, lib: MaterialLibrary) {
    const shell = this.shell(world, lib);
    this.group.add(shell);
    this.group.add(this.crystals(world), this.stalactites(world, lib));
  }

  private shell(world: World, lib: MaterialLibrary): THREE.Mesh {
    const C = 1.5;
    const nodes = world.caveNodes;
    const x0 = Math.min(...nodes.map((n) => n.x - n.r)) - 9;
    const x1 = Math.max(...nodes.map((n) => n.x + n.r)) + 9;
    const z0 = Math.min(...nodes.map((n) => n.z - n.r)) - 9;
    const z1 = Math.max(...nodes.map((n) => n.z + n.r)) + 9;
    const y0 = Math.min(...nodes.map((n) => n.floor)) - 3;
    const y1 = Math.max(...nodes.map((n) => n.floor + n.height)) + 5;
    const nx = Math.ceil((x1 - x0) / C) + 1;
    const ny = Math.ceil((y1 - y0) / C) + 1;
    const nz = Math.ceil((z1 - z0) / C) + 1;
    const field = new Float32Array(nx * ny * nz);
    const noise = new Noise2D(world.seed ^ 0x55aa);
    const cs = { sd: 0, floor: 0, ceil: 0 };
    for (let k = 0; k < nz; k++) {
      for (let i = 0; i < nx; i++) {
        const x = x0 + i * C;
        const z = z0 + k * C;
        caveSample(world, x, z, cs);
        const rough = this.mouthDistance(world, x, z);
        for (let j = 0; j < ny; j++) {
          const id = (k * ny + j) * nx + i;
          if (cs.sd > 4) {
            field[id] = Math.min(cs.sd, 9);
            continue;
          }
          const y = y0 + j * C;
          const v = Math.max(0, (y - cs.floor) / Math.max(1, cs.ceil - cs.floor));
          const n = noise.fbm(x * 0.11 + y * 0.09, z * 0.11 - y * 0.07, 3) * 1.5 + noise.get(x * 0.35 + y * 0.3, z * 0.35) * 0.35;
          // The rock relaxes to the bare tunnel shape at each mouth so it meets the steel portal cleanly.
          const wall = cs.sd + (1.9 * v * v * v + n) * rough;
          field[id] = Math.max(wall, cs.floor - y, y - cs.ceil + n * 0.8 * rough);
        }
      }
    }

    // Surface nets: one vertex per sign-changing cell, one quad per sign-changing edge.
    const index = new Int32Array(nx * ny * nz).fill(-1);
    const pos: number[] = [];
    const sky: number[] = [];
    const at = (i: number, j: number, k: number) => (k * ny + j) * nx + i;
    const skyAt = (x: number, z: number) => {
      let s = 0;
      for (const m of world.mouths) {
        const a = (x - m.x) * m.dx + (z - m.z) * m.dz;
        const l = Math.abs(-(x - m.x) * m.dz + (z - m.z) * m.dx);
        if (l < 9) s = Math.max(s, 1 - smoothstep(0, 22, a));
      }
      return s;
    };
    for (let k = 0; k < nz - 1; k++) {
      for (let j = 0; j < ny - 1; j++) {
        for (let i = 0; i < nx - 1; i++) {
          let sx = 0;
          let sy = 0;
          let sz = 0;
          let c = 0;
          for (let e = 0; e < 12; e++) {
            const [ax, ay, az, bx, by, bz] = EDGES[e]!;
            const fa = field[at(i + ax, j + ay, k + az)]!;
            const fb = field[at(i + bx, j + by, k + bz)]!;
            if (fa < 0 === fb < 0) continue;
            const t = fa / (fa - fb);
            sx += ax + (bx - ax) * t;
            sy += ay + (by - ay) * t;
            sz += az + (bz - az) * t;
            c++;
          }
          if (!c) continue;
          index[at(i, j, k)] = pos.length / 3;
          const x = x0 + (i + sx / c) * C;
          const z = z0 + (k + sz / c) * C;
          pos.push(x, y0 + (j + sy / c) * C, z);
          sky.push(skyAt(x, z));
        }
      }
    }
    const idx: number[] = [];
    const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
      if (a < 0 || b < 0 || c < 0 || d < 0) return;
      const x = pos[a * 3]!;
      const z = pos[a * 3 + 2]!;
      for (const m of world.mouths) {
        const s = (x - m.x) * m.dx + (z - m.z) * m.dz;
        if (s < 0.4 && s > -9 && Math.abs(-(x - m.x) * m.dz + (z - m.z) * m.dx) < 14) return;
      }
      if (flip) idx.push(a, c, b, a, d, c);
      else idx.push(a, b, c, a, c, d);
    };
    for (let k = 1; k < nz - 1; k++) {
      for (let j = 1; j < ny - 1; j++) {
        for (let i = 1; i < nx - 1; i++) {
          const f = field[at(i, j, k)]! < 0;
          if (f !== field[at(i + 1, j, k)]! < 0) quad(index[at(i, j - 1, k - 1)]!, index[at(i, j, k - 1)]!, index[at(i, j, k)]!, index[at(i, j - 1, k)]!, f);
          if (f !== field[at(i, j + 1, k)]! < 0) quad(index[at(i - 1, j, k - 1)]!, index[at(i - 1, j, k)]!, index[at(i, j, k)]!, index[at(i, j, k - 1)]!, f);
          if (f !== field[at(i, j, k + 1)]! < 0) quad(index[at(i - 1, j - 1, k)]!, index[at(i, j - 1, k)]!, index[at(i, j, k)]!, index[at(i - 1, j, k)]!, f);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("aSky", new THREE.Float32BufferAttribute(sky, 1));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const mat = triplanar(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, side: THREE.DoubleSide }), "cave", {
      pair: lib.pair("basalt"),
      tile: 0.17,
      space: "world",
      bump: 1.5,
      pars: "varying float vSky; uniform sampler2D tNoise;",
      color: /* glsl */ `
        vec3 cn = normalize(vTNor);
        float strata = texture2D(tNoise, vec2(vWPos.y * 0.09, (vWPos.x + vWPos.z) * 0.006)).g;
        diffuseColor.rgb *= mix(vec3(1.15, 1.2, 1.35), vec3(1.9, 1.55, 1.25), smoothstep(0.4, 0.65, strata));
        vec2 vuv = vWPos.xz * 0.021 + vWPos.y * 0.017;
        float veinA = texture2D(tNoise, vuv).r;
        // Dividing by the gradient turns the noise level set into a line of constant width.
        vec2 vg = vec2(texture2D(tNoise, vuv + vec2(0.006, 0.0)).r, texture2D(tNoise, vuv + vec2(0.0, 0.006)).r) - veinA;
        float veinD = abs(veinA - 0.5) / max(length(vg) / 0.29, 0.02);
        float vein = smoothstep(0.17, 0.02, veinD + (triAlb.a - 0.5) * 0.09) * smoothstep(0.5, 0.62, texture2D(tNoise, vWPos.zx * 0.011 + vWPos.y * 0.01).g);`,
      rough: "roughnessFactor = mix(roughnessFactor * 0.8, 0.2, smoothstep(0.55, 0.72, strata) * 0.6);",
      emissive: "totalEmissiveRadiance += vec3(0.06, 0.85, 0.72) * vein * (0.75 + 0.35 * sin(uTime * 1.3 + vWPos.x * 0.2)) * 1.5;",
      extra: (s) => {
        s.uniforms.tNoise = { value: lib.noise };
        s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aSky; varying float vSky;").replace("#include <fog_vertex>", "#include <fog_vertex>");
        s.vertexShader = s.vertexShader.replace("vEdge = (0.5", "vSky = aSky;\n  vEdge = (0.5");
        maskSun(s, "vSky");
      },
    });
    this.disposables.push(g, mat);
    const mesh = new THREE.Mesh(g, mat);
    mesh.receiveShadow = true;
    return mesh;
  }

  /** 0 at a cave mouth, 1 from eight metres in. */
  private mouthDistance(world: World, x: number, z: number): number {
    let k = 1;
    for (const m of world.mouths) {
      const a = (x - m.x) * m.dx + (z - m.z) * m.dz;
      const l = Math.abs(-(x - m.x) * m.dz + (z - m.z) * m.dx);
      if (l < 12) k = Math.min(k, smoothstep(1.5, 8, a));
    }
    return k;
  }

  private crystals(world: World): THREE.InstancedMesh {
    const kit = new Kit();
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4;
      const h = i === 0 ? 2.4 : 0.9 + ((i * 53) % 10) * 0.12;
      const r = i === 0 ? 0.3 : 0.15 + (i % 3) * 0.045;
      const tilt = i === 0 ? 0.06 : 0.42 + (i % 3) * 0.14;
      const g = new THREE.CylinderGeometry(r * 0.82, r, h, 6).translate(0, h / 2, 0);
      const tip = new THREE.ConeGeometry(r * 0.82, r * 1.9, 6).translate(0, h + r * 0.95, 0);
      const rot: [number, number, number] = [Math.sin(a) * tilt, a, -Math.cos(a) * tilt];
      const p: [number, number, number] = i === 0 ? [0, -0.2, 0] : [Math.cos(a) * 0.28, -0.15, Math.sin(a) * 0.28];
      kit.add(g, 0xffffff, p, rot).add(tip, 0xffffff, p, rot);
    }
    const geo = kit.build();
    const mat = patch(new THREE.MeshStandardMaterial({ roughness: 0.12, metalness: 0.1 }), "crystal", (s) => {
      s.fragmentShader = s.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        `float fr = pow(1.0 - max(dot(normalize(vNormal), normalize(vViewPosition)), 0.0), 2.0);
         totalEmissiveRadiance += diffuseColor.rgb * (0.35 + fr * 1.9) * (0.85 + 0.15 * sin(uTime * 0.9 + vWPos.x)) * 1.5;`,
      );
    });
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, world.crystals.length));
    const m = new THREE.Matrix4();
    const up = new THREE.Vector3(0, 1, 0);
    world.crystals.forEach((c, i) => {
      m.compose(new THREE.Vector3(c.x, c.y, c.z), new THREE.Quaternion().setFromAxisAngle(up, c.rot), new THREE.Vector3(c.s, c.s, c.s));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, new THREE.Color(c.kind ? PAL.violet : 0x35c9d6));
    });
    mesh.computeBoundingSphere();
    this.disposables.push(geo, mat, mesh);
    return mesh;
  }

  private stalactites(world: World, lib: MaterialLibrary): THREE.InstancedMesh {
    const geo = new THREE.ConeGeometry(0.5, 3.4, 7, 4).rotateX(Math.PI);
    const p = geo.attributes.position!;
    for (let i = 0; i < p.count; i++) {
      const k = 1 + 0.35 * (hash2(Math.round(p.getX(i) * 40), Math.round(p.getY(i) * 40), 3 + Math.round(p.getZ(i) * 40)) - 0.5);
      p.setX(i, p.getX(i) * k);
      p.setZ(i, p.getZ(i) * k);
    }
    geo.computeVertexNormals();
    const spots: THREE.Matrix4[] = [];
    const cs = { sd: 0, floor: 0, ceil: 0 };
    world.caveNodes.forEach((n, ni) => {
      for (let i = 0; i < n.r * 2.4; i++) {
        const a = hash2(i, ni, 7) * Math.PI * 2;
        const r = n.r * Math.sqrt(hash2(i, ni, 8)) * 0.95;
        const x = n.x + Math.cos(a) * r;
        const z = n.z + Math.sin(a) * r;
        caveSample(world, x, z, cs);
        if (cs.sd > -2) continue;
        const s = 0.5 + hash2(i, ni, 9) * 1.1;
        spots.push(new THREE.Matrix4().compose(new THREE.Vector3(x, cs.ceil - s * 0.7, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a), new THREE.Vector3(s, s * (0.8 + hash2(i, ni, 10)), s)));
      }
    });
    const mat = triplanar(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), "stalactite", { pair: lib.pair("basalt"), tile: 0.3, space: "world", color: "diffuseColor.rgb *= vec3(1.5, 1.4, 1.35);", extra: (s) => maskSun(s, "0.0") });
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, spots.length));
    spots.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.computeBoundingSphere();
    this.disposables.push(geo, mat, mesh);
    return mesh;
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}

/** Removes sun and sky light where rock would block it. Shadow maps cannot reach down there. */
function maskSun(s: { fragmentShader: string }, mask: string): void {
  s.fragmentShader = s.fragmentShader
    .replace("#include <lights_fragment_begin>", THREE.ShaderChunk.lights_fragment_begin.replace("getSunLightInfo( sunLight, directLight );", `getSunLightInfo( sunLight, directLight ); directLight.color *= ${mask};`))
    .replace("#include <lights_fragment_end>", `irradiance *= mix(0.3, 1.0, max(${mask}, uUnder));\n#include <lights_fragment_end>`);
}

const EDGES: readonly (readonly [number, number, number, number, number, number])[] = [
  [0, 0, 0, 1, 0, 0],
  [0, 1, 0, 1, 1, 0],
  [0, 0, 1, 1, 0, 1],
  [0, 1, 1, 1, 1, 1],
  [0, 0, 0, 0, 1, 0],
  [1, 0, 0, 1, 1, 0],
  [0, 0, 1, 0, 1, 1],
  [1, 0, 1, 1, 1, 1],
  [0, 0, 0, 0, 0, 1],
  [1, 0, 0, 1, 0, 1],
  [0, 1, 0, 0, 1, 1],
  [1, 1, 0, 1, 1, 1],
];
