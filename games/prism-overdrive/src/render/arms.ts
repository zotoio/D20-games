import * as THREE from "three";
import { PORTALS, type PortalId } from "../content/dimensions.ts";
import { DART, GUN, PORTAL } from "../content/tuning.ts";
import type { Place, Surface } from "../world/track.ts";
import { Bin, type Part, type Shared, shader, stand } from "./kit.ts";

export interface ShotView {
  live: boolean;
  run: number;
  x: number;
  y: number;
}
export interface PortalView {
  live: boolean;
  kind: PortalId;
  run: number;
  x: number;
  left: number;
}
export interface ArmsState {
  bolts: readonly ShotView[];
  darts: readonly ShotView[];
  thoughts: readonly ShotView[];
  portals: readonly PortalView[];
}

const placeBuf: Place = { p: [0, 0, 0], r: [0, 0, 0], u: [0, 0, 0], t: [0, 0, 0] };
const mat = new THREE.Matrix4();
const rot = new THREE.Matrix4();
const hide = new THREE.Matrix4().makeScale(0, 0, 0).setPosition(0, -999, 0);

/**
 * Everything fired or opened in a race: kinetic bolts, hostile wrath darts, psychic missiles and themed portals.
 * Never torn by the rift aperture, so shots and portals read cleanly across both circuit and rift.
 */
export class Arms implements Part {
  readonly object = new THREE.Group();
  private readonly bin = new Bin();
  private readonly bolts: THREE.InstancedMesh;
  private readonly darts: THREE.InstancedMesh;
  private readonly thoughts: THREE.InstancedMesh;
  private readonly portals: { group: THREE.Group; uLook: { value: number }; uFade: { value: number } }[] = [];

  constructor(shared: Shared) {
    const { bin } = this;
    this.object.name = "arms";

    const boltGeo = bin.keep(new THREE.CylinderGeometry(0.14, 0.24, 3.6, 6).rotateX(Math.PI / 2));
    const boltMat = bin.keep(
      shader(shared, {
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertex: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.); }",
        fragment: "varying vec2 vUv; void main() { vec3 c = mix(CONTOUR, SUNLIGHT, smoothstep(.2, .85, vUv.y)); gl_FragColor = vec4(c * (1.8 + .5 * uPulse), 1.); }",
      }),
    );
    this.bolts = this.pool(boltGeo, boltMat, GUN.most, 34);

    const dartGeo = bin.keep(new THREE.OctahedronGeometry(0.75, 0).scale(0.85, 0.85, 2.2));
    const dartMat = bin.keep(
      shader(shared, {
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertex: "varying vec3 vN, vP; void main() { mat4 m = modelMatrix * instanceMatrix; vP = (m * vec4(position, 1.)).xyz; vN = normalize(mat3(m) * normal); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }",
        fragment: /* glsl */ `
varying vec3 vN, vP;
void main() {
  vec3 d = normalize(vP - cameraPosition);
  float f = 1. - abs(dot(normalize(vN), d));
  float blink = .85 + .35 * sin(uTime * 18.);
  vec3 c = mix(vec3(1., .16, .08), vec3(1., .75, .25), pow(f, 1.5)) * (1.5 + .8 * f) * blink;
  gl_FragColor = vec4(c, 1.);
}`,
      }),
    );
    this.darts = this.pool(dartGeo, dartMat, DART.most, 35);

    const thoughtGeo = bin.keep(new THREE.IcosahedronGeometry(0.95, 1));
    const thoughtMat = bin.keep(
      shader(shared, {
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertex: "varying vec3 vN, vP; void main() { mat4 m = modelMatrix * instanceMatrix; vP = (m * vec4(position, 1.)).xyz; vN = normalize(mat3(m) * normal); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }",
        fragment: /* glsl */ `
varying vec3 vN, vP;
void main() {
  vec3 d = normalize(vP - cameraPosition);
  float f = 1. - abs(dot(normalize(vN), d));
  vec3 c = mix(ACCENT, CONTOUR, .5 + .5 * sin(uTime * 9. + f * 6.)) * (1.2 + 1.4 * pow(f, 2.));
  gl_FragColor = vec4(c, 1.);
}`,
      }),
    );
    this.thoughts = this.pool(thoughtGeo, thoughtMat, 8, 35);

    const discGeo = bin.keep(new THREE.CircleGeometry(PORTAL.radius, 40));
    const ringGeo = bin.keep(new THREE.TorusGeometry(PORTAL.radius + 0.35, 0.28, 8, 48));
    for (let i = 0; i < PORTAL.most; i++) {
      const uLook = { value: 0 };
      const uFade = { value: 1 };
      const discMat = bin.keep(
        shader(shared, {
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          uniforms: { uLook, uFade },
          vertex: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.); }",
          fragment: /* glsl */ `
varying vec2 vUv;
uniform float uLook, uFade;
void main() {
  vec2 q = vUv * 2. - 1.;
  float r = length(q);
  if (r > 1.) discard;
  float a = atan(q.y, abs(q.x) + abs(q.y) > 1e-6 ? q.x : 1.);
  float edge = smoothstep(1., .8, r);
  vec3 c = vec3(0.);
  float alpha = edge * uFade;
  if (uLook < .5) {
    // Wormhole: spiraling throat of light.
    float spiral = .5 + .5 * sin(log(r + .05) * 10. - uTime * 7. + a * 5.);
    c = mix(CONTOUR, ACCENT, spiral) * (.6 + pow(spiral, 2.) * 1.1 + pow(r, 3.) * .9);
    alpha *= .35 + .55 * spiral + .4 * pow(r, 2.);
  } else if (uLook < 1.5) {
    // Black hole: dark event horizon ringed by hot lensing fire.
    float hole = smoothstep(.32, .52, r);
    float ring = exp(-pow((r - .62) * 8., 2.));
    float swirl = .5 + .5 * sin(a * 4. - uTime * 6. + r * 9.);
    c = mix(vec3(.01, .005, .02), mix(SUNLIGHT, ACCENT, swirl) * (1.8 + .5 * uPulse), ring * 1.2 + hole * .35);
    alpha *= mix(.96, .85, hole);
  } else {
    // Other dimension: iridescent mirrored pane.
    float m = abs(mod(a + uTime * .6, 1.0472) - .5236);
    float pat = .5 + .5 * sin(m * 14. + r * 12. - uTime * 4.);
    c = mix(spectrum(fract(pat * .6 + uTime * .15)), CONTOUR, .35) * (.7 + .9 * pow(r, 2.) + .4 * pat);
    alpha *= .45 + .45 * pat;
  }
  gl_FragColor = vec4(c * (1. + .35 * uPulse), clamp(alpha, 0., 1.));
}`,
        }),
      );
      const ringMat = bin.keep(
        shader(shared, {
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          uniforms: { uLook, uFade },
          vertex: "varying vec3 vN, vP; void main() { vP = (modelMatrix * vec4(position, 1.)).xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }",
          fragment: "varying vec3 vN, vP; uniform float uLook, uFade; void main() { vec3 c = uLook < .5 ? CONTOUR : uLook < 1.5 ? SUNLIGHT : ACCENT; gl_FragColor = vec4(c * (1.2 + .5 * uPulse) * uFade, 1.); }",
        }),
      );
      const group = new THREE.Group();
      group.visible = false;
      const disc = new THREE.Mesh(discGeo, discMat);
      disc.renderOrder = 32;
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.renderOrder = 33;
      group.add(disc, ring);
      this.object.add(group);
      this.portals.push({ group, uLook, uFade });
    }
  }

  private pool(geo: THREE.BufferGeometry, material: THREE.Material, count: number, order: number): THREE.InstancedMesh {
    const mesh = this.bin.keep(new THREE.InstancedMesh(geo, material, count));
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    mesh.count = 0;
    this.object.add(mesh);
    return mesh;
  }

  sync(surface: Surface, state: ArmsState, time: number): void {
    this.object.visible = true;
    const putAll = (mesh: THREE.InstancedMesh, list: readonly ShotView[], spin: number) => {
      let n = 0;
      for (const s of list) {
        if (!s.live) continue;
        const at = surface.place(surface.wrap(s.run), s.x, s.y, placeBuf);
        stand(mat, at.p, at.r, at.u, at.t, 1);
        if (spin) mat.multiply(rot.makeRotationZ(time * spin + n));
        mesh.setMatrixAt(n++, mat);
      }
      if (n === 0) mesh.setMatrixAt(0, hide);
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
    };
    putAll(this.bolts, state.bolts, 0);
    putAll(this.darts, state.darts, 9);
    putAll(this.thoughts, state.thoughts, 5);

    this.portals.forEach((slot, i) => {
      const p = state.portals[i];
      if (!p?.live) {
        slot.group.visible = false;
        return;
      }
      slot.group.visible = true;
      const at = surface.place(surface.wrap(p.run), p.x, PORTAL.radius * 0.65, placeBuf);
      const fade = Math.min(1, p.left / 0.8, (PORTAL.life - p.left) / 0.35 + 0.15);
      slot.uLook.value = PORTALS[p.kind].look;
      slot.uFade.value = fade;
      slot.group.matrixAutoUpdate = false;
      stand(slot.group.matrix, at.p, at.r, at.u, at.t, 0.3 + 0.7 * fade);
      slot.group.matrixWorldNeedsUpdate = true;
    });
  }

  dispose(): void {
    this.bin.empty();
  }
}
