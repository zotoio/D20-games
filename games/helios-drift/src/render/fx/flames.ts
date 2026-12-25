import * as THREE from "three";
import { shared } from "../air.ts";

/** Drive plumes. Each is a cone from a nozzle, longer and bluer the harder it burns. */
export class Flames {
  readonly group = new THREE.Group();
  private readonly geo = new THREE.CylinderGeometry(1, 0.32, 1, 24, 12, true).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
  private readonly mat: THREE.ShaderMaterial;
  private readonly cones: { mesh: THREE.Mesh; r: number }[] = [];

  /** Positions and radii in the ship's own space. The plume goes out along +z. */
  constructor(nozzles: readonly (readonly [number, number, number, number])[], color = 0xffb46a) {
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: shared.uTime, uPower: { value: 0 }, uColor: { value: new THREE.Color(color) } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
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
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_fragment>
        uniform float uTime; uniform float uPower; uniform vec3 uColor; varying float vZ; varying vec3 vN; varying vec3 vV;
        void main() {
          #include <logdepthbuf_fragment>
          // Interpolation can carry vZ just past 1 at the far rim, and pow() of a negative number is not a number.
          float left = max(1.0 - vZ, 0.0);
          float face = pow(abs(dot(vN, vV)), 1.6);
          float diamonds = 0.7 + 0.5 * pow(abs(sin(vZ * 26.0 - uTime * 3.0)), 5.0) * left;
          float flick = 0.9 + 0.1 * sin(uTime * 71.0 + vZ * 9.0);
          vec3 c = mix(vec3(0.75, 0.86, 1.0) * 2.2, uColor, smoothstep(0.0, 0.32, vZ));
          gl_FragColor = vec4(c * face * pow(left, 1.7) * diamonds * flick * uPower * 1.7, 1.0);
        }`,
    });
    for (const [x, y, z, r] of nozzles) {
      const mesh = new THREE.Mesh(this.geo, this.mat);
      mesh.position.set(x, y, z - r * 0.2);
      mesh.renderOrder = 11;
      this.group.add(mesh);
      this.cones.push({ mesh, r });
    }
  }

  set(power: number): void {
    this.group.visible = power > 0.01;
    this.mat.uniforms.uPower!.value = 0.35 + power * 1.1;
    for (const { mesh, r } of this.cones) mesh.scale.set(r * (0.55 + power * 0.2), r * (0.55 + power * 0.2), r * (1.5 + power * 9));
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}
