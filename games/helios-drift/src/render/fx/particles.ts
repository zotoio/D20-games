import { bloodKernels } from "@demos/blood-wasm";
import * as THREE from "three";

export type Sprite = 0 | 1 | 2 | 3;
export const SPRITE = { glow: 0, smoke: 1, streak: 2, shard: 3 } as const satisfies Record<string, Sprite>;

export interface Puff {
  pos: { x: number; y: number; z: number };
  vel?: { x: number; y: number; z: number };
  /** Metres across, at birth and at death. */
  size: number;
  grow?: number;
  life: number;
  color: THREE.Color;
  /** 0 adds light, 1 covers what is behind. */
  solid?: number;
  alpha?: number;
  sprite?: Sprite;
  drag?: number;
  /** Pull along `down`, m/s². */
  fall?: number;
}

/** Every spark, puff and splinter, in one draw call. The oldest gives way when it is full. */
export class Particles {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** Which way is down for things that fall. */
  readonly down = new THREE.Vector3(0, -1, 0);
  private readonly max: number;
  private next = 0;
  private readonly pos: Float32Array;
  private readonly vel: Float32Array;
  private readonly tint: Float32Array;
  private readonly look: Float32Array;
  /** size, grow, age, life, alpha, drag, fall */
  private readonly data: Float32Array;
  private live = 0;
  private readonly base: [number, number, number, number][] = [];

  /** Positions are kept from here, near the eye, because metres from a planet's core are too coarse for a graphics card. */
  private readonly origin = new THREE.Vector3();

  constructor(max: number, atlas: THREE.Texture) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.tint = new Float32Array(max * 4);
    this.look = new Float32Array(max * 3);
    this.data = new Float32Array(max * 7);
    const g = new THREE.BufferGeometry();
    const attr = (name: string, a: Float32Array, n: number) => g.setAttribute(name, new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage));
    attr("position", this.pos, 3);
    attr("tint", this.tint, 4);
    attr("look", this.look, 3);
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        uniforms: { tAtlas: { value: atlas }, uScale: { value: 600 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        vertexShader: /* glsl */ `
          #include <common>
          #include <logdepthbuf_pars_vertex>
          attribute vec4 tint; attribute vec3 look; uniform float uScale; varying vec4 vTint; varying vec2 vLook;
          void main() {
            vTint = tint; vLook = look.yz;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = look.x > 0.0 ? clamp(look.x * uScale / max(-mv.z, 0.05), 1.0, 600.0) : 0.0;
            // Close to the eye a puff would fill the view.
            vTint *= smoothstep(0.1, 0.7 + look.x * 0.4, -mv.z);
            // Light dims as it grows across the view. At 1.45 it would be as tall as the picture.
            if (tint.a <= 0.0) vTint *= mix(1.0, 0.12, smoothstep(0.25, 1.1, look.x / max(-mv.z, 0.05)));
            #include <logdepthbuf_vertex>
          }`,
        fragmentShader: /* glsl */ `
          #include <common>
          #include <logdepthbuf_pars_fragment>
          uniform sampler2D tAtlas; varying vec4 vTint; varying vec2 vLook;
          void main() {
            #include <logdepthbuf_fragment>
            vec2 p = gl_PointCoord - 0.5;
            float c = cos(vLook.y), s = sin(vLook.y);
            p = mat2(c, -s, s, c) * p + 0.5;
            if (p.x < 0.0 || p.y < 0.0 || p.x > 1.0 || p.y > 1.0) discard;
            vec4 t = texture2D(tAtlas, vec2((p.x * 0.94 + 0.03 + vLook.x) * 0.25, p.y));
            gl_FragColor = vec4(vTint.rgb * t.r * t.a, vTint.a * t.a);
          }`,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 12;
  }

  add(p: Puff): void {
    const i = this.next;
    this.next = (i + 1) % this.max;
    this.pos.set([p.pos.x - this.origin.x, p.pos.y - this.origin.y, p.pos.z - this.origin.z], i * 3);
    this.vel.set([p.vel?.x ?? 0, p.vel?.y ?? 0, p.vel?.z ?? 0], i * 3);
    const a = p.alpha ?? 1;
    this.tint.set([p.color.r * a, p.color.g * a, p.color.b * a, (p.solid ?? 0) * a], i * 4);
    this.look.set([p.size, p.sprite ?? 0, Math.random() * 6.28], i * 3);
    this.data.set([p.size, p.grow ?? p.size, 0, p.life, a, p.drag ?? 0, p.fall ?? 0], i * 7);
    this.base[i] = [p.color.r, p.color.g, p.color.b, p.solid ?? 0];
  }

  update(dt: number, scale: number, eye: THREE.Vector3): void {
    if (this.origin.distanceToSquared(eye) > 4e6) {
      const { origin } = this;
      for (let i = 0; i < this.max; i++) for (const [k, a] of [origin.x - eye.x, origin.y - eye.y, origin.z - eye.z].entries()) this.pos[i * 3 + k]! += a;
      origin.copy(eye);
      this.points.position.copy(eye);
    }
    this.points.material.uniforms.uScale!.value = scale;
    this.live = 0;
    const stepped = bloodKernels()?.stepParticles(dt, this.down.x, this.down.y, this.down.z, this.pos, this.vel, this.look, this.data) ?? false;
    for (let i = 0; i < this.max; i++) {
      const o = i * 7;
      const life = this.data[o + 3]!;
      if (life <= 0) continue;
      if (!stepped) {
        const age = (this.data[o + 2]! += dt);
        if (age >= life) {
          this.data[o + 3] = 0;
          this.look[i * 3] = 0;
          continue;
        }
        const t = age / life;
        const drag = Math.exp(-this.data[o + 5]! * dt);
        const fall = this.data[o + 6]! * dt;
        const d = [this.down.x, this.down.y, this.down.z];
        for (let k = 0; k < 3; k++) {
          const v = (this.vel[i * 3 + k] = this.vel[i * 3 + k]! * drag + d[k]! * fall);
          this.pos[i * 3 + k]! += v * dt;
        }
        this.look[i * 3] = this.data[o]! + (this.data[o + 1]! - this.data[o]!) * Math.sqrt(t);
      }
      this.live++;
      const age = this.data[o + 2]!;
      const t = age / life;
      const a = this.data[o + 4]! * (1 - t) * (1 - t) * Math.min(1, t * 12 + 0.35);
      const b = this.base[i]!;
      for (let k = 0; k < 4; k++) this.tint[i * 4 + k] = b[k]! * a;
    }
    this.points.visible = this.live > 0;
    for (const n of ["position", "tint", "look"]) this.points.geometry.attributes[n]!.needsUpdate = true;
  }

  clear(): void {
    for (let i = 0; i < this.max; i++) this.data[i * 7 + 3] = this.look[i * 3] = 0;
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}
