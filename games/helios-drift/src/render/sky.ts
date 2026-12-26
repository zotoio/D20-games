import { SeededRng } from "@demos/core";
import * as THREE from "three";
import { AIR, AIR_UNIFORMS, shared } from "./air.ts";
import type { Library } from "./materials.ts";

/** How a far world is drawn before anybody gets near it. */
export interface Orb {
  /** It has moons, and fills their skies. */
  looms: boolean;
  tint: number;
  second: number;
  /** 0 a rocky ball with patches, 1 bands. */
  bands: number;
  /** Outer edge of the rings in radii, or 0. */
  ring: number;
  air: number;
}

const DEEP = -20;

/** The far field: a galaxy, stars, the sun and the other worlds. It follows the eye and turns with the place. */
export class Sky {
  readonly group = new THREE.Group();
  private readonly stars: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly back: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private readonly orbs = new Map<string, THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>>();
  private readonly quad = new THREE.PlaneGeometry(2, 2);
  private readonly noise: THREE.Texture;
  private readonly pixel = { value: 1 };
  /** Radians the star field is turned about y in this place. */
  yaw = 0;

  constructor(lib: Library, seed: number) {
    this.noise = lib.noise;
    this.back = new THREE.Mesh(
      new THREE.SphereGeometry(1, 48, 32),
      new THREE.ShaderMaterial({
        uniforms: { tNoise: { value: lib.noise }, uSun: shared.uSun, uTurn: { value: new THREE.Matrix3() }, uSunColor: shared.uSunColor },
        side: THREE.BackSide,
        depthTest: false,
        depthWrite: false,
        vertexShader: `varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D tNoise; uniform vec3 uSun; uniform mat3 uTurn; uniform vec3 uSunColor;
          varying vec3 vD;
          vec4 around(vec3 d, float k) {
            vec3 w = pow(abs(d), vec3(4.0)); w /= w.x + w.y + w.z;
            vec3 p = d * k;
            return texture2D(tNoise, p.zy) * w.x + texture2D(tNoise, p.xz + 0.3) * w.y + texture2D(tNoise, p.xy + 0.6) * w.z;
          }
          void main() {
            vec3 v = normalize(vD);
            vec3 d = uTurn * v;
            // The galaxy: a tilted band with dark molecular dust rifts, warm core, and subtle emission nebulae.
            vec3 axis = normalize(vec3(0.42, 0.82, -0.38));
            float lat = dot(d, axis);
            vec4 a = around(d, 0.75), b = around(d, 2.6), cN = around(d + vec3(0.14, -0.22, 0.31), 5.8);
            float warp = (a.r - 0.5) * 0.68 + (b.g - 0.5) * 0.22;
            float across = lat * 3.3 + warp, lane = lat * 7.6 + (a.g - 0.5) * 1.25, wide = lat * 2.4;
            float band = exp(-across * across * 2.1);
            float dust = smoothstep(0.36, 0.68, b.g * 0.52 + a.g * 0.32 + cN.r * 0.28) * exp(-lane * lane);
            float core = pow(max(dot(d, normalize(vec3(-0.78, 0.55, 0.32))), 0.0), 4.5);
            vec3 col = mix(vec3(0.018, 0.024, 0.038), vec3(0.072, 0.056, 0.040), core) * band * (0.42 + b.r * 0.72 + cN.b * 0.26) * (1.0 - dust * 0.86);
            // Subtle rose H-alpha and deep teal reflection nebulae tucked along the galactic plane.
            float neb1 = smoothstep(0.52, 0.86, a.b * 0.4 + b.r * 0.65) * band;
            float neb2 = smoothstep(0.56, 0.88, cN.g * 0.5 + a.r * 0.55) * exp(-wide * wide);
            col += vec3(0.026, 0.011, 0.019) * neb1 * 0.55 + vec3(0.008, 0.019, 0.028) * neb2 * 0.45;
            col += vec3(0.0014, 0.0018, 0.0026);
            // The star: a hard disc, luminous corona, wide optical scatter, and delicate cross-diffraction glint.
            float c = dot(v, uSun);
            float ang = acos(clamp(c, -1.0, 1.0));
            float disc = smoothstep(0.0124, 0.0110, ang);
            float corona = 0.0014 / (ang * ang + 0.00038) * 0.16 + exp(-ang * 28.0) * 0.88 + exp(-ang * 6.5) * 0.045;
            vec3 sR = normalize(cross(abs(uSun.y) > 0.99 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0), uSun));
            vec3 sU = cross(uSun, sR);
            float sx = dot(v, sR), sy = dot(v, sU);
            float spike = (exp(-abs(sy) * 165.0) * exp(-abs(sx) * 14.0) + exp(-abs(sx) * 165.0) * exp(-abs(sy) * 14.0)) * smoothstep(0.25, 0.98, c) * 0.24;
            col += uSunColor * (disc * 56.0 + corona + spike);
            gl_FragColor = vec4(col, 1.0);
          }`,
      }),
    );
    this.back.frustumCulled = false;
    this.back.renderOrder = DEEP;

    const rng = new SeededRng(seed).fork("stars");
    const n = 7600;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const size = new Float32Array(n);
    const axis = new THREE.Vector3(0.42, 0.82, -0.38).normalize();
    const v = new THREE.Vector3();
    const c = new THREE.Color();
    // O/B/A/F/G/K/M spectral classes give realistic colour variety across the starfield.
    const spectra: [number, number, number][] = [
      [0.68, 0.82, 1.0],
      [0.82, 0.90, 1.0],
      [0.98, 0.98, 1.0],
      [1.0, 0.95, 0.86],
      [1.0, 0.87, 0.68],
      [1.0, 0.72, 0.50],
    ];
    for (let i = 0; i < n; i++) {
      do v.set(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1));
      while (v.lengthSq() > 1 || v.lengthSq() < 0.01);
      v.normalize();
      // Over half of them crowd towards the galaxy's plane.
      if (i % 9 < 5) v.addScaledVector(axis, -v.dot(axis) * rng.range(0.58, 0.96)).normalize();
      v.toArray(pos, i * 3);
      const m = rng.next() ** 7.5;
      const spec = spectra[Math.floor(rng.next() ** 1.15 * spectra.length)]!;
      c.setRGB(spec[0], spec[1], spec[2]).multiplyScalar(0.11 + m * 2.9 + rng.next() * 0.16);
      c.toArray(col, i * 3);
      size[i] = 1.0 + m * 2.5;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.setAttribute("size", new THREE.BufferAttribute(size, 1));
    this.stars = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        uniforms: { uTurn: this.back.material.uniforms.uTurn!, uPixel: this.pixel },
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          attribute vec3 color; attribute float size; varying vec3 vC; uniform mat3 uTurn; uniform float uPixel;
          void main() {
            vC = color;
            gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * (position * uTurn) * 10.0, 1.0);
            gl_PointSize = size * uPixel;
          }`,
        fragmentShader: `varying vec3 vC; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; float core = pow(max(0.0, 1.0 - r), 2.5); float halo = pow(max(0.0, 1.0 - r), 1.15) * 0.34; gl_FragColor = vec4(vC * (core * 1.85 + halo), 1.0); }`,
      }),
    );
    this.stars.frustumCulled = false;
    this.stars.renderOrder = DEEP + 1;
    this.group.add(this.back, this.stars);
  }

  add(id: string, o: Orb): void {
    // Drawn over the daylight that hides stars and small worlds, so only haze dims it.
    const { looms } = o;
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        tNoise: { value: this.noise },
        uDir: { value: new THREE.Vector3(0, 0, 1) },
        /** Angular radius, and how far out the quad reaches in radii. */
        uSize: { value: new THREE.Vector2(0.01, o.ring > 0 ? o.ring * 1.05 : 1.12) },
        uLight: { value: new THREE.Vector3(1, 0, 0) },
        uA: { value: new THREE.Color(o.tint) },
        uB: { value: new THREE.Color(o.second) },
        uShape: { value: new THREE.Vector3(o.bands, o.ring, o.air) },
        uPhase: { value: 0 },
        ...shared,
      },
      defines: looms ? { LOOMS: "" } : {},
      transparent: looms,
      // The quad's axes are left-handed as seen from the eye.
      side: THREE.DoubleSide,
      // The small ones are blended but not marked transparent, which would draw them after the ship and over it.
      blending: THREE.CustomBlending,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      depthTest: looms,
      depthWrite: false,
      vertexShader: /* glsl */ `
        uniform vec3 uDir; uniform vec2 uSize; varying vec2 vQ; varying vec3 vU; varying vec3 vR; varying vec3 vP;
        void main() {
          vR = normalize(cross(abs(uDir.y) > 0.99 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0), uDir));
          vU = cross(uDir, vR);
          vQ = position.xy * uSize.y;
          vec3 p = uDir + (vR * vQ.x + vU * vQ.y) * tan(uSize.x);
          vP = p;
          gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * p * 10.0, 1.0);
          #ifdef LOOMS
            gl_Position.z = gl_Position.w * 0.999999;
          #endif
        }`,
      fragmentShader: /* glsl */ `
        ${AIR_UNIFORMS}
        uniform sampler2D tNoise; uniform vec3 uDir; uniform vec2 uSize; uniform vec3 uLight; uniform vec3 uA; uniform vec3 uB; uniform vec3 uShape; uniform float uPhase;
        varying vec2 vQ; varying vec3 vU; varying vec3 vR; varying vec3 vP;
        const vec3 AX = vec3(0.32, 0.92, 0.22);
        #ifdef LOOMS
          ${AIR}
        #endif
        void main() {
          float r2 = dot(vQ, vQ);
          vec4 o = vec4(0.0);
          vec3 axis = normalize(AX);
          float aa = fwidth(vQ.x) * 1.5;
          float disc = smoothstep(1.0 + aa, 1.0 - aa, r2);
          if (r2 < 1.0 + aa) {
            vec3 n = normalize(vR * vQ.x + vU * vQ.y - uDir * sqrt(max(0.0, 1.0 - r2)));
            float lat = dot(n, axis);
            vec3 e = normalize(cross(axis, vec3(0.0, 0.0, 1.0)));
            float lon = atan(dot(n, cross(axis, e)), dot(n, e)) / 6.28318;
            vec4 t = texture2D(tNoise, vec2(lon * 2.0 + uPhase, lat * 0.9));
            vec4 eddy = texture2D(tNoise, vec2(lon * 5.0 - uPhase * 1.6, lat * 3.2 + t.r * 0.14));
            float bent = lat * 5.5 + (t.r - 0.5) * 0.26 * uShape.x + (eddy.g - 0.5) * 0.12 * uShape.x;
            float band = texture2D(tNoise, vec2(0.13 + t.g * 0.05, bent * 0.24)).g;
            float fineBand = texture2D(tNoise, vec2(0.41 + eddy.r * 0.04, bent * 0.62)).b;
            float belt = (lat + 0.22) * 5.5;
            float storm = smoothstep(0.66, 0.86, eddy.a) * exp(-belt * belt) * uShape.x;
            float patches = smoothstep(0.42, 0.6, t.r * 0.7 + t.g * 0.35);
            vec3 col = mix(uA, uB, mix(patches, smoothstep(0.28, 0.72, band * 0.72 + fineBand * 0.28), uShape.x)) * (0.76 + 0.44 * t.b);
            col = mix(col, mix(uA, vec3(0.92, 0.54, 0.32), 0.55), storm * 0.75);
            float l = dot(n, uLight);
            float shade = 1.0;
            if (uShape.y > 0.0) {
              // The rings' shadow on the clouds.
              float k = dot(-n, axis) / dot(uLight, axis);
              float rr = length(n + uLight * k);
              if (k > 0.0) shade = 1.0 - 0.68 * smoothstep(1.35, 1.45, rr) * smoothstep(uShape.y, uShape.y - 0.1, rr);
            }
            float rim = pow(max(1.0 - max(0.0, -dot(n, uDir)), 0.0), 3.0);
            float litDay = smoothstep(-0.08, 0.92, l);
            vec3 limbGlow = mix(uA, vec3(0.88, 0.94, 1.0), 0.38) * rim * uShape.z * smoothstep(-0.22, 0.52, l) * 1.15;
            vec3 ringShine = col * (uShape.y > 0.0 ? 0.065 : 0.008);
            col = col * litDay * 1.85 * shade + limbGlow + ringShine;
            o = vec4(col * uSunColor, disc);
          } else if (uShape.z > 0.05 && r2 < 1.12) {
            // Subtle outer atmospheric scattering halo hugging the sunlit planetary limb.
            vec3 limbN = normalize(vR * vQ.x + vU * vQ.y);
            float halo = exp(-(sqrt(r2) - 1.0) * 34.0) * smoothstep(-0.15, 0.65, dot(limbN, uLight)) * uShape.z * 0.55;
            o = vec4(mix(uA, vec3(0.82, 0.9, 1.0), 0.4) * uSunColor * 1.2, clamp(halo, 0.0, 0.55));
          }
          if (uShape.y > 0.0) {
            // Where the ray through this point crosses the ring plane, for an eye very far away.
            vec3 p = vR * vQ.x + vU * vQ.y;
            float k = -dot(p, axis) / dot(uDir, axis);
            vec3 q = p + uDir * k;
            float rr = length(q);
            bool front = k < 0.0 || r2 > 1.0;
            if (rr > 1.35 && rr < uShape.y && front) {
              float x = (rr - 1.35) / (uShape.y - 1.35);
              float d = texture2D(tNoise, vec2(x * 0.75, 0.31)).g * texture2D(tNoise, vec2(x * 3.6, 0.77)).b * 2.35;
              float fineRing = 0.78 + 0.28 * sin(x * 84.0);
              float cassini = 1.0 - 0.92 * smoothstep(0.032, 0.0, abs(x - 0.62));
              float encke = 1.0 - 0.75 * smoothstep(0.012, 0.0, abs(x - 0.86));
              d *= fineRing * smoothstep(0.0, 0.05, x) * smoothstep(1.0, 0.92, x) * cassini * encke;
              float s = dot(q, uLight);
              float shadow = s < 0.0 && length(q - uLight * s) < 1.0 ? 0.06 : 1.0;
              vec3 ringTint = mix(uA, vec3(0.88, 0.82, 0.72), 0.52 + 0.16 * sin(x * 19.0));
              vec4 ring = vec4(ringTint * shadow * 1.15 * uSunColor, clamp(d, 0.0, 0.92));
              o.rgb = mix(o.rgb * o.a, ring.rgb, ring.a) / max(ring.a + o.a * (1.0 - ring.a), 0.001);
              o.a = ring.a + o.a * (1.0 - ring.a);
            }
          }
          #ifdef LOOMS
            if (uR > 0.0) {
              // Foreground atmospheric transmittance & veil: keeps the solid disc 100% opaque over stars
              // while giving the looming giant unmistakable dramatic presence and smooth horizon mist fade.
              vec3 through;
              vec3 air = airlight(cameraPosition, normalize(vP), 1e9, 14, through);
              float horizon = 1.0 - clamp((through.r + through.g + through.b) * 0.333, 0.0, 1.0);
              float veil = mix(1.0, mix(0.38, 0.80, horizon * horizon), disc);
              o.rgb = o.rgb * mix(through, vec3(1.0), 0.52) + air * veil;
            }
          #endif
          if (o.a < 0.003) discard;
          gl_FragColor = o;
        }`,
    });
    const m = new THREE.Mesh(this.quad, mat);
    m.frustumCulled = false;
    // Just after the sky shell, before the clouds.
    m.renderOrder = looms ? 5.2 : DEEP + 2;
    this.group.add(m);
    this.orbs.set(id, m);
  }

  /** Puts a far world in the sky, in the place's own axes. Angles in radians. */
  place(id: string, dir: THREE.Vector3, radius: number, light: THREE.Vector3, visible: boolean): void {
    const m = this.orbs.get(id)!;
    m.visible = visible;
    if (!visible) return;
    const u = m.material.uniforms;
    (u.uDir!.value as THREE.Vector3).copy(dir);
    (u.uLight!.value as THREE.Vector3).copy(light);
    u.uSize!.value.x = Math.min(1.2, radius);
    u.uPhase!.value = (shared.uTime.value * 0.0004) % 1;
  }

  update(pixelRatio: number): void {
    this.pixel.value = pixelRatio * 1.35;
    // Column order, and three's own `set` takes rows.
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    (this.back.material.uniforms.uTurn!.value as THREE.Matrix3).set(c, 0, s, 0, 1, 0, -s, 0, c);
  }

  dispose(): void {
    this.back.geometry.dispose();
    this.back.material.dispose();
    this.stars.geometry.dispose();
    this.stars.material.dispose();
    this.quad.dispose();
    for (const o of this.orbs.values()) o.material.dispose();
  }
}

/** A crisp HDR environment scene that canopies, visors, hulls, lenses and cabins reflect. Rebuilt when the light changes. */
export class Surroundings {
  private readonly pmrem: THREE.PMREMGenerator;
  private readonly scene = new THREE.Scene();
  private readonly dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private target: THREE.WebGLRenderTarget | null = null;
  private readonly room: THREE.WebGLRenderTarget;

  constructor(renderer: THREE.WebGLRenderer) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(10, 48, 32),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uUp: { value: new THREE.Vector3(0, 1, 0) },
          uSunD: { value: new THREE.Vector3(1, 0, 0) },
          uSunC: { value: new THREE.Color() },
          uTop: { value: new THREE.Color() },
          uEdge: { value: new THREE.Color() },
          uGround: { value: new THREE.Color() },
          uSpace: { value: 1 },
          uDay: { value: 1 },
          uCloud: { value: 0 },
        },
        vertexShader: `varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uUp; uniform vec3 uSunD; uniform vec3 uSunC; uniform vec3 uTop; uniform vec3 uEdge; uniform vec3 uGround;
          uniform float uSpace; uniform float uDay; uniform float uCloud;
          varying vec3 vD;
          float hash31(vec3 p) {
            p = fract(p * 0.3183099 + 0.1);
            p *= 17.0;
            return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
          }
          void main() {
            vec3 d = normalize(vD);
            float h = dot(d, uUp);
            float sunDot = dot(d, uSunD);
            // Planetary sky + bright horizon scatter + sunlit terrain albedo below.
            vec3 sky = h > 0.0
              ? mix(uEdge, uTop, pow(max(h, 0.0), 0.52))
              : mix(uEdge * 0.85, uGround, smoothstep(0.0, 0.18, -h));
            // Subtle sunlit horizon band and procedural high-altitude cloud reflections on planet surfaces.
            float horizonBand = exp(-abs(h) * 9.0) * (1.0 - uSpace);
            sky += (uEdge * 0.55 + uSunC * 0.22 * smoothstep(-0.2, 0.9, sunDot)) * horizonBand * uDay;
            if (uCloud > 0.02 && h > 0.04) {
              vec3 q = d * 6.0;
              float cWave = sin(q.x * 2.1 + q.z * 1.4) * cos(q.z * 2.6 - q.x * 1.2) * 0.5 + 0.5;
              float cPatch = smoothstep(0.42, 0.86, cWave) * smoothstep(0.04, 0.32, h) * uCloud * (1.0 - uSpace);
              sky = mix(sky, mix(uEdge * 1.4, uSunC * 0.95, 0.45) * max(uDay, 0.15), cPatch * 0.55);
            }
            // Ground directional shading so visors and hulls reflect crisp bright horizon vs darker underfoot shadows.
            if (h < 0.0) {
              float gLit = 0.65 + 0.55 * smoothstep(-0.3, 0.7, sunDot);
              sky *= gLit;
            }
            // Space reflections: Milky Way galactic belt, cool/warm nebula wash, pinpoint stars & planet limb bounce below.
            if (uSpace > 0.05) {
              vec3 gAxis = normalize(vec3(0.42, 0.82, -0.38));
              float lat = dot(d, gAxis);
              float across = lat * 3.1;
              float band = exp(-across * across * 1.9);
              float rift = 0.55 + 0.45 * sin(d.x * 9.0 + d.z * 7.0) * cos(d.y * 8.0 - d.x * 5.0);
              vec3 neb = mix(vec3(0.07, 0.13, 0.21), vec3(0.24, 0.17, 0.11), smoothstep(-0.3, 0.6, d.x)) * band * rift * 0.95;
              // Crisp star specular glints for metallic hulls & canopies in orbit.
              float st = hash31(floor(d * 46.0));
              float glint = smoothstep(0.986, 0.999, st) * 3.2;
              // Sunlit planetary hemisphere reflection from the world below in orbit.
              float below = smoothstep(0.08, -0.45, h);
              float low = (h + 0.08) * 7.5;
              float limb = exp(-low * low);
              vec3 planetFill = (uGround * 1.45 + uEdge * 0.65) * below * (0.35 + 0.65 * max(0.0, dot(uUp, uSunD) + 0.35));
              vec3 limbGlow = (uEdge * 1.8 + uSunC * 0.25) * limb * 0.85;
              vec3 spaceCol = vec3(0.015, 0.022, 0.036) + neb + vec3(0.85, 0.92, 1.0) * glint + planetFill + limbGlow;
              sky = mix(sky, spaceCol, uSpace);
            }
            // Crisp HDR sun disc, specular corona, and wide atmospheric aureole.
            float disc = smoothstep(0.992, 0.9985, sunDot) * 26.0;
            float corona = pow(max(sunDot, 0.0), 48.0) * 2.4 + pow(max(sunDot, 0.0), 8.0) * 0.24;
            sky += uSunC * (disc + corona);
            gl_FragColor = vec4(sky, 1.0);
          }`,
      }),
    );
    this.scene.add(this.dome);
    this.room = this.makeRoom();
  }

  /** A detailed cabin lighting dome with overhead LED strips, forward viewport glow, warm MFD bounce and bulkhead contrast. */
  private makeRoom(): THREE.WebGLRenderTarget {
    const s = new THREE.Scene();
    const box = new THREE.BoxGeometry(1, 1, 1);
    const add = (c: number, k: number, x: number, y: number, z: number, w: number, h: number, d: number, side: THREE.Side = THREE.FrontSide) => {
      const m = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side }));
      m.position.set(x, y, z);
      m.scale.set(w, h, d);
      s.add(m);
    };
    // Dark brushed-steel cabin shell for crisp metallic reflection contrast
    add(0x2d3238, 0.42, 0, 0, 0, 8, 5, 12, THREE.BackSide);
    // Overhead cool-warm aerospace LED strip light banks
    for (const x of [-1.75, 0, 1.75]) {
      add(0xffe7c8, x === 0 ? 4.8 : 3.6, x, 2.38, -0.5, x === 0 ? 0.22 : 0.34, 0.06, 9.2);
    }
    // Cross ceiling structural ribs so overhead reflections break cleanly across glossy canopies & screens
    for (const z of [-4.0, -1.5, 1.0, 3.5]) add(0x16191e, 0.8, 0, 2.32, z, 7.8, 0.16, 0.28);
    // Forward canopy viewport starlight & cool sky wash
    add(0x9ec8e2, 2.2, 0, 0.75, -5.85, 5.6, 2.1, 0.06);
    add(0x6da4c8, 1.1, -3.9, 0.55, -2.5, 0.06, 1.5, 4.2);
    add(0x6da4c8, 1.1, 3.9, 0.55, -2.5, 0.06, 1.5, 4.2);
    // Warm amber MFD & console instrument glow below forward viewport
    add(0xffaa44, 2.3, 0, -0.45, -5.5, 3.4, 0.45, 0.08);
    // Side wall warm utility accent strips
    add(0xffb468, 1.9, -3.88, -0.55, 2.2, 0.05, 0.12, 4.8);
    add(0xffb468, 1.9, 3.88, -0.55, -1.8, 0.05, 0.12, 4.8);
    // Dark deck floor reflection
    add(0x1e2126, 0.38, 0, -2.4, 0, 8, 0.1, 12);
    const t = this.pmrem.fromScene(s, 0.015);
    for (const o of s.children) ((o as THREE.Mesh).material as THREE.Material).dispose();
    box.dispose();
    return t;
  }

  get cabin(): THREE.Texture {
    return this.room.texture;
  }

  render(o: {
    up: THREE.Vector3;
    sun: THREE.Vector3;
    sunColor: THREE.Color;
    top: THREE.Color;
    edge: THREE.Color;
    ground: THREE.Color;
    space: number;
    day: number;
    cloud: number;
  }): THREE.Texture {
    const u = this.dome.material.uniforms;
    u.uUp!.value.copy(o.up);
    u.uSunD!.value.copy(o.sun);
    u.uSunC!.value.copy(o.sunColor);
    u.uTop!.value.copy(o.top);
    u.uEdge!.value.copy(o.edge);
    u.uGround!.value.copy(o.ground);
    u.uSpace!.value = o.space;
    u.uDay!.value = o.day;
    u.uCloud!.value = o.cloud;
    const old = this.target;
    this.target = this.pmrem.fromScene(this.scene, 0.008, 0.1, 100);
    old?.dispose();
    return this.target.texture;
  }

  dispose(): void {
    this.target?.dispose();
    this.room.dispose();
    this.pmrem.dispose();
    this.dome.geometry.dispose();
    this.dome.material.dispose();
  }
}
