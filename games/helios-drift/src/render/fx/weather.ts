import * as THREE from "three";
import type { BiomeDef } from "../../content/biomes/index.ts";

/** How each kind of weather moves and looks. Sizes in metres, speeds in m/s. */
const KINDS: Readonly<Record<BiomeDef["weather"]["kind"], { fall: number; drift: number; size: number; swirl: number; glow: number; ember: number }>> = {
  none: { fall: 0, drift: 0, size: 0, swirl: 0, glow: 0, ember: 0 },
  ash: { fall: 0.65, drift: 1.8, size: 0.038, swirl: 0.95, glow: 0, ember: 1 },
  snow: { fall: 2, drift: 5, size: 0.034, swirl: 0.72, glow: 0.16, ember: 0 },
  spores: { fall: -0.14, drift: 0.45, size: 0.036, swirl: 1.6, glow: 1.85, ember: 0 },
  dust: { fall: 0.2, drift: 13, size: 0.046, swirl: 0.65, glow: 0, ember: 0 },
  mist: { fall: 0.1, drift: 1, size: 0.4, swirl: 0.4, glow: 0, ember: 0 },
};
/** Specks that show how fast a ship is moving where there is nothing else to pass. */
const MOTES: typeof KINDS.none = { fall: 0, drift: 0, size: 0.14, swirl: 0, glow: 0.45, ember: 0 };

/** Whatever is in the air, in a box that follows the eye and wraps round. */
export class Weather {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly kind: (typeof KINDS)[keyof typeof KINDS];
  private readonly amount: number;
  private readonly wind = new THREE.Vector3();

  /** Nothing is drawn closer than this, so it stays out of a cockpit. */
  near = 0.4;
  private readonly box: number;

  /** Pass null for open space. */
  constructor(biome: BiomeDef | null, count: number) {
    this.kind = biome ? KINDS[biome.weather.kind] : MOTES;
    this.amount = biome?.weather.amount ?? 0.5;
    const box = (this.box = biome ? 26 : 260);
    const n = Math.round(count * this.amount * 2);
    const p = new Float32Array(n * 3);
    for (let i = 0; i < p.length; i++) p[i] = Math.random() * box;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        uniforms: { uShift: { value: new THREE.Vector3() }, uTime: { value: 0 }, uScale: { value: 600 }, uColor: { value: new THREE.Color(biome?.weather.color ?? 0x9aa8b8) }, uLight: { value: 1 }, uFade: { value: 1 }, uNear: { value: 0.4 }, uKind: { value: new THREE.Vector4(this.kind.size, this.kind.swirl, this.kind.glow, this.kind.ember) } },
        transparent: true,
        depthWrite: false,
        vertexShader: /* glsl */ `
          #include <common>
          #include <logdepthbuf_pars_vertex>
          uniform vec3 uShift; uniform float uTime; uniform float uScale; uniform float uNear; uniform vec4 uKind; varying float vA; varying float vSeed;
          void main() {
            vSeed = fract(position.x * 13.7 + position.y * 7.3 + position.z * 3.1);
            vec3 p = position + uShift;
            p += vec3(sin(uTime * 0.7 + position.y), sin(uTime * 0.5 + position.z), cos(uTime * 0.6 + position.x)) * uKind.y;
            p = mod(p, ${box.toFixed(1)}) - ${(box / 2).toFixed(1)};
            vA = smoothstep(${(box / 2).toFixed(1)}, ${(box / 4).toFixed(1)}, length(p)) * smoothstep(uNear, uNear + 1.0, length(p));
            vec4 mvPosition = vec4(mat3(viewMatrix) * p, 1.0);
            gl_Position = projectionMatrix * mvPosition;
            gl_PointSize = uKind.x * uScale / max(0.2, -mvPosition.z) * (0.55 + fract(position.x * 7.0) * 0.9);
            #include <logdepthbuf_vertex>
          }`,
        fragmentShader: /* glsl */ `
          #include <common>
          #include <logdepthbuf_pars_fragment>
          uniform vec3 uColor; uniform float uLight; uniform float uFade; uniform vec4 uKind; uniform float uTime; varying float vA; varying float vSeed;
          void main() {
            #include <logdepthbuf_fragment>
            float r = length(gl_PointCoord - 0.5);
            float a = smoothstep(0.5, 0.06, r);
            float ember = uKind.w * step(0.74, vSeed);
            float pulse = 0.72 + 0.28 * sin(uTime * 3.8 + vSeed * 42.0);
            vec3 baseCol = mix(uColor * (uLight + uKind.z * pulse), vec3(1.0, 0.48, 0.12) * (1.8 + 1.1 * pulse), ember);
            gl_FragColor = vec4(baseCol, a * vA * uFade * 0.82);
          }`,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
  }

  /** `carry` is how far the eye moved, which the air does not. `level` thins it with height. */
  update(dt: number, time: number, eye: THREE.Vector3, up: THREE.Vector3, east: THREE.Vector3, gust: number, level: number, light: number, scale: number): void {
    const u = this.points.material.uniforms;
    this.wind.addScaledVector(up, -this.kind.fall * dt).addScaledVector(east, (this.kind.drift + gust * 0.8) * dt);
    const s = u.uShift!.value as THREE.Vector3;
    s.copy(this.wind).sub(eye);
    const { box } = this;
    for (const k of ["x", "y", "z"] as const) s[k] = ((s[k] % box) + box) % box;
    u.uTime!.value = time;
    u.uScale!.value = scale;
    u.uLight!.value = light;
    u.uFade!.value = level;
    u.uNear!.value = this.near;
    this.points.visible = this.amount > 0 && level > 0.02;
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}
