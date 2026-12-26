import * as THREE from "three";
import { Bin, type Frame, type Part, type Shared, shader } from "../kit.ts";

const BOX = 130;
const MOTES = 2600;
const LINES = 220;

/** Stardust and spores: motes in a box that travels with the camera and wraps round, so there are always some near. They swell on the beat. */
export class Stardust implements Part {
  readonly object: THREE.Points;
  private readonly bin = new Bin();
  private readonly size = { value: 1 };

  constructor(shared: Shared) {
    const g = this.bin.keep(new THREE.BufferGeometry());
    // The golden ratio spreads them evenly without a random number.
    const p = new Float32Array(MOTES * 3).map((_, i) => ((Math.floor(i / 3) * [0.7548777, 0.5698403, 0.3819661][i % 3]!) % 1) * BOX);
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    this.object = new THREE.Points(
      g,
      this.bin.keep(
        shader(shared, {
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          uniforms: { uSize: this.size },
          vertex: /* glsl */ `
uniform float uSize; varying vec3 vC;
void main() {
  float id = hash3(position);
  vec3 p = position + vec3(sin(uTime * .5 + id * 40.), uTime * (.3 + id * .8), cos(uTime * .4 + id * 70.)) * 1.6;
  p = mod(p - cameraPosition, ${BOX.toFixed(1)}) - ${(BOX / 2).toFixed(1)};
  vec4 v = viewMatrix * vec4(p + cameraPosition, 1.);
  float d = -v.z;
  float band = bandAt(floor(id * 16.));
  float near = smoothstep(2.5, 9., d) * smoothstep(${(BOX / 2).toFixed(1)}, 25., length(p));
  vC = mix(mix(CONTOUR, FLORA, step(.4, id)), SUNLIGHT, step(.75, id)) * (.4 + 1.2 * band + .5 * uPulse) * near;
  gl_PointSize = min(14., (id * .9 + .5) * (1. + .6 * uPulse) * uSize / max(d, 1.));
  gl_Position = projectionMatrix * v;
}`,
          fragment: "varying vec3 vC; void main() { float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC * (smoothstep(1., .0, r) * .5 + smoothstep(.4, .0, r)), 1.); }",
        }),
      ),
    );
    this.object.frustumCulled = false;
    this.object.renderOrder = 33;
  }

  /** Points are sized in pixels, so they need the height of the picture. */
  set height(pixels: number) {
    this.size.value = pixels * 0.16;
  }

  update({ levels }: Frame): void {
    this.object.geometry.setDrawRange(0, Math.round(MOTES * levels.particles));
  }

  dispose(): void {
    this.bin.empty();
  }
}

/** Speed lines: streaks in a tube round the way we are going, never in the middle of the view. */
export class SpeedLines implements Part {
  readonly object: THREE.InstancedMesh;
  private readonly bin = new Bin();
  private readonly push = { value: 0 };
  private readonly run = { value: 0 };
  /** 0 to 1, set by the view from the speed. */
  amount = 0;
  speed = 0;

  constructor(shared: Shared) {
    const g = this.bin.keep(new THREE.PlaneGeometry(1, 1));
    this.object = this.bin.keep(
      new THREE.InstancedMesh(
        g,
        this.bin.keep(
          shader(shared, {
            transparent: true,
            depthWrite: false,
            depthTest: false,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            uniforms: { uPush: this.push, uRun: this.run },
            vertex: /* glsl */ `
uniform float uPush, uRun; varying vec2 vUv; varying vec3 vC;
void main() {
  float id = float(gl_InstanceID);
  float a = hash1(id) * 6.28318, r = 6. + 11. * hash1(id + 3.);
  float z = mod(hash1(id + 7.) * 130. + uRun * (.7 + .6 * hash1(id + 5.)), 130.) - 125.;
  float reach = 3. + 16. * uPush;
  vec3 c = vec3(cos(a) * r, sin(a) * r * .8, z);
  vec2 t = vec2(-sin(a), cos(a));
  vec3 p = c + vec3(t * position.x * .045, position.y * reach);
  vUv = uv; vC = mix(CONTOUR, mix(RAIL, SUNLIGHT, hash1(id + 9.)), hash1(id + 2.)) * smoothstep(-125., -70., z) * smoothstep(-2., -14., z);
  gl_Position = projectionMatrix * vec4(p, 1.);
}`,
            fragment: "uniform float uPush; varying vec2 vUv; varying vec3 vC; void main() { float k = smoothstep(0., .8, vUv.y) * smoothstep(1., .9, vUv.y) * smoothstep(.5, .1, abs(vUv.x - .5)); gl_FragColor = vec4(vC * k * uPush * 1.1, 1.); }",
          }),
        ),
        LINES,
      ),
    );
    this.object.frustumCulled = false;
    this.object.renderOrder = 45;
  }

  update({ dt, levels }: Frame): void {
    this.push.value = this.amount * levels.speedLines;
    this.run.value = (this.run.value + this.speed * dt * 1.6) % 13000;
    this.object.visible = this.push.value > 0.02;
  }

  dispose(): void {
    this.bin.empty();
  }
}

const WAVES = 12;

/** Shockwaves: rings that open out from a boost, a landing or something breaking. */
export class Shocks implements Part {
  readonly object: THREE.InstancedMesh;
  /** How bright the rings are, 0 to 1. */
  readonly strength = { value: 1 };
  private readonly bin = new Bin();
  private readonly start: THREE.InstancedBufferAttribute;
  private readonly tint: THREE.InstancedBufferAttribute;
  private next = 0;
  private time = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();

  constructor(shared: Shared) {
    const g = this.bin.keep(new THREE.PlaneGeometry(2, 2));
    this.start = new THREE.InstancedBufferAttribute(new Float32Array(WAVES * 2).fill(-100), 2);
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(WAVES * 3), 3);
    g.setAttribute("aStart", this.start);
    g.setAttribute("aTint", this.tint);
    this.object = this.bin.keep(
      new THREE.InstancedMesh(
        g,
        this.bin.keep(
          shader(shared, {
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            uniforms: { uStrength: this.strength },
            vertex: /* glsl */ `
attribute vec2 aStart; attribute vec3 aTint; varying vec2 vAt; varying float vK; varying vec3 vC;
void main() {
  vK = clamp((uTime - aStart.x) / .7, 0., 1.);
  float size = aStart.y * (1. - pow(max(1e-4, 1. - vK), 3.)) * step(vK, .999);
  vAt = position.xy; vC = aTint;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position.xy * size, 0., 1.);
}`,
            fragment: /* glsl */ `
uniform float uStrength; varying vec2 vAt; varying float vK; varying vec3 vC;
void main() {
  if (vK >= .999) discard;
  float r = length(vAt);
  float w = .02 + .13 * (1. - vK);
  float ring = smoothstep(w, 0., abs(r - .85));
  vec3 split = vec3(smoothstep(w, 0., abs(r - .88)), ring, smoothstep(w, 0., abs(r - .82)));
  gl_FragColor = vec4(mix(vC * ring, split * .7, .4) * pow(max(1e-4, 1. - vK), 1.5) * 1.35 * uStrength, 1.);
}`,
          }),
        ),
        WAVES,
      ),
    );
    this.object.frustumCulled = false;
    this.object.renderOrder = 35;
  }

  /** Opens a ring round `axis`, up to `size` metres. */
  open(at: THREE.Vector3, axis: THREE.Vector3, size: number, colour: THREE.Color): void {
    const i = this.next++ % WAVES;
    this.q.setFromUnitVectors(FACE, axis);
    this.object.setMatrixAt(i, this.m.makeRotationFromQuaternion(this.q).setPosition(at));
    this.object.instanceMatrix.needsUpdate = true;
    this.start.setXY(i, this.time, size).needsUpdate = true;
    this.tint.setXYZ(i, colour.r, colour.g, colour.b).needsUpdate = true;
  }

  update({ time }: Frame): void {
    this.time = time;
  }

  dispose(): void {
    this.bin.empty();
  }
}
const FACE = new THREE.Vector3(0, 0, 1);
