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

/** The dome. It is drawn behind everything, and has no distance. */
export class Sky implements Part {
  readonly object: THREE.Mesh;
  private readonly bin = new Bin();

  constructor(shared: Shared) {
    const material = this.bin.keep(shader(shared, { vertex: VERTEX, fragment: `varying vec3 vDir;\n${DETAIL}\nvoid main() { gl_FragColor = vec4(skyFull(normalize(vDir)), 1.); }`, side: THREE.BackSide, depthWrite: false, depthFunc: THREE.LessEqualDepth }));
    this.object = new THREE.Mesh(this.bin.keep(new THREE.IcosahedronGeometry(1, 5)), material);
    this.object.frustumCulled = false;
    this.object.renderOrder = 10;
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

  constructor(renderer: THREE.WebGLRenderer, shared: Shared, onto: THREE.Scene) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.onto = onto;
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

  update({ dt, levels }: Frame): void {
    this.onto.environmentIntensity = levels.reflections;
    this.left -= dt;
    if (this.left <= 0) this.bake();
  }

  bake(): void {
    this.left = EVERY;
    const next = this.pmrem.fromScene(this.scene, 0, 0.1, 40, { size: 128 });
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
