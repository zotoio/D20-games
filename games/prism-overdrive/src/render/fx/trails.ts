import * as THREE from "three";
import { Bin, type Frame, type Part, type Shared, shader } from "../kit.ts";

const POINTS = 56;
/** Metres between two points. */
const STEP = 1.9;

interface Ribbon {
  /** Oldest first, as a ring. */
  head: number;
  last: THREE.Vector3;
}

/** Light that craft leave behind, two ribbons each. They lie on the air behind the pods, take the colour of the drift, and fade from the far end. */
export class Trails implements Part {
  readonly object: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly bin = new Bin();
  private readonly ribbons: Ribbon[];
  private readonly centre: Float32Array;
  private readonly side: Float32Array;
  private readonly colour: Float32Array;
  private readonly level = { value: 1 };
  private time = 0;

  constructor(count: number, shared: Shared) {
    const n = count * POINTS;
    this.centre = new Float32Array(n * 2 * 4);
    this.side = new Float32Array(n * 2 * 4);
    this.colour = new Float32Array(n * 2 * 4);
    this.ribbons = Array.from({ length: count }, () => ({ head: 0, last: new THREE.Vector3(0, -1e5, 0) }));
    const g = this.bin.keep(new THREE.BufferGeometry());
    const index: number[] = [];
    // Each point is joined to the next in the ring. The shader hides the joint between newest and oldest.
    for (let r = 0; r < count; r++)
      for (let i = 0; i < POINTS; i++) {
        const a = (r * POINTS + i) * 2;
        const b = (r * POINTS + ((i + 1) % POINTS)) * 2;
        index.push(a, a + 1, b, a + 1, b + 1, b);
      }
    g.setIndex(index);
    for (const [name, data] of [["aCentre", this.centre], ["aSide", this.side], ["aColour", this.colour]] as const) g.setAttribute(name, new THREE.BufferAttribute(data, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("position", g.attributes.aCentre!);
    this.object = new THREE.Mesh(
      g,
      this.bin.keep(
        shader(shared, {
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          uniforms: { uLevel: this.level },
          // aCentre: place and birth. aSide: half width as a vector, and which edge. aColour: colour, and whether the next point follows on.
          vertex: /* glsl */ `
attribute vec4 aCentre, aSide, aColour; varying vec4 vC; varying float vX, vAge;
void main() {
  float age = clamp((uTime - aCentre.w) / 1.1, 0., 1.);
  vAge = age; vX = aSide.w; vC = aColour;
  vec3 p = aCentre.xyz + aSide.xyz * aSide.w * (1. + age * 1.5);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`,
          fragment: /* glsl */ `
uniform float uLevel; varying vec4 vC; varying float vX, vAge;
void main() {
  if (vAge >= .999 || vC.a <= .001) discard;
  float x = abs(vX);
  float core = smoothstep(.3, .0, x), body = smoothstep(1., .1, x);
  float fade = pow(max(1e-4, 1. - vAge), 1.7);
  vec3 c = vC.rgb * (body * .5 + core * 1.5) + film(1. - x * .7, 280. + vAge * 420.) * body * .28 * dot(vC.rgb, vec3(.33));
  gl_FragColor = vec4(c * fade * vC.a * uLevel, 1.);
}`,
        }),
      ),
    );
    this.object.frustumCulled = false;
    this.object.renderOrder = 32;
  }

  /** Adds to ribbon `i` once it has moved far enough. `side` is half its width, as a vector. */
  lay(i: number, at: THREE.Vector3, side: THREE.Vector3, colour: THREE.Color, strength: number): void {
    const r = this.ribbons[i]!;
    const gone = r.last.distanceToSquared(at);
    if (gone < STEP * STEP) return;
    r.last.copy(at);
    const jump = gone > 400;
    const before = (r.head + POINTS - 1) % POINTS;
    const { centre, side: s, colour: c } = this;
    for (const e of [0, 1]) {
      const k = ((i * POINTS + r.head) * 2 + e) * 4;
      centre.set([at.x, at.y, at.z, this.time], k);
      s.set([side.x, side.y, side.z, e ? 1 : -1], k);
      // The newest point leads to the oldest, so it has to be dark until another one comes.
      c.set([colour.r, colour.g, colour.b, strength], k);
      if (jump) c[((i * POINTS + before) * 2 + e) * 4 + 3] = 0;
    }
    r.head = (r.head + 1) % POINTS;
    // What comes next in the ring is the oldest. Dark, and in the same place, it hides the seam.
    for (const e of [0, 1]) {
      const k = ((i * POINTS + r.head) * 2 + e) * 4;
      centre.set([at.x, at.y, at.z, -100], k);
      c[k + 3] = 0;
    }
  }

  update({ time, levels }: Frame): void {
    this.time = time;
    this.level.value = levels.trails;
    this.object.visible = levels.trails > 0.02;
    for (const a of ["aCentre", "aSide", "aColour"]) (this.object.geometry.attributes[a] as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this.bin.empty();
  }
}
