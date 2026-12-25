import * as THREE from "three";

type P = { x: number; y: number; z: number };

/** Glowing lines that always face the eye: bolts, cutting beams, lightning. Refilled every frame. */
export class Streaks {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly a: THREE.InstancedBufferAttribute;
  private readonly b: THREE.InstancedBufferAttribute;
  private readonly c: THREE.InstancedBufferAttribute;
  private readonly max: number;
  private n = 0;

  constructor(max = 320) {
    this.max = max;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const make = (name: string, size: number) => {
      const at = new THREE.InstancedBufferAttribute(new Float32Array(max * size), size).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
      g.setAttribute(name, at);
      return at;
    };
    this.a = make("aA", 3);
    this.b = make("aB", 4);
    this.c = make("aC", 4);
    g.instanceCount = 0;
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          #include <common>
          #include <logdepthbuf_pars_vertex>
          attribute vec3 aA; attribute vec4 aB; attribute vec4 aC; varying vec2 vP; varying vec4 vC; varying float vNear;
          void main() {
            vec3 a = (modelViewMatrix * vec4(aA, 1.0)).xyz, b = (modelViewMatrix * vec4(aB.xyz, 1.0)).xyz;
            vec3 p = mix(a, b, position.x);
            vec3 side = cross(b - a, p);
            side /= max(length(side), 1e-6);
            // Never thinner than about a pixel, or a far bolt would flicker.
            float w = max(aB.w, -p.z * 0.0011);
            p += side * position.y * w;
            vP = position.xy; vC = aC;
            // Close to the eye a line would fill the view, the sooner the thicker it is.
            vNear = -p.z / (0.6 + aB.w * 12.0);
            vec4 mvPosition = vec4(p, 1.0);
            gl_Position = projectionMatrix * mvPosition;
            #include <logdepthbuf_vertex>
          }`,
        fragmentShader: /* glsl */ `
          #include <common>
          #include <logdepthbuf_pars_fragment>
          varying vec2 vP; varying vec4 vC; varying float vNear;
          void main() {
            #include <logdepthbuf_fragment>
            // With multisampling vP.y can pass 1 at the edge, and pow() of a negative number is not a number on many cards.
            float r = abs(vP.y);
            float core = smoothstep(0.42, 0.1, r);
            float halo = pow(max(1.0 - r, 0.0), 2.6);
            float ends = vC.a > 0.5 ? smoothstep(0.0, 0.3, vP.x) * smoothstep(1.0, 0.94, vP.x) : 1.0;
            gl_FragColor = vec4((vC.rgb * halo + vec3(1.0) * dot(vC.rgb, vec3(0.34)) * core) * ends * smoothstep(0.15, 1.0, vNear), 1.0);
          }`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 13;
  }

  /** Everything added until the next call is stored relative to `eye`. */
  begin(eye: THREE.Vector3): void {
    this.mesh.position.copy(eye);
    this.n = 0;
  }

  /** `width` is half the drawn width. `tapered` fades the tail, for things that fly. */
  add(a: P, b: P, width: number, color: THREE.Color, power: number, tapered = false): void {
    if (this.n >= this.max) return;
    const i = this.n++;
    const o = this.mesh.position;
    this.a.setXYZ(i, a.x - o.x, a.y - o.y, a.z - o.z);
    this.b.setXYZW(i, b.x - o.x, b.y - o.y, b.z - o.z, width);
    this.c.setXYZW(i, color.r * power, color.g * power, color.b * power, tapered ? 1 : 0);
  }

  end(): void {
    this.mesh.geometry.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    for (const at of [this.a, this.b, this.c]) at.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
