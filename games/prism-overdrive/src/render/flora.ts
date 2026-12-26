import * as THREE from "three";
import type { Plant } from "../world/scatter.ts";
import { Bin, crowd, type Frame, type Item, type Part, type Shared, shader } from "./kit.ts";

/** Presets for ez-tree, with what we change so that they read as something that grows under this sky. */
const FORMS = [
  { preset: "Aspen Medium", height: 15, seed: 41, leaf: 1.5, count: 9 },
  { preset: "Oak Medium", height: 13, seed: 77, leaf: 1.7, count: 7 },
  { preset: "Bush 1", height: 5.5, seed: 19, leaf: 1.2, count: 8 },
] as const;

const SWAY = /* glsl */ `
vec3 sway(vec3 p, vec3 root, float bend) {
  float t = uTime;
  float gust = noise2(root.xz * .02 + t * vec2(.35, .2));
  vec2 push = vec2(sin(t * 1.3 + root.x * .1 + p.y * .2), cos(t * 1.1 + root.z * .1 + p.x * .3));
  p.xz += (push * .35 + vec2(1., .4) * (gust * 1.6 - .5) + push.yx * uBass * .6) * bend;
  return p;
}`;

/**
 * Trees that make their own light. ez-tree grows three of them from fixed seeds, and all the trees in the
 * world are copies. Its bundle is large, so it is fetched when the first world with trees is built.
 */
export class Trees implements Part {
  readonly object = new THREE.Group();
  private readonly bin = new Bin();
  private gone = false;
  readonly ready: Promise<void>;

  constructor(plants: readonly Plant[], shared: Shared) {
    this.object.name = "trees";
    this.ready = plants.length ? this.grow(plants, shared) : Promise.resolve();
  }

  private async grow(plants: readonly Plant[], shared: Shared): Promise<void> {
    const { Tree } = await import("@dgreenheck/ez-tree");
    if (this.gone) return;
    const { bin } = this;
    const bark = bin.keep(
      shader(shared, {
        vertex: `${SWAY}
attribute vec4 aExtra; varying vec3 vP, vN; varying vec4 vExtra; varying float vHigh;
void main() {
  vec3 p = position; vHigh = p.y / aExtra.w;
  p = sway(p, instanceMatrix[3].xyz, vHigh * vHigh);
  vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.);
  vP = w.xyz; vN = normalize(mat3(instanceMatrix) * normal); vExtra = aExtra;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
        fragment: `
varying vec3 vP, vN; varying vec4 vExtra; varying float vHigh;
void main() {
  vec3 to = vP - cameraPosition; float dist = length(to); vec3 d = to / dist;
  float facing = clamp(-dot(normalize(vN), d), 0., 1.);
  vec3 c = mix(ZENITH, GROUND, .4) * (.25 + max(dot(vN, uSun), 0.) * .7);
  // Sap: light that climbs from the root with the bass.
  float vein = smoothstep(.55, .9, noise3(vP * vec3(2.2, .6, 2.2)));
  float rise = smoothstep(.25, .0, abs(fract(vHigh * .8 - uTime * .22 + vExtra.x) - .5));
  c += mix(FLORA, CONTOUR, vExtra.x) * (vein * (.18 + rise * (.4 + .9 * uBass)) + pow(1. - facing, 3.) * .3);
  gl_FragColor = vec4(hazed(c, d, dist), 1.);
}`,
      }),
    );
    for (const [form, def] of FORMS.entries()) {
      const mine = plants.filter((p) => p.form === form);
      if (!mine.length) continue;
      const tree = new Tree();
      tree.loadPreset(def.preset);
      const o = tree.options;
      o.seed = def.seed;
      o.leaves.count = def.count;
      o.leaves.size *= def.leaf;
      for (const level of Object.keys(o.branch.sections)) {
        const k = level as unknown as 0;
        o.branch.sections[k] = Math.min(o.branch.sections[k], 6);
        o.branch.segments[k] = Math.min(o.branch.segments[k], 4);
      }
      tree.generate();
      const parts = [tree.branchesMesh, tree.leavesMesh] as unknown as THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhongMaterial>[];
      const branches = bin.keep(parts[0]!.geometry.clone());
      const leaves = bin.keep(parts[1]!.geometry.clone());
      const image = parts[1]!.material.map;
      const map = image ? bin.keep(image.clone()) : null;
      branches.computeBoundingBox();
      const tall = branches.boundingBox!.max.y || 1;
      for (const m of parts) {
        m.geometry.dispose();
        m.material.map?.dispose();
        m.material.dispose();
      }
      const leaf = bin.keep(
        shader(shared, {
          side: THREE.DoubleSide,
          uniforms: { uMap: { value: map } },
          vertex: `${SWAY}
attribute vec4 aExtra; varying vec3 vP, vN; varying vec4 vExtra; varying vec2 vUv; varying float vId;
void main() {
  vec3 p = position; float h = p.y / aExtra.w;
  p = sway(p, instanceMatrix[3].xyz, h * h + .1);
  p += normal * .12 * sin(uTime * 4. + position.x * 3. + position.z * 5.) * (.4 + uHigh);
  vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.);
  vP = w.xyz; vN = normalize(mat3(instanceMatrix) * normal); vExtra = aExtra; vUv = uv;
  vId = hash2(floor(position.xz * 1.5) + floor(position.y));
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
          fragment: `
uniform sampler2D uMap;
varying vec3 vP, vN; varying vec4 vExtra; varying vec2 vUv; varying float vId;
void main() {
  vec4 t = texture2D(uMap, vUv);
  if (t.a < .45) discard;
  vec3 to = vP - cameraPosition; float dist = length(to); vec3 d = to / dist;
  float shade = dot(t.rgb, vec3(.35, .55, .1)) * 1.6 + .25;
  vec3 hue = mix(FLORA, mix(ACCENT, CONTOUR, vExtra.y), smoothstep(.55, 1., vId + vExtra.x * .35));
  float sun = max(dot(vN, uSun), 0.) + max(-dot(vN, uSun), 0.) * .6;
  // Lit from behind as well as from within.
  vec3 c = hue * shade * (.16 + sun * .8 * SUNLIGHT + .3 * pow(max(dot(d, uSun), 0.), 4.) * SUNLIGHT);
  c += hue * shade * (.22 + .5 * bandAt(floor(vId * 16.)) + .25 * uPulse);
  gl_FragColor = vec4(hazed(c, d, dist), 1.);
}`,
        }),
      );
      const items = mine.map((p): Item => {
        const size = (p.size * def.height) / tall;
        return { matrix: new THREE.Matrix4().makeRotationY(p.spin).scale(new THREE.Vector3(size, size, size)).setPosition(...p.p), extra: [p.tint, (p.tint * 7.3) % 1, 0, tall] };
      });
      this.object.add(crowd(items, branches, bark, bin, 300, 3), crowd(items, leaves, leaf, bin, 300, 3));
    }
  }

  update({ levels }: Frame): void {
    this.object.visible = levels.foliage > 0.02;
  }

  dispose(): void {
    this.gone = true;
    this.bin.empty();
  }
}

/** Neon grass and reeds. One blade is seven points, and the wind, the bass and passing craft bend it in the vertex shader. */
export class Reeds implements Part {
  readonly object = new THREE.Group();
  private readonly bin = new Bin();
  private readonly fields: { mesh: THREE.InstancedMesh; full: number }[] = [];
  /** Where the player's craft is, so that blades can lean away from it. */
  readonly gust = new THREE.Vector4(0, -999, 0, 0);
  private amount = -1;

  constructor(reeds: Float32Array, shared: Shared) {
    const { bin } = this;
    this.object.name = "reeds";
    const blade = bin.keep(new THREE.BufferGeometry());
    blade.setAttribute("position", new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -0.8, 0.35, 0, 0.8, 0.35, 0, -0.5, 0.7, 0, 0.5, 0.7, 0, 0, 1, 0], 3));
    blade.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6]);
    const material = bin.keep(
      shader(shared, {
        side: THREE.DoubleSide,
        uniforms: { uGust: { value: this.gust } },
        vertex: /* glsl */ `
uniform vec4 uGust;
attribute vec4 aExtra; varying vec3 vP; varying float vK, vTint, vBand;
void main() {
  float k = position.y; vK = k; vTint = aExtra.x; vBand = floor(aExtra.y * 16.);
  vec3 root = instanceMatrix[3].xyz;
  float dist = length(root - cameraPosition);
  vec3 up = normalize(instanceMatrix[1].xyz);
  float high = length(instanceMatrix[1].xyz) * (1. + .5 * bandAt(vBand) + .15 * uPulse);
  vec3 side = normalize(instanceMatrix[0].xyz);
  // Wider when far away, so that a blade is never thinner than a pixel.
  vec3 p = root + side * position.x * (.045 + dist * .0011) + up * k * high;
  float t = uTime;
  float wave = noise2(root.xz * .045 - t * vec2(.9, .55));
  vec3 lean = vec3(1., 0., .5) * (wave * 1.5 - .35) + vec3(sin(t * 2.3 + root.x), 0., cos(t * 2. + root.z)) * .16;
  lean += vec3(sin(root.x * .3 + t * 6.), 0., cos(root.z * .3 + t * 6.)) * uBass * .22;
  vec3 away = root - uGust.xyz;
  lean += normalize(away + vec3(.001)) * uGust.w * exp(-dot(away, away) * .006) * 2.4;
  p += lean * k * k * high * .5;
  vP = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`,
        fragment: /* glsl */ `
varying vec3 vP; varying float vK, vTint, vBand;
void main() {
  vec3 to = vP - cameraPosition; float dist = length(to); vec3 d = to / dist;
  vec3 tip = mix(FLORA, mix(CONTOUR, ACCENT, step(.8, vTint)), smoothstep(.45, .9, vTint));
  vec3 c = mix(GROUND * .3, tip * .5, smoothstep(0., .7, vK));
  c *= .7 + .5 * SUNLIGHT * (.4 + pow(max(dot(d, uSun), 0.), 3.));
  c += tip * pow(vK, 3.) * (.45 + 1.1 * bandAt(vBand) + .35 * uPulse);
  gl_FragColor = vec4(hazed(c, d, dist), 1.);
}`,
      }),
    );
    const up = new THREE.Vector3();
    const side = new THREE.Vector3();
    const front = new THREE.Vector3();
    const items: Item[] = [];
    for (let i = 0; i < reeds.length; i += 8) {
      up.set(reeds[i + 3]!, reeds[i + 4]!, reeds[i + 5]!);
      const spin = reeds[i + 7]! * 700 + i;
      side.set(Math.cos(spin), 0, Math.sin(spin)).addScaledVector(up, -side.dot(up)).normalize();
      front.crossVectors(side, up);
      const m = new THREE.Matrix4().makeBasis(side, up.multiplyScalar(reeds[i + 6]!), front).setPosition(reeds[i]!, reeds[i + 1]!, reeds[i + 2]!);
      items.push({ matrix: m, extra: [reeds[i + 7]!, (spin * 0.618) % 1, 0, 0] });
    }
    this.object = crowd(items, blade, material, bin, 170, 3);
    this.object.name = "reeds";
    for (const mesh of this.object.children as THREE.InstancedMesh[]) this.fields.push({ mesh, full: mesh.count });
  }

  update({ levels }: Frame): void {
    if (levels.foliage === this.amount) return;
    this.amount = levels.foliage;
    for (const f of this.fields) {
      f.mesh.count = Math.round(f.full * this.amount);
      f.mesh.visible = f.mesh.count > 0;
    }
  }

  dispose(): void {
    this.bin.empty();
  }
}
