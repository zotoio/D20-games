import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { CraftDef, Fin, Slice } from "../content/crafts.ts";
import { Bin, patch, type Shared, shader } from "./kit.ts";

const ROUND = 28;

/** Skin over a row of slices, each a superellipse with its own top and bottom. */
function loft(slices: readonly Slice[], at: readonly [number, number, number] = [0, 0, 0]): THREE.BufferGeometry {
  // Extra slices on a smooth curve, so that the shape does not show how few were given.
  const fine: number[][] = [];
  for (let i = 0; i + 1 < slices.length; i++) {
    const [a, b, c, d] = [slices[Math.max(0, i - 1)]!, slices[i]!, slices[i + 1]!, slices[Math.min(slices.length - 1, i + 2)]!];
    for (let k = 0; k < 5; k++) {
      const t = k / 5;
      fine.push(b.map((_, j) => 0.5 * (2 * b[j]! + (c[j]! - a[j]!) * t + (2 * a[j]! - 5 * b[j]! + 4 * c[j]! - d[j]!) * t * t + (3 * b[j]! - a[j]! - 3 * c[j]! + d[j]!) * t ** 3)));
    }
  }
  fine.push([...slices.at(-1)!]);
  const p: number[] = [];
  const index: number[] = [];
  for (const [z, half, top, low, square] of fine as [number, number, number, number, number][]) {
    for (let i = 0; i < ROUND; i++) {
      const a = (i / ROUND) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const e = 2 / Math.max(1.2, square);
      const mid = (top + low) / 2;
      p.push(at[0] + Math.sign(c) * Math.abs(c) ** e * Math.max(0.004, half), at[1] + mid + (Math.sign(s) * Math.abs(s) ** e * Math.max(0.004, top - low)) / 2, -(at[2] + z));
    }
  }
  const rows = fine.length;
  for (let j = 0; j + 1 < rows; j++)
    for (let i = 0; i < ROUND; i++) {
      const [a, b] = [j * ROUND + i, j * ROUND + ((i + 1) % ROUND)];
      index.push(a, a + ROUND, b, b, a + ROUND, b + ROUND);
    }
  for (let i = 1; i + 1 < ROUND; i++) {
    index.push(0, i, i + 1);
    const e = (rows - 1) * ROUND;
    index.push(e, e + i + 1, e + i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  // The front of each triangle has to face out. Checked once, on the volume.
  g.setIndex(volume(p, index) < 0 ? index.reverse() : index);
  g.computeVertexNormals();
  return g;
}

function volume(p: readonly number[], index: readonly number[]): number {
  let v = 0;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i]! * 3, index[i + 1]! * 3, index[i + 2]! * 3];
    v += p[a]! * (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!) - p[a + 1]! * (p[b]! * p[c + 2]! - p[b + 2]! * p[c]!) + p[a + 2]! * (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!);
  }
  return v;
}

/** A plate with a sharp edge: thick in the middle, and nothing at the rim. */
function plate(fin: Fin, side: number): THREE.BufferGeometry {
  const pts = fin.points.map(([x, y, z]) => new THREE.Vector3(x * side, y, -z));
  const mid = pts.reduce((s, q) => s.add(q), new THREE.Vector3()).divideScalar(pts.length);
  const n = new THREE.Vector3().crossVectors(pts[1]!.clone().sub(pts[0]!), pts[2]!.clone().sub(pts[0]!)).normalize();
  const out: number[] = [];
  for (const face of [1, -1]) {
    const inner = pts.map((q) => q.clone().lerp(mid, 0.22).addScaledVector(n, (fin.thick / 2) * face));
    const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => out.push(...(face > 0 ? [a, b, c] : [a, c, b]).flatMap((q) => q.toArray()));
    pts.forEach((q, i) => {
      const j = (i + 1) % pts.length;
      tri(q, pts[j]!, inner[i]!);
      tri(pts[j]!, inner[j]!, inner[i]!);
      if (i > 0 && i + 1 < pts.length) tri(inner[0]!, inner[i]!, inner[i + 1]!);
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(out, 3));
  g.computeVertexNormals();
  return g;
}

export interface Livery {
  hull: number;
  trim: number;
  glow: number;
}

/** What the gauge on the tail shows. */
export interface Dash {
  speed: number;
  place: number;
  /** Charge towards the next tier, 0 to 1, and the tier reached. */
  charge: number;
  tier: number;
  gauge: number;
  overdrive: number;
}

/** One craft: hull with a film of oil under clear lacquer, glass canopy, hot thruster cores, and a hologram over the tail that tells the driver how it is doing. */
export class CraftModel {
  readonly object = new THREE.Group();
  /** Mouths of the thrusters, in the craft's own space. */
  readonly nozzles: readonly THREE.Vector3[];
  /** 0 to 1 and over: how hard it pushes. */
  readonly heat = { value: 0 };
  /** Added to all the craft's own light, in the colour of the drift. */
  readonly charge = { value: new THREE.Color(0, 0, 0) };
  private readonly bin = new Bin();
  private readonly holo: { canvas: HTMLCanvasElement; texture: THREE.CanvasTexture; mesh: THREE.Mesh; was: string } | null = null;
  private readonly ring: THREE.Mesh | null = null;

  constructor(def: CraftDef, paint: Livery, shared: Shared, options: { holo?: boolean } = {}) {
    const { bin } = this;
    const uniforms = { uHeat: this.heat, uCharge: this.charge, uGlow: { value: new THREE.Color(paint.glow) } };
    const lacquer = bin.keep(
      patch(
        new THREE.MeshPhysicalMaterial({ color: paint.hull, metalness: 0.62, roughness: 0.27, clearcoat: 1, clearcoatRoughness: 0.05, iridescence: 1, iridescenceIOR: 1.8, iridescenceThicknessMinimum: def.paint.film[0], iridescenceThicknessMaximum: def.paint.film[1], side: THREE.DoubleSide }),
        shared,
        {
          uniforms,
          vertexHead: "varying vec3 vO;",
          vertex: "vO = position;",
          fragmentHead: "varying vec3 vO; uniform vec3 uGlow, uCharge; uniform float uHeat;",
          colour: "float panel = max(smoothstep(.012, .004, abs(fract(vO.z * .9) - .5)), smoothstep(.02, .008, abs(abs(vO.x) - .3)) * step(0., vO.y)); diffuseColor.rgb *= 1. - panel * .6;",
          glow: "totalEmissiveRadiance += (uCharge * .5 + uGlow * .06) * pow(1. - facing, 3.) + uCharge * .05;",
        },
      ),
    );
    const trim = bin.keep(
      patch(new THREE.MeshPhysicalMaterial({ color: paint.trim, metalness: 0.85, roughness: 0.33, clearcoat: 0.5, side: THREE.DoubleSide }), shared, {
        uniforms,
        vertexHead: "varying vec3 vO;",
        vertex: "vO = position;",
        fragmentHead: "varying vec3 vO; uniform vec3 uGlow, uCharge; uniform float uHeat;",
        glow: "float run = smoothstep(.8, 1., fract(vO.z * .35 + uTime * (.5 + uHeat))); totalEmissiveRadiance += (uGlow * (.18 + run * (.4 + uHeat)) + uCharge * .7) * pow(1. - facing, 2.);",
      }),
    );
    const canopy = bin.keep(patch(new THREE.MeshPhysicalMaterial({ color: 0x05060a, metalness: 0.2, roughness: 0.04, clearcoat: 1, iridescence: 1, iridescenceIOR: 2.1, iridescenceThicknessMinimum: 300, iridescenceThicknessMaximum: 620 }), shared));
    const light = bin.keep(shader(shared, { uniforms, vertex: "varying vec3 vO; void main() { vO = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }", fragment: "varying vec3 vO; uniform vec3 uGlow, uCharge; uniform float uHeat; void main() { gl_FragColor = vec4(uGlow * (.9 + 1.4 * uHeat) + uCharge * 1.2 + .12, 1.); }" }));
    const core = bin.keep(
      shader(shared, {
        uniforms,
        side: THREE.DoubleSide,
        vertex: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
        fragment: "varying vec2 vUv; uniform vec3 uGlow, uCharge; uniform float uHeat; void main() { float r = length(vUv - .5) * 2.; float flick = .85 + .15 * sin(uTime * 70.); vec3 c = mix(vec3(1.), uGlow + uCharge, smoothstep(.0, .75, r)); gl_FragColor = vec4(c * (.8 + 2.6 * uHeat) * flick * (1.15 - .7 * r), 1.); }",
      }),
    );

    // Plasma: a cone that grows with the push, with the standing shocks of a real jet along it.
    const plasma = bin.keep(
      shader(shared, {
        uniforms,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        vertex: "varying float vK; varying vec3 vN, vE; uniform float uHeat; void main() { vK = position.z; float reach = .5 + 3.6 * uHeat; vec3 p = position; p.xy *= 1. + .12 * sin(vK * 26. - uTime * 60.) * uHeat; p.z *= reach; vec4 e = modelViewMatrix * vec4(p, 1.); vE = normalize(-e.xyz + vec3(0., 0., 1e-5)); vec3 rn = normalMatrix * vec3(normal.xy, 0.); vN = rn / max(length(rn), 1e-4); gl_Position = projectionMatrix * e; }",
        fragment: "varying float vK; varying vec3 vN, vE; uniform vec3 uGlow, uCharge; uniform float uHeat; void main() { if (vK >= .999) discard; float body = pow(max(1e-4, abs(dot(vN, vE))), 1.6); float shock = .65 + .6 * pow(.5 + .5 * cos(vK * 34. - uTime * 8.), 4.); vec3 c = mix(vec3(1.), uGlow + uCharge, smoothstep(.0, .35, vK)); gl_FragColor = vec4(c * body * shock * pow(max(1e-4, 1. - vK), 1.4) * (.25 + 1.3 * uHeat), 1.); }",
      }),
    );

    const hull = [loft(def.hull)];
    const dark: THREE.BufferGeometry[] = [];
    const lines: THREE.BufferGeometry[] = [];
    const spine = def.hull.reduce((m, s) => Math.max(m, s[2]), 0);
    for (const side of [1, -1]) {
      for (const pod of def.pods) hull.push(loft(pod.slices, [pod.x * side, pod.y, pod.z]));
      for (const fin of def.fins) {
        dark.push(plate(fin, side));
        // A line of light along the outer edge of each fin.
        const [a, b] = [fin.points[1]!, fin.points[2]!];
        const [p, q] = [new THREE.Vector3(a[0] * side, a[1], -a[2]), new THREE.Vector3(b[0] * side, b[1], -b[2])];
        lines.push(bar(p, q, 0.022));
      }
    }
    const mesh = (parts: THREE.BufferGeometry[], material: THREE.Material) => {
      const flat = parts.map((g) => (g.index ? g.toNonIndexed() : g));
      const g = bin.keep(mergeGeometries(flat.map((x) => x.deleteAttribute("uv"))));
      for (const x of new Set([...parts, ...flat])) x.dispose();
      const m = new THREE.Mesh(g, material);
      this.object.add(m);
      return m;
    };
    const { canopy: cab } = def;
    const dome = new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(cab.width, cab.height, cab.length / 2).translate(0, cab.y, -cab.z);
    this.object.add(new THREE.Mesh(bin.keep(dome), canopy));

    const jets = def.thrusters.flatMap((t) => (t.x ? [t, { ...t, x: -t.x }] : [t]));
    this.nozzles = jets.map((t) => new THREE.Vector3(t.x, t.y, -t.z + 0.1));
    for (const t of jets) {
      dark.push(new THREE.CylinderGeometry(t.r * 1.2, t.r * 1.35, 0.5, 20, 1, true).rotateX(Math.PI / 2).translate(t.x, t.y, -t.z - 0.12));
      const disc = new THREE.Mesh(bin.keep(new THREE.CircleGeometry(t.r * 1.12, 20)), core);
      disc.position.set(t.x, t.y, -t.z + 0.02);
      const jet = new THREE.Mesh(bin.keep(new THREE.CylinderGeometry(0.12, t.r * 1.05, 1, 14, 8, true).rotateX(Math.PI / 2).translate(0, 0, 0.5)), plasma);
      jet.position.set(t.x, t.y, -t.z + 0.05);
      jet.renderOrder = 31;
      this.object.add(disc, jet);
    }
    mesh(hull, lacquer);
    mesh(dark, trim);
    mesh(lines, light);
    if (def.ring) {
      const g = new THREE.TorusGeometry(def.ring.r, def.ring.tube, 10, 56);
      this.ring = new THREE.Mesh(bin.keep(g), lacquer);
      this.ring.position.z = -def.ring.z;
      const inner = new THREE.Mesh(bin.keep(new THREE.TorusGeometry(def.ring.r - def.ring.tube, 0.03, 6, 56)), light);
      this.ring.add(inner);
      this.object.add(this.ring);
    }

    if (options.holo) {
      const canvas = document.createElement("canvas");
      canvas.width = 512;
      canvas.height = 192;
      const texture = bin.keep(new THREE.CanvasTexture(canvas));
      texture.colorSpace = THREE.SRGBColorSpace;
      const panel = new THREE.Mesh(
        bin.keep(new THREE.PlaneGeometry(1.9, 0.72, 12, 1)),
        bin.keep(
          shader(shared, {
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            uniforms: { uMap: { value: texture } },
            // Curved, like something thrown on a sheet of air.
            vertex: "varying vec2 vUv; void main() { vUv = uv; vec3 p = position; p.z += p.x * p.x * .16; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }",
            fragment: "uniform sampler2D uMap; varying vec2 vUv; void main() { vec2 q = vUv; vec3 c = vec3(texture2D(uMap, q + vec2(.0025, 0.)).r, texture2D(uMap, q).g, texture2D(uMap, q - vec2(.0025, 0.)).b); float line = .84 + .16 * sin(q.y * 190. + uTime * 5.); gl_FragColor = vec4(c * line * 1.1, 1.); }",
          }),
        ),
      );
      panel.position.set(0, spine + 0.62, 1.35);
      panel.rotation.x = -0.22;
      panel.renderOrder = 40;
      this.object.add(panel);
      this.holo = { canvas, texture, mesh: panel, was: "" };
    }
  }

  spin(dt: number, speed: number): void {
    if (this.ring) this.ring.rotation.z += dt * (1 + speed * 0.06);
  }

  /** Draws the hologram again, only when a number on it has changed. */
  show(d: Dash, css: { main: string; tier: string; gauge: string }): void {
    if (!this.holo) return;
    const { canvas, texture } = this.holo;
    const now = [Math.round(d.speed), d.place, Math.round(d.charge * 40), d.tier, Math.round(d.gauge * 40), Math.round(d.overdrive * 40), css.main, css.tier].join();
    if (now === this.holo.was) return;
    this.holo.was = now;
    const g = canvas.getContext("2d")!;
    g.clearRect(0, 0, 512, 192);
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    g.fillStyle = css.main;
    g.font = "600 104px Unbounded, sans-serif";
    g.fillText(String(Math.round(d.speed)), 256, 112);
    const bars = (x: number, share: number, on: string, side: number) => {
      for (let i = 0; i < 12; i++) {
        g.globalAlpha = share * 12 > i ? 1 : 0.16;
        g.fillStyle = on;
        g.fillRect(x + side * i * 12 - 4, 116 - i * 7, 8, 14 + i * 7);
      }
      g.globalAlpha = 1;
    };
    bars(104, d.tier >= 4 ? 1 : d.charge, css.tier, -1);
    bars(408, d.overdrive > 0 ? d.overdrive : d.gauge, css.gauge, 1);
    for (let i = 0; i < 4; i++) {
      g.globalAlpha = d.tier > i ? 1 : 0.2;
      g.fillStyle = css.tier;
      g.fillRect(178 + i * 41, 142, 33, 10);
    }
    g.globalAlpha = 1;
    texture.needsUpdate = true;
  }

  set gauge(on: boolean) {
    if (this.holo) this.holo.mesh.visible = on;
  }

  /** A lightweight echo that shares this craft's geometry and materials, without the hologram. */
  makeEcho(): THREE.Group {
    const group = new THREE.Group();
    const copy = (from: THREE.Object3D, into: THREE.Object3D) => {
      for (const child of from.children) {
        if (child === this.holo?.mesh) continue;
        if (child instanceof THREE.Mesh) {
          const clone = new THREE.Mesh(child.geometry, child.material);
          clone.position.copy(child.position);
          clone.quaternion.copy(child.quaternion);
          clone.scale.copy(child.scale);
          clone.renderOrder = child.renderOrder;
          copy(child, clone);
          into.add(clone);
        }
      }
    };
    copy(this.object, group);
    return group;
  }

  dispose(): void {
    this.bin.empty();
  }
}

function bar(a: THREE.Vector3, b: THREE.Vector3, r: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r, a.distanceTo(b), 6, 1);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return g.applyQuaternion(q).translate(...a.clone().add(b).multiplyScalar(0.5).toArray());
}
