import * as THREE from "three";
import type { Ground } from "../world/ground.ts";
import { Bin, type Frame, type Part, type Shared, shader } from "./kit.ts";

/** Direction, length in metres, steepness, speed. */
const WAVES = [
  [1, 0.3, 74, 0.13],
  [0.4, 1, 47, 0.14],
  [-0.7, 0.6, 29, 0.13],
  [0.9, -0.5, 17, 0.12],
  [-0.2, -1, 9.5, 0.1],
] as const;

/** Sheet for the sea: fine rings round the camera, coarse ones out to the haze. */
function rings(): THREE.BufferGeometry {
  const [around, out] = [160, 96];
  const p: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= out; j++) {
    const r = 2 + 2600 * (j / out) ** 3.1;
    for (let i = 0; i < around; i++) {
      const a = ((i + (j % 2) * 0.5) / around) * Math.PI * 2;
      p.push(Math.cos(a) * r, 0, Math.sin(a) * r);
      if (j < out) {
        const [a0, a1] = [j * around + i, j * around + ((i + 1) % around)];
        const [b0, b1] = [a0 + around, a1 + around];
        if (j % 2) index.push(a0, a1, b1, a0, b1, b0);
        else index.push(a0, b1, b0, a0, a1, b1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  g.setIndex(index);
  return g;
}

/**
 * A sea of mercury and oil. The surface is a sum of Gerstner waves, and it mirrors the same sky the
 * dome shows. Fresnel decides how much is mirror, and the film on top splits what is left into colours.
 */
export class Water implements Part {
  readonly object: THREE.Mesh;
  private readonly bin = new Bin();
  private readonly waves = { value: 1 };
  private readonly at = { value: new THREE.Vector2() };

  constructor(ground: Ground, shared: Shared, level: number) {
    const side = ground.cells + 1;
    const half = new Uint16Array(side * side);
    for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(level - ground.heights[i]!);
    const depth = this.bin.keep(new THREE.DataTexture(half, side, side, THREE.RedFormat, THREE.HalfFloatType));
    depth.minFilter = depth.magFilter = THREE.LinearFilter;
    depth.needsUpdate = true;
    this.object = new THREE.Mesh(
      this.bin.keep(rings()),
      this.bin.keep(
        shader(shared, {
          uniforms: { uWaves: this.waves, uAt: this.at, uDepth: { value: depth }, uMap: { value: new THREE.Vector4(ground.cx, ground.cz, ground.size, level) } },
          vertex: /* glsl */ `
uniform float uWaves;
uniform vec2 uAt;
uniform vec4 uMap;
uniform sampler2D uDepth;
varying vec3 vP, vN;
varying float vDepth, vCrest;
void wave(vec2 dir, float len, float steep, float fade, vec2 q, inout vec3 p, inout vec3 dx, inout vec3 dz) {
  float k = 6.28318 / len;
  vec2 d = normalize(dir);
  float f = k * dot(d, q) - sqrt(9.8 * k) * uTime * .55;
  float s = steep * fade, a = s / k;
  p += vec3(d.x * a * cos(f), a * sin(f), d.y * a * cos(f));
  dx += vec3(-d.x * d.x * s * sin(f), d.x * s * cos(f), -d.x * d.y * s * sin(f));
  dz += vec3(-d.x * d.y * s * sin(f), d.y * s * cos(f), -d.y * d.y * s * sin(f));
}
void main() {
  vec2 q = position.xz + uAt;
  vec2 uv = (q - uMap.xy) / uMap.z + .5;
  float inside = step(abs(uv.x - .5), .5) * step(abs(uv.y - .5), .5);
  vDepth = mix(30., texture2D(uDepth, uv).r, inside);
  float r = length(position.xz);
  float calm = smoothstep(-.5, 6., vDepth) * uWaves * (1. + .35 * uBass);
  vec3 p = vec3(q.x, uMap.w, q.y), dx = vec3(1., 0., 0.), dz = vec3(0., 0., 1.);
${WAVES.map(([x, z, len, steep]) => `  wave(vec2(${x.toFixed(2)}, ${z.toFixed(2)}), ${len.toFixed(1)}, ${steep.toFixed(3)}, calm * (1. - smoothstep(${(len * 12).toFixed(1)}, ${(len * 26).toFixed(1)}, r)), q, p, dx, dz);`).join("\n")}
  vP = p; vN = normalize(cross(dz, dx)); vCrest = p.y - uMap.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`,
          fragment: /* glsl */ `
uniform float uWaves;
varying vec3 vP, vN;
varying float vDepth, vCrest;
void main() {
  if (vDepth < -2.) discard;
  vec3 to = cameraPosition - vP;
  float dist = length(to);
  vec3 eye = to / dist;
  float near = exp(-dist * .012);
  // Small ripples, as slopes.
  vec2 q = vP.xz * .55;
  float t = uTime * .6;
  float e = .12;
  float r0 = fbm2(q + vec2(t, -t * .6));
  vec2 slope = vec2(fbm2(q + vec2(t + e, -t * .6)) - r0, fbm2(q + vec2(t, -t * .6 + e)) - r0) / e;
  vec3 n = normalize(vN - vec3(slope.x, 0., slope.y) * (.05 + .26 * near) * uWaves);
  float facing = clamp(dot(n, eye), 0., 1.);
  float fresnel = .06 + .94 * pow(1. - facing, 5.);
  vec3 bounce = reflect(-eye, n);
  bounce.y = abs(bounce.y);
  vec3 mirror = skyBase(bounce);
  mirror += SUNLIGHT * pow(max(dot(bounce, uSun), 0.), 240.) * 7.;

  // The film is thickest in slow swirls, and drains off the crests.
  float swirl = fbm2(vP.xz * .021 + vec2(uTime * .012, r0 * .3));
  vec3 oil = film(facing, 210. + 640. * swirl - vCrest * 60. + 60. * uMid);
  float deep = smoothstep(0., 9., vDepth);
  vec3 body = mix(mix(WATER, CONTOUR, .45) * .85, WATER * .3 + ZENITH * .12, deep);
  // Light gathered by the waves, thrown on what is just under the surface.
  vec2 c = vP.xz * .32;
  float net = 1. - abs(noise2(c + t * .7 + slope * .4) - noise2(c * 1.3 - t * .6)) * 2.;
  body += mix(oil, SUNLIGHT, .4) * pow(max(net, 0.), 9.) * (1. - deep) * .8;

  vec3 col = mix(body, mirror, clamp(fresnel * 1.05 + .24, 0., 1.));
  col = mix(col, col * (.45 + 1.25 * oil), .52 * (1. - fresnel * .55));
  col += oil * mix(CONTOUR, vec3(1.), .4) * smoothstep(.35, 1.5, vCrest) * .12;

  // The shore: two lines of light that breathe in and out.
  float lap = vDepth + sin(uTime * .9 + swirl * 12.) * .35;
  float foam = smoothstep(.45, .0, abs(lap - .5)) + .5 * smoothstep(.3, .0, abs(lap - 1.6 - .5 * sin(uTime * .6)));
  col += mix(CONTOUR, oil * 1.3, .5) * foam * (.35 + .5 * uHigh);
  gl_FragColor = vec4(hazed(col, -eye, dist), 1.);
}`,
        }),
      ),
    );
    this.object.frustumCulled = false;
    this.object.name = "water";
  }

  update({ camera, levels }: Frame): void {
    this.waves.value = levels.waves;
    // Steps of a few metres, so that the sheet does not swim over the waves.
    this.at.value.set(Math.round(camera.position.x / 4) * 4, Math.round(camera.position.z / 4) * 4);
  }

  dispose(): void {
    this.bin.empty();
  }
}
