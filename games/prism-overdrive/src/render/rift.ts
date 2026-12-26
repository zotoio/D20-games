import * as THREE from "three";
import { PAD, WELL } from "../content/tuning.ts";
import type { Course } from "../world/course.ts";
import type { Place } from "../world/track.ts";
import { gem, glass } from "./furniture.ts";
import { Bin, markTear, type Part, patch, type Shared, shader, stand } from "./kit.ts";
import { LAMPS } from "./road.ts";

const ROWS = 148;
const STEP = 4;
const ACROSS = 29;
const BACK = 16;
const STRIP = (ACROSS - 1) * 6;

const CAPS = { gate: 24, pad: 24, crystal: 64, pillar: 64, veil: 8 } as const;

const placeBuf: Place = { p: [0, 0, 0], r: [0, 0, 0], u: [0, 0, 0], t: [0, 0, 0] };
const mat = new THREE.Matrix4();
const rot = new THREE.Matrix4();
const hide = new THREE.Matrix4().makeScale(0, 0, 0).setPosition(0, -999, 0);

/**
 * The road of a rift and everything strewn across it: gates, pads, crystals, pillars and dimension veils.
 * Drawn through a fixed ring buffer of rows and capped instanced meshes, all tagged WOVEN so they appear strictly
 * inside the screen-space tear without z-fighting the circuit.
 */
export class RiftRoad implements Part {
  readonly object = new THREE.Group();
  private readonly bin = new Bin();
  private readonly geom: THREE.BufferGeometry;
  private readonly pos: Float32Array;
  private readonly norm: Float32Array;
  private readonly road: Float32Array;
  private readonly rowId = new Int32Array(ROWS).fill(-999999);
  private readonly rowEpoch = new Int32Array(ROWS).fill(-1);
  private readonly uFly = { value: 0 };
  private readonly uCurl = { value: 0 };
  private readonly uPull = { value: 0 };
  private readonly gates: THREE.InstancedMesh;
  private readonly pads: THREE.InstancedMesh;
  private readonly crystals: THREE.InstancedMesh;
  private readonly pillars: THREE.InstancedMesh;
  private readonly veils: THREE.InstancedMesh;

  constructor(shared: Shared, lamps: THREE.Vector4[], lampColours: THREE.Color[]) {
    const { bin } = this;
    this.object.name = "rift";
    this.object.visible = false;

    const verts = ROWS * ACROSS;
    this.pos = new Float32Array(verts * 3);
    this.norm = new Float32Array(verts * 3);
    this.road = new Float32Array(verts * 4);
    const index = new Uint16Array(ROWS * STRIP);
    for (let r = 0; r < ROWS; r++) {
      const a = r * ACROSS;
      const b = ((r + 1) % ROWS) * ACROSS;
      let o = r * STRIP;
      for (let i = 0; i < ACROSS - 1; i++) {
        index[o++] = a + i;
        index[o++] = a + i + 1;
        index[o++] = b + i;
        index[o++] = a + i + 1;
        index[o++] = b + i + 1;
        index[o++] = b + i;
      }
    }
    this.geom = bin.keep(new THREE.BufferGeometry());
    this.geom.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geom.setAttribute("normal", new THREE.BufferAttribute(this.norm, 3).setUsage(THREE.DynamicDrawUsage));
    this.geom.setAttribute("aRoad", new THREE.BufferAttribute(this.road, 4).setUsage(THREE.DynamicDrawUsage));
    this.geom.setIndex(new THREE.BufferAttribute(index, 1));
    this.geom.addGroup(0, (ROWS - 1) * STRIP, 0);

    const deck = bin.keep(
      patch(
        new THREE.MeshPhysicalMaterial({ color: 0x0b0c14, metalness: 0.34, roughness: 0.42, specularIntensity: 0.6, clearcoat: 0.32, clearcoatRoughness: 0.18, envMapIntensity: 0.55, side: THREE.DoubleSide }),
        shared,
        {
          uniforms: { uLamps: { value: lamps }, uLampColours: { value: lampColours }, uFly: this.uFly, uCurl: this.uCurl, uPull: this.uPull },
          vertexHead: "attribute vec4 aRoad; varying vec4 vRoad;",
          vertex: "vRoad = aRoad;",
          fragmentHead: /* glsl */ `
varying vec4 vRoad;
uniform vec4 uLamps[${LAMPS}];
uniform vec3 uLampColours[${LAMPS}];
uniform float uFly, uCurl, uPull;
float rBar(float d, float w) { float px = fwidth(d); return 1. - smoothstep(w - px, w + px, abs(d)); }`,
          colour: /* glsl */ `
float w = vRoad.z;
float edge = max(0., w - abs(vRoad.y));
// In Free Flight there is no solid floor: keep only a faint luminous grid and edge rails.
if (uFly > .05) {
  float gx = rBar(abs(fract(vRoad.y / 3.2) - .5) * 3.2 - 1.6, .07);
  float gz = rBar(abs(fract(vRoad.x / 10.) - .5) * 10. - 5., .09);
  if (max(gx, gz) < .2 && edge > .55) discard;
}
float plate = hash2(vec2(floor(vRoad.x / 7.5), floor((vRoad.y + 80.) / 3.8)));
diffuseColor.rgb = mix(GROUND * .1, vec3(.02, .022, .04), .6) * (.7 + .6 * plate);
if (uPull > .05) {
  float dc0 = abs(vRoad.y - vRoad.w);
  diffuseColor.rgb *= 1. - smoothstep(${WELL.core.toFixed(1)}, ${WELL.core.toFixed(1)} * .35, dc0) * .95 * uPull;
}
float under = 0.; vec3 glowing = vec3(0.);
for (int i = 0; i < ${LAMPS}; i++) {
  vec3 d = vWorld - uLamps[i].xyz;
  float r2 = dot(d, d);
  under = max(under, exp(-r2 * .22));
  glowing += uLampColours[i] * uLamps[i].w * exp(-r2 * .11);
}
diffuseColor.rgb *= 1. - under * .8;`,
          glow: /* glsl */ `
float w = vRoad.z;
float edge = max(0., w - abs(vRoad.y));
float mid = abs(vRoad.y);
float quiet = smoothstep(4.5, .6, edge);
float tubeRib = uCurl * rBar(abs(fract(vRoad.y / 6.2) - .5) * 6.2 - 3.1, .08);
float line = mix(rBar(edge - .45, .17) + .3 * rBar(edge - 1.15, .045), tubeRib, smoothstep(.6, .99, uCurl));
float soft = exp(-edge * 1.5) * .28 * (1. - uCurl * .7);
float run = fract((vRoad.x - uTime * 36.) / 58.);
float comet = smoothstep(.72, 1., run) * smoothstep(0., .03, 1. - run);
vec3 rail = mix(RAIL, ACCENT, step(vRoad.y, 0.) * .85);
vec3 g = rail * (line * (1.15 + .9 * comet + .5 * uPulse) + soft * (1. + .8 * uBass));
float a = fract((vRoad.x - mid * .8) / 24.);
float arrow = smoothstep(.0, .01, a) * smoothstep(.055, .035, a) * smoothstep(1.2, 2., edge);
g += CONTOUR * arrow * (.06 + .24 * quiet) * (.7 + .6 * uPulse);
if (uFly > .05) g += CONTOUR * .55 * uFly;
// Gravity well: dark core band with a bright skim rim on each side.
if (uPull > .05) {
  float dc = abs(vRoad.y - vRoad.w);
  float core = smoothstep(${WELL.core.toFixed(1)}, ${WELL.core.toFixed(1)} * .35, dc);
  float rim = smoothstep(${WELL.rim.toFixed(1)}, ${(WELL.core + 0.6).toFixed(1)}, dc) * smoothstep(${(WELL.core * 0.7).toFixed(1)}, ${(WELL.core + 0.5).toFixed(1)}, dc);
  g = g * (1. - core * .9 * uPull) + mix(ACCENT, CONTOUR, .45) * rim * uPull * (1.1 + .6 * uPulse);
}
float oil = fbm2(vRoad.xy * vec2(.05, .16));
g += film(facing, 260. + 420. * oil) * pow(1. - facing, 4.) * .16 * (.4 + quiet);
totalEmissiveRadiance += g * (1. - under * .5) + glowing * (.55 + .5 * oil);`,
        },
      ),
    );
    const ribbon = new THREE.Mesh(this.geom, [deck]);
    ribbon.frustumCulled = false;
    ribbon.renderOrder = 2;
    this.object.add(ribbon);

    // ---- Strewn things ----
    const gateMat = bin.keep(
      shader(shared, {
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        vertex: "varying vec3 vN, vP; void main() { mat4 m = modelMatrix * instanceMatrix; vP = (m * vec4(position, 1.)).xyz; vN = normalize(mat3(m) * normal); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }",
        fragment: /* glsl */ `
varying vec3 vN, vP;
void main() {
  vec3 d = normalize(vP - cameraPosition);
  float f = 1. - abs(dot(normalize(vN), d));
  vec3 c = mix(CONTOUR, SUNLIGHT, .35 + .35 * sin(uTime * 4. + vP.y)) * (.75 + 1.3 * pow(f, 2.) + .45 * uPulse);
  gl_FragColor = vec4(hazed(c, d, length(vP - cameraPosition)), 1.);
}`,
      }),
    );
    const gateGeo = bin.keep(new THREE.TorusGeometry(1, 0.08, 6, 6));
    this.gates = this.pool(gateGeo, gateMat, CAPS.gate, 24);

    const padMat = bin.keep(
      shader(shared, {
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        vertex: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.); }",
        fragment: /* glsl */ `
varying vec2 vUv;
void main() {
  float x = abs(vUv.x * 2. - 1.);
  float k = fract(vUv.y * 3.2 - x * .55 - uTime * 2.4);
  float chevron = smoothstep(.3, .4, k) * smoothstep(1., .9, k);
  float rim = smoothstep(.84, .92, x);
  float fade = smoothstep(0., .12, vUv.y) * smoothstep(1., .88, vUv.y);
  vec3 c = mix(RAIL, SUNLIGHT, vUv.y);
  gl_FragColor = vec4(c * (chevron * step(x, .84) * 1.4 + rim * 1.3 + .12) * fade * (1. + .35 * uPulse), 1.);
}`,
      }),
    );
    const padGeo = bin.keep(new THREE.PlaneGeometry(PAD.halfWidth * 2, PAD.halfLength * 2).rotateX(-Math.PI / 2));
    this.pads = this.pool(padGeo, padMat, CAPS.pad, 18);

    const crystalGeo = bin.keep(gem());
    crystalGeo.setAttribute("aExtra", new THREE.InstancedBufferAttribute(Float32Array.from({ length: CAPS.crystal * 4 }, (_, i) => ((i * 0.37) % 1)), 4));
    this.crystals = this.pool(crystalGeo, bin.keep(glass(shared)), CAPS.crystal, 14);

    const pillarGeo = bin.keep(new THREE.CylinderGeometry(0.42, 0.85, 6.2, 6).translate(0, 3.1, 0));
    const pillarMat = bin.keep(
      patch(new THREE.MeshPhysicalMaterial({ color: 0x161224, metalness: 0.65, roughness: 0.25, clearcoat: 0.8 }), shared, {
        vertexHead: "varying float vH;",
        vertex: "vH = position.y / 6.2;",
        fragmentHead: "varying float vH;",
        glow: "float band = smoothstep(.1, .0, abs(fract(vH * 5. - uTime * .9) - .5)); totalEmissiveRadiance += mix(ACCENT, SUNLIGHT, vH) * (.45 + band * .9 + pow(1. - facing, 2.5) * 1.2) * (1. + .35 * uPulse);",
      }),
    );
    this.pillars = this.pool(pillarGeo, pillarMat, CAPS.pillar, 12);

    const veilGeo = bin.keep(new THREE.PlaneGeometry(1, 16).translate(0, 8, 0));
    const veilMat = bin.keep(
      shader(shared, {
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        vertex: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.); }",
        fragment: /* glsl */ `
varying vec2 vUv;
void main() {
  vec2 q = vUv - .5;
  float edge = smoothstep(.5, .32, abs(q.x)) * smoothstep(.5, .35, abs(q.y));
  float arch = smoothstep(.04, .0, abs(abs(q.x) - .46)) + smoothstep(.04, .0, abs(vUv.y - .96));
  float wave = .5 + .5 * sin(vUv.x * 28. + vUv.y * 16. - uTime * 5.);
  vec3 c = mix(CONTOUR, ACCENT, wave);
  gl_FragColor = vec4(c * (edge * .16 + arch * 1.1) * (1. + .35 * uPulse), 1.);
}`,
      }),
    );
    this.veils = this.pool(veilGeo, veilMat, CAPS.veil, 28);

    markTear(this.object, "WOVEN");
  }

  private pool(geo: THREE.BufferGeometry, material: THREE.Material, count: number, order: number): THREE.InstancedMesh {
    const mesh = this.bin.keep(new THREE.InstancedMesh(geo, material, count));
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    mesh.count = 0;
    this.object.add(mesh);
    return mesh;
  }

  /** Rebuilds only newly entered rows (or changed rows while growing), and places every live thing on the rift road. */
  sync(course: Course, playerRun: number, time: number, visible: boolean): void {
    this.object.visible = visible && course.open;
    if (!this.object.visible) return;

    const law = course.lawAt(course.wrap(playerRun));
    this.uFly.value = law.fly;
    this.uCurl.value = law.curl;
    this.uPull.value = law.pull > 0 ? Math.min(1, law.pull / 16) : 0;

    const first = Math.floor(playerRun / STEP) - BACK;
    const cap = course.to === Number.POSITIVE_INFINITY ? Math.floor((course.made - STEP) / STEP) : first + ROWS - 1;
    const last = Math.min(first + ROWS - 1, cap);
    if (last <= first) {
      this.geom.clearGroups();
      return;
    }
    let dirty = false;
    const { pos, norm, road, rowId, rowEpoch } = this;
    for (let j = first; j <= last; j++) {
      const slot = ((j % ROWS) + ROWS) % ROWS;
      if (rowId[slot] === j && rowEpoch[slot] === course.epoch) continue;
      rowId[slot] = j;
      rowEpoch[slot] = course.epoch;
      dirty = true;
      const run = j * STEP;
      const s = course.wrap(run);
      const [l, r] = course.edges(s);
      const w = (r - l) / 2;
      const core = course.core(run);
      for (let k = 0; k < ACROSS; k++) {
        const x = l + ((r - l) * k) / (ACROSS - 1);
        const at = course.place(s, x, 0, placeBuf);
        const vi = slot * ACROSS + k;
        pos[vi * 3] = at.p[0];
        pos[vi * 3 + 1] = at.p[1];
        pos[vi * 3 + 2] = at.p[2];
        norm[vi * 3] = at.u[0];
        norm[vi * 3 + 1] = at.u[1];
        norm[vi * 3 + 2] = at.u[2];
        road[vi * 4] = run;
        road[vi * 4 + 1] = x;
        road[vi * 4 + 2] = w;
        road[vi * 4 + 3] = core;
      }
    }
    if (dirty) {
      (this.geom.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.geom.attributes.normal as THREE.BufferAttribute).needsUpdate = true;
      (this.geom.attributes.aRoad as THREE.BufferAttribute).needsUpdate = true;
    }

    const a = ((first % ROWS) + ROWS) % ROWS;
    const b = ((last % ROWS) + ROWS) % ROWS;
    this.geom.clearGroups();
    if (a < b) this.geom.addGroup(a * STRIP, (b - a) * STRIP, 0);
    else {
      this.geom.addGroup(a * STRIP, (ROWS - a) * STRIP, 0);
      if (b > 0) this.geom.addGroup(0, b * STRIP, 0);
    }

    let [ng, np, nc, nl, nv] = [0, 0, 0, 0, 0];
    const far = playerRun + (ROWS - BACK) * STEP;
    const near = playerRun - BACK * STEP;
    for (const s of course.stretches) {
      if (s.b < near || s.a > far) continue;
      if (s.veil && nv < CAPS.veil && s.a >= near && s.a <= far) {
        const at = course.place(course.wrap(s.a), 0, 0, placeBuf);
        const [, w] = course.edges(course.wrap(s.a));
        this.veils.setMatrixAt(nv++, stand(mat, at.p, at.r, at.u, at.t, [w * 2, 1, 1]));
      }
      for (let i = 0; i < s.count; i++) {
        const t = s.things[i]!;
        if (!t.alive || t.run < near || t.run > far) continue;
        const at = course.place(course.wrap(t.run), t.x, t.y, placeBuf);
        if (t.kind === "gate" && ng < CAPS.gate) {
          stand(mat, at.p, at.r, at.u, at.t, t.size).multiply(rot.makeRotationZ(time * 0.9 + t.spin));
          this.gates.setMatrixAt(ng++, mat);
        } else if (t.kind === "pad" && np < CAPS.pad) {
          const on = course.place(course.wrap(t.run), t.x, 0.08, placeBuf);
          this.pads.setMatrixAt(np++, stand(mat, on.p, on.r, on.u, on.t, 1));
        } else if (t.kind === "crystal" && nc < CAPS.crystal) {
          stand(mat, at.p, at.r, at.u, at.t, t.size).multiply(rot.makeRotationY(time * 1.1 + t.spin));
          this.crystals.setMatrixAt(nc++, mat);
        } else if (t.kind === "pillar" && nl < CAPS.pillar) {
          const on = course.place(course.wrap(t.run), t.x, 0, placeBuf);
          this.pillars.setMatrixAt(nl++, stand(mat, on.p, on.r, on.u, on.t, [t.size, 1, t.size]));
        }
      }
    }
    for (const [mesh, n] of [[this.gates, ng], [this.pads, np], [this.crystals, nc], [this.pillars, nl], [this.veils, nv]] as const) {
      if (n === 0) mesh.setMatrixAt(0, hide);
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    this.bin.empty();
  }
}
