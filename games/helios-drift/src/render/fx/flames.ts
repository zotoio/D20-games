import * as THREE from "three";
import { shared } from "../air.ts";

/** Drive plumes. Dual-shell fusion plasma sheath + incandescent inner core with Mach shock diamonds. */
export class Flames {
  readonly group = new THREE.Group();
  private readonly geo = new THREE.CylinderGeometry(1, 0.28, 1, 24, 14, true).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
  private readonly mat: THREE.ShaderMaterial;
  private readonly coreMat: THREE.ShaderMaterial;
  private readonly cones: { mesh: THREE.Mesh; core: THREE.Mesh; r: number }[] = [];

  /** Positions and radii in the ship's own space. The plume goes out along +z. */
  constructor(nozzles: readonly (readonly [number, number, number, number])[], color = 0xffb46a) {
    const vert = /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying float vZ; varying vec3 vN; varying vec3 vV;
      void main() {
        vZ = position.z;
        vN = normalize(normalMatrix * vec3(position.xy, 0.12));
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vV = normalize(-mvPosition.xyz);
        gl_Position = projectionMatrix * mvPosition;
        #include <logdepthbuf_vertex>
      }`;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: shared.uTime, uPower: { value: 0 }, uColor: { value: new THREE.Color(color) } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: vert,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_fragment>
        uniform float uTime; uniform float uPower; uniform vec3 uColor; varying float vZ; varying vec3 vN; varying vec3 vV;
        void main() {
          #include <logdepthbuf_fragment>
          float left = max(1.0 - vZ, 0.0);
          float face = pow(abs(dot(vN, vV)), 1.45);
          float mach = 0.62 + 0.68 * pow(abs(sin(vZ * 28.0 - uTime * 4.5)), 6.0) * left;
          float flick = 0.92 + 0.08 * sin(uTime * 74.0 + vZ * 11.0);
          vec3 throat = vec3(0.62, 0.84, 1.0) * 2.4;
          vec3 tail = mix(uColor, vec3(1.0, 0.42, 0.14), smoothstep(0.35, 0.95, vZ));
          vec3 c = mix(throat, tail, smoothstep(0.0, 0.36, vZ));
          gl_FragColor = vec4(c * face * pow(left, 1.65) * mach * flick * uPower * 1.45, 1.0);
        }`,
    });
    this.coreMat = new THREE.ShaderMaterial({
      uniforms: { uTime: shared.uTime, uPower: this.mat.uniforms.uPower!, uColor: this.mat.uniforms.uColor! },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: vert,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_fragment>
        uniform float uTime; uniform float uPower; uniform vec3 uColor; varying float vZ; varying vec3 vN; varying vec3 vV;
        void main() {
          #include <logdepthbuf_fragment>
          float left = max(1.0 - vZ, 0.0);
          float face = pow(abs(dot(vN, vV)), 2.2);
          float shock = 0.72 + 0.65 * pow(abs(sin(vZ * 34.0 - uTime * 6.0)), 8.0);
          vec3 c = mix(vec3(0.88, 0.96, 1.0) * 3.2, uColor * 1.8, smoothstep(0.05, 0.75, vZ));
          gl_FragColor = vec4(c * face * pow(left, 2.0) * shock * uPower * 1.25, 1.0);
        }`,
    });
    for (const [x, y, z, r] of nozzles) {
      const mesh = new THREE.Mesh(this.geo, this.mat);
      mesh.position.set(x, y, z - r * 0.22);
      mesh.renderOrder = 11;
      const core = new THREE.Mesh(this.geo, this.coreMat);
      core.position.set(x, y, z - r * 0.26);
      core.renderOrder = 12;
      this.group.add(mesh, core);
      this.cones.push({ mesh, core, r });
    }
  }

  set(power: number): void {
    // Keep a live pressurized ion-fusion throat glow even at idle/station-keeping, ramping to blazing Mach plumes under burn.
    const p = Math.max(0, power);
    this.group.visible = true;
    this.mat.uniforms.uPower!.value = 0.28 + p * 1.18;
    for (const { mesh, core, r } of this.cones) {
      const w = r * (0.48 + p * 0.28);
      const l = r * (1.1 + p * 9.8);
      mesh.scale.set(w, w, l);
      core.scale.set(w * 0.48, w * 0.48, l * 0.68);
    }
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
    this.coreMat.dispose();
  }
}
