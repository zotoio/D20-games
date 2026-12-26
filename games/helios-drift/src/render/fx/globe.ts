import * as THREE from "three";
import { shared } from "../air.ts";

/** A small world of light over the scanning table, with what the sensors have found on it. */
export class HoloGlobe {
  readonly group = new THREE.Group();
  private readonly ball: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private readonly pins: THREE.InstancedMesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();

  constructor(color: number) {
    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(1, 48, 32),
      new THREE.ShaderMaterial({
        uniforms: { uTime: shared.uTime, tMap: { value: null }, uHas: { value: 0 }, uColor: { value: new THREE.Color(color) }, uSweep: { value: -1 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          #include <common>
          #include <logdepthbuf_pars_vertex>
          varying vec3 vP; varying vec3 vN; varying vec3 vV;
          void main() {
            vP = position; vN = normalize(normalMatrix * normal);
            vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
            vV = normalize(-mvPosition.xyz);
            gl_Position = projectionMatrix * mvPosition;
            #include <logdepthbuf_vertex>
          }`,
        fragmentShader: /* glsl */ `
          #include <common>
          #include <logdepthbuf_pars_fragment>
          uniform float uTime; uniform sampler2D tMap; uniform float uHas; uniform vec3 uColor; uniform float uSweep; varying vec3 vP; varying vec3 vN; varying vec3 vV;
          void main() {
            #include <logdepthbuf_fragment>
            vec3 d = normalize(vP);
            vec2 ll = vec2(atan(d.z, d.x), asin(clamp(d.y, -1.0, 1.0))) * 57.29578;
            vec2 g = abs(fract(ll / 15.0 - 0.5) - 0.5) / max(fwidth(ll / 15.0), vec2(1e-4));
            float line = 1.0 - smoothstep(0.4, 1.5, min(g.x, g.y));
            float rim = pow(max(1.0 - abs(dot(vN, vV)), 0.0), 2.0);
            vec3 c = uColor * (line * 0.5 + rim * 1.1 + 0.06);
            if (uHas > 0.0) {
              vec4 h = texture2D(tMap, vec2(ll.x / 360.0 + 0.5, ll.y / 180.0 + 0.5));
              c += vec3(0.35, 0.9, 0.16) * h.r * 0.9 + vec3(0.6, 0.25, 1.0) * h.g * 0.6 + vec3(0.06, 0.16, 0.26) * h.b * 0.4;
            }
            float band = uSweep < 0.0 ? 0.0 : smoothstep(0.08, 0.0, abs(d.y - (1.0 - uSweep * 2.0)));
            c += uColor * band * 2.5;
            c *= 0.86 + 0.14 * sin(gl_FragCoord.y * 1.7 + uTime * 5.0);
            gl_FragColor = vec4(c, 1.0);
          }`,
      }),
    );
    this.ball.renderOrder = 14;
    this.pins = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 5), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), 160);
    this.pins.renderOrder = 15;
    this.pins.count = 0;
    this.pins.frustumCulled = false;
    this.group.add(this.ball, this.pins);
  }

  set(map: THREE.Texture | null, sweep: number | null): void {
    const u = this.ball.material.uniforms;
    u.tMap!.value = map;
    u.uHas!.value = map ? 1 : 0;
    u.uSweep!.value = sweep ?? -1;
  }

  pin(list: readonly { dir: { x: number; y: number; z: number }; color: THREE.Color; tall: number }[]): void {
    const up = new THREE.Vector3(0, 1, 0);
    const d = new THREE.Vector3();
    const n = Math.min(list.length, 160);
    for (let i = 0; i < n; i++) {
      const p = list[i]!;
      d.set(p.dir.x, p.dir.y, p.dir.z).normalize();
      this.q.setFromUnitVectors(up, d);
      this.pins.setMatrixAt(i, this.m.compose(d.multiplyScalar(1 + p.tall / 2), this.q, new THREE.Vector3(1, p.tall, 1)));
      this.pins.setColorAt(i, p.color);
    }
    this.pins.count = n;
    this.pins.instanceMatrix.needsUpdate = true;
    if (this.pins.instanceColor) this.pins.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    this.ball.geometry.dispose();
    this.ball.material.dispose();
    this.pins.geometry.dispose();
    this.pins.material.dispose();
    this.pins.dispose();
  }
}
