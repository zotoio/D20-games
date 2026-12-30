import { blankLayer, FRACTAL_GLSL, type FractalLayer, LAYERS, type LayerLook, layersAt, packLayers } from "@demos/fractal";
import * as THREE from "three";
import { Bin, type Frame, type Part, type Shared, shader } from "./kit.ts";

const VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.);
  gl_Position = p.xyww;
}`;

/** Everything on the dome: air, sun, the rings light makes in it, slow veils of colour, and stars. */
const DETAIL = /* glsl */ `
vec3 skyFull(vec3 d) {
  vec3 c = skyBase(d);
  float mu = clamp(dot(d, uSun), -1., 1.);
  float angle = acos(mu);
  float low = mix(smoothstep(-.02, .06, d.y), 1., uSpace);
  c += SUNLIGHT * smoothstep(.046, .04, angle) * 5. * low;
  // Halo and rainbow, at the angles ice and water put them.
  vec3 halo = spectrum((angle - .37) / .075) * exp(-abs(angle - .405) * 14.) * .3;
  float back = 3.14159 - angle;
  vec3 bow = spectrum(1. - (back - .7) / .07) * .16 + spectrum((back - .87) / .1) * .06;
  c += (halo + bow * smoothstep(-.02, .2, d.y + uSpace)) * (.75 + .35 * uMid) * low;

  // Veils: the same noise folded through itself, so that it flows like oil and not like cloud.
  vec2 q = d.xz / (abs(d.y) + .32);
  float t = uTime * .013;
  vec2 w = vec2(fbm2(q * .9 + t), fbm2(q * .9 + 7.3 - t));
  float f = fbm2(q * 1.3 + w * 2.6 + t);
  float line = abs(fract(f * 7. - uTime * .02) - .5) * 2.;
  float veil = smoothstep(.35, .8, f) * smoothstep(.0, .3, abs(d.y) + uSpace * .3);
  c += mix(ACCENT, CONTOUR, w.x) * veil * mix(.16, .2, uSpace) * (.7 + .5 * uBass);
  c += CONTOUR * smoothstep(.12, .0, line) * veil * .13;

  // Stars, more of them where the sky is dark.
  vec3 g = d * 150.;
  vec3 cell = floor(g);
  float h = hash3(cell);
  float star = smoothstep(.42, .0, length(fract(g) - .5 - (vec3(hash3(cell + 3.), hash3(cell + 5.), hash3(cell + 9.)) - .5) * .5));
  float dark = 1. - smoothstep(.02, .3, dot(c, vec3(.3, .5, .2)));
  c += star * step(.985, h) * dark * (.8 + .6 * sin(uTime * 2. + h * 900.)) * mix(vec3(.7, .85, 1.), SUNLIGHT, hash3(cell + 1.)) * 2.4;
  return min(c, vec3(12.));
}`;

/** The dome. It is drawn behind everything, and has no distance. Inside a rift it opens into the fractal zoom. */
export class Sky implements Part {
  readonly object: THREE.Mesh;
  private readonly bin = new Bin();
  private readonly layers: FractalLayer[] = Array.from({ length: LAYERS }, blankLayer);
  private readonly sheetA = Array.from({ length: LAYERS }, () => new THREE.Vector4());
  private readonly sheetB = Array.from({ length: LAYERS }, () => new THREE.Vector4());
  private readonly packA = new Float32Array(LAYERS * 4);
  private readonly packB = new Float32Array(LAYERS * 4);
  private readonly ahead = new THREE.Vector3(0, 0, -1);
  private readonly right = new THREE.Vector3(1, 0, 0);
  private readonly up = new THREE.Vector3(0, 1, 0);

  constructor(shared: Shared) {
    const material = this.bin.keep(
      shader(shared, {
        uniforms: {
          uSheetA: { value: this.sheetA },
          uSheetB: { value: this.sheetB },
          uAhead: { value: this.ahead },
          uRight: { value: this.right },
          uUp: { value: this.up },
        },
        vertex: VERTEX,
        fragment: /* glsl */ `
varying vec3 vDir;
uniform vec3 uAhead, uRight, uUp;
${DETAIL}
${FRACTAL_GLSL}
vec3 skyFractal(vec3 d) {
  float fw = dot(d, uAhead);
  vec2 fp = vec2(dot(d, uRight), dot(d, uUp)) / max(fw + 1.05, .25);
  vec3 fz = fractalZoom(fp * .9);
  vec3 tint = mix(mix(CONTOUR, ACCENT, fz.z), spectrum(fract(fz.z + .12)), .38);
  vec3 base = mix(ZENITH * .45, tint * .58, fz.x) + mix(RAIL, SUNLIGHT, fz.z) * fz.y * (.32 + .18 * uPulse);
  // Subtle depth cue towards the vanishing point, bounded so it never flashes or washes out the road.
  float ring = smoothstep(1.2, .12, length(fp)) * .12 * (1. + .35 * uBass);
  return min(base + HORIZON * ring, vec3(.72));
}
void main() {
  vec3 d = normalize(vDir);
  if (uTear.z <= .001) {
    gl_FragColor = vec4(skyFull(d), 1.);
    return;
  }
  float e = tearEdge(gl_FragCoord.xy / max(uView, vec2(1.)));
  vec3 outC = e > -.05 ? skyFull(d) : vec3(0.);
  vec3 inC = e < .05 ? skyFractal(d) : vec3(0.);
  float inside = 1. - smoothstep(-.035, .035, e);
  float rim = smoothstep(.045, .0, abs(e)) * step(uTear.z, 1.8) * (1. + .4 * uPulse);
  gl_FragColor = vec4(mix(outC, inC, inside) + mix(CONTOUR, ACCENT, .5) * rim * 1.1, 1.);
}`,
        side: THREE.BackSide,
        depthWrite: false,
        depthFunc: THREE.LessEqualDepth,
      }),
    );
    this.object = new THREE.Mesh(this.bin.keep(new THREE.IcosahedronGeometry(1, 5)), material);
    this.object.frustumCulled = false;
    this.object.renderOrder = 10;
  }

  /** Updates the fractal sheets and heading for one frame of a rift. Zero allocations. */
  setZoom(seed: number, depth: number, ahead: THREE.Vector3, right: THREE.Vector3, up: THREE.Vector3, look?: (generation: number) => LayerLook): void {
    this.ahead.copy(ahead);
    this.right.copy(right);
    this.up.copy(up);
    layersAt(seed, depth, look, this.layers);
    packLayers(this.layers, this.packA, this.packB);
    for (let i = 0; i < LAYERS; i++) {
      const o = i * 4;
      this.sheetA[i]!.set(this.packA[o]!, this.packA[o + 1]!, this.packA[o + 2]!, this.packA[o + 3]!);
      this.sheetB[i]!.set(this.packB[o]!, this.packB[o + 1]!, this.packB[o + 2]!, this.packB[o + 3]!);
    }
  }

  dispose(): void {
    this.bin.empty();
  }
}

/** Seconds between two bakes of the reflections. */
const EVERY = 0.9;

/**
 * What shiny things reflect: the sky as it is now, blurred for each roughness (PMREM). It is baked again
 * while the zones blend, so chrome turns with the light.
 */
export class Reflections {
  private readonly pmrem: THREE.PMREMGenerator;
  private readonly scene = new THREE.Scene();
  private readonly bin = new Bin();
  private readonly onto: THREE.Scene;
  private map: THREE.WebGLRenderTarget | null = null;
  private left = 0;

  private interval: number;
  private size: number;
  private lite = false;

  constructor(renderer: THREE.WebGLRenderer, shared: Shared, onto: THREE.Scene, lite = false) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.onto = onto;
    this.interval = EVERY;
    this.size = 128;
    this.setLite(lite);
    const dome = new THREE.Mesh(
      this.bin.keep(new THREE.IcosahedronGeometry(10, 3)),
      this.bin.keep(
        shader(shared, {
          side: THREE.BackSide,
          vertex: "varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
          // Below the horizon there is ground, and two strips of light stand in for the rails.
          fragment: `varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  vec3 c = skyBase(d) + SUNLIGHT * smoothstep(.93, .99, dot(d, uSun)) * 3.;
  c = mix(c, GROUND * .5 + ACCENT * .06, smoothstep(.02, -.25, d.y) * (1. - uSpace));
  c += RAIL * smoothstep(.05, .0, abs(d.y + .16)) * 1.1;
  c += ACCENT * smoothstep(.09, .0, abs(d.y - .55)) * .35;
  gl_FragColor = vec4(min(c, vec3(8.)), 1.);
}`,
        }),
      ),
    );
    this.scene.add(dome);
  }

  /** Live Mobile/Low uses a smaller bake and a slower refresh; High/Ultra restore the full map. */
  setLite(on: boolean): void {
    if (this.lite === on && this.size === (on ? 64 : 128)) return;
    this.lite = on;
    this.interval = on ? 3.2 : EVERY;
    this.size = on ? 64 : 128;
    this.left = 0;
  }

  get bakeSize(): number {
    return this.size;
  }

  get refreshInterval(): number {
    return this.interval;
  }

  update({ dt, levels }: Frame): void {
    this.onto.environmentIntensity = levels.reflections;
    this.left -= dt;
    if (this.left <= 0) this.bake();
  }

  bake(): void {
    this.left = this.interval;
    const next = this.pmrem.fromScene(this.scene, 0, 0.1, 40, { size: this.size });
    this.map?.dispose();
    this.map = next;
    this.onto.environment = next.texture;
  }

  dispose(): void {
    this.onto.environment = null;
    this.map?.dispose();
    this.pmrem.dispose();
    this.bin.empty();
  }
}
