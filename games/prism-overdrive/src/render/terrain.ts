import * as THREE from "three";
import type { Ground } from "../world/ground.ts";
import { Bin, type Part, type Shared, shader } from "./kit.ts";

/**
 * The land. Rock is banded by height and read from three sides at once (triplanar), so cliffs are as
 * sharp as flats. Contour lines carry a wave outwards from the road on every beat.
 */
export class Terrain implements Part {
  readonly object: THREE.Mesh;
  private readonly bin = new Bin();

  constructor(ground: Ground, shared: Shared, wet: number | null) {
    const side = ground.cells + 1;
    const g = this.bin.keep(new THREE.BufferGeometry());
    const position = new Float32Array(side * side * 3);
    const beside = ground.beside;
    for (let j = 0, k = 0; j < side; j++)
      for (let i = 0; i < side; i++, k++) {
        position[k * 3] = ground.cx + (i / ground.cells - 0.5) * ground.size;
        position[k * 3 + 1] = ground.heights[k]!;
        position[k * 3 + 2] = ground.cz + (j / ground.cells - 0.5) * ground.size;
      }
    const index = new Uint32Array(ground.cells * ground.cells * 6);
    for (let j = 0, n = 0; j < ground.cells; j++)
      for (let i = 0; i < ground.cells; i++) {
        const a = j * side + i;
        // Split along the flatter diagonal, which keeps ridges from looking like a saw.
        const h = ground.heights;
        const flip = Math.abs(h[a]! - h[a + side + 1]!) < Math.abs(h[a + 1]! - h[a + side]!);
        index.set(flip ? [a, a + side, a + side + 1, a, a + side + 1, a + 1] : [a, a + side, a + 1, a + 1, a + side, a + side + 1], n);
        n += 6;
      }
    g.setAttribute("position", new THREE.BufferAttribute(position, 3));
    g.setAttribute("aBeside", new THREE.BufferAttribute(beside, 1));
    g.setIndex(new THREE.BufferAttribute(index, 1));
    g.computeVertexNormals();
    this.object = new THREE.Mesh(
      g,
      this.bin.keep(
        shader(shared, {
          uniforms: { uWet: { value: wet ?? -1000 } },
          vertex: /* glsl */ `
attribute float aBeside;
varying vec3 vP, vN;
varying float vBeside;
void main() {
  vP = position; vN = normal; vBeside = aBeside;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
}`,
          fragment: /* glsl */ `
uniform float uWet;
varying vec3 vP, vN;
varying float vBeside;
float grain(vec3 p, vec3 w) { return noise2(p.zy) * w.x + noise2(p.xz) * w.y + noise2(p.xy) * w.z; }
void main() {
  vec3 n = normalize(vN);
  vec3 to = cameraPosition - vP;
  float dist = length(to);
  vec3 eye = to / dist;
  vec3 w = pow(abs(n), vec3(4.)); w /= w.x + w.y + w.z;
  float near = exp(-dist * .006);
  float a = grain(vP * .09, w), b = grain(vP * .43, w), c = grain(vP * 1.9, w);
  n = normalize(n + (vec3(a, b, c).zxy - .5) * vec3(.5, .2, .5) * (.4 + near));

  // Strata: hard and soft beds that lean a little, each with its own shade.
  float steep = smoothstep(.93, .7, n.y);
  float bed = vP.y * .16 + a * 1.2 + vP.x * .004;
  float k = hash1(floor(bed)), k2 = hash1(floor(bed) + 1.);
  float shade = mix(k, k2, smoothstep(.72, 1., fract(bed)));
  vec3 rock = mix(STRATA, GROUND * 1.3, shade);
  rock = mix(rock, mix(ACCENT, STRATA, .35), step(.8, shade) * .55);
  vec3 top = mix(GROUND, FLORA * .55, smoothstep(.45, .75, a) * .5);
  vec3 col = mix(top, rock, steep) * (.62 + .5 * b + .3 * (c - .5) * near);
  col = mix(col, SUNLIGHT * .75, smoothstep(2.2, .2, abs(vP.y - uWet)) * .5);

  float sun = max(dot(n, uSun), 0.);
  vec3 light = SUNLIGHT * sun * 1.5 + mix(HORIZON * .32, ZENITH * .9 + HORIZON * .2, n.y * .5 + .5) + .05;
  float hollow = .55 + .45 * smoothstep(-.2, .8, n.y + a * .6);
  vec3 lit = col * light * hollow;

  // Contour lines, one thin and every fifth thick, as wide on the screen near and far.
  float h = vP.y / 5.;
  float px = max(fwidth(h), 1e-4);
  float thin = 1. - smoothstep(0., 1.4, abs(fract(h - .5) - .5) / px);
  float h5 = h / 5.;
  float bold = 1. - smoothstep(0., 2.2, abs(fract(h5 - .5) - .5) / (px * .2));
  float fade = smoothstep(.9, .2, px);
  float facing = clamp(dot(n, eye), 0., 1.);
  vec3 sheen = film(facing, 240. + vP.y * 5. + a * 260. + uTime * 12.);
  float wave = exp(-abs(vBeside - fract(uTime * .5) * 125.) * .09) * uBass;
  float bar = bandAt(floor(mod(vP.y * .22, 16.)));
  float glow = (thin * .09 + bold * .42) * fade * (.55 + wave * 1.8 + bar * .55);
  lit += mix(CONTOUR, sheen * 1.1, .4) * glow;
  // Oil on rock, seen at a slant.
  lit += sheen * pow(1. - facing, 3.) * steep * .22;
  gl_FragColor = vec4(hazed(lit, -eye, dist), 1.);
}`,
        }),
      ),
    );
    this.object.name = "terrain";
  }

  dispose(): void {
    this.bin.empty();
  }
}
