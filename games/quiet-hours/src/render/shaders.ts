import * as THREE from "three";

export interface CharcoalSharedUniforms {
  uTime: { value: number };
  uPaperColor: { value: THREE.Color };
  uInkColor: { value: THREE.Color };
  uWashColor: { value: THREE.Color };
  uAccentColor: { value: THREE.Color };
  uFogColor: { value: THREE.Color };
  uFogDensity: { value: number };
  uLanternPos: { value: THREE.Vector3 };
  uLanternColor: { value: THREE.Color };
  uLanternPower: { value: number };
  uReducedMotion: { value: number };
  uHighContrast: { value: number };
}

export function createSharedUniforms(): CharcoalSharedUniforms {
  return {
    uTime: { value: 0 },
    uPaperColor: { value: new THREE.Color("#f2ece1") },
    uInkColor: { value: new THREE.Color("#2b323b") },
    uWashColor: { value: new THREE.Color("#6d7f94") },
    uAccentColor: { value: new THREE.Color("#d9a24e") },
    uFogColor: { value: new THREE.Color("#e8e1d5") },
    uFogDensity: { value: 0.022 },
    uLanternPos: { value: new THREE.Vector3(-0.35, 1.4, 1.7) },
    uLanternColor: { value: new THREE.Color("#ffd07a") },
    uLanternPower: { value: 1.0 },
    uReducedMotion: { value: 0.0 },
    uHighContrast: { value: 0.0 },
  };
}

/** Procedural cotton-paper + Munsell sky dome with subtle grain & horizon fog. */
export function createPaperSkyMaterial(shared: CharcoalSharedUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: shared.uTime,
      uPaperColor: shared.uPaperColor,
      uInkColor: shared.uInkColor,
      uWashColor: shared.uWashColor,
      uAccentColor: shared.uAccentColor,
      uReducedMotion: shared.uReducedMotion,
      uWarmth: { value: 0.25 },
      uVignette: { value: 0.35 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uPaperColor;
      uniform vec3 uInkColor;
      uniform vec3 uWashColor;
      uniform vec3 uAccentColor;
      uniform float uReducedMotion;
      uniform float uWarmth;
      uniform float uVignette;
      varying vec3 vWorldDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
        float drift = uTime * 0.015 * (1.0 - uReducedMotion * 0.85);

        // Cotton paper tooth & soft horizontal wash bands
        vec2 uv = vec2(atan(dir.z, dir.x) * 2.2, dir.y * 5.0);
        float fibre = noise(uv * 16.0) * 0.5 + noise(uv * 38.0 + vec2(3.1, 7.2)) * 0.5;
        float clouds = noise(uv * 2.1 + vec2(drift, 0.0)) * 0.65 + noise(uv * 4.5 - vec2(drift * 0.7, 0.0)) * 0.35;

        // Horizon wash blends softly into sky paper
        vec3 skyTop = mix(uPaperColor, uWashColor, 0.24 - uWarmth * 0.14);
        vec3 horizonCol = mix(uPaperColor, uAccentColor, uWarmth * 0.32 + 0.06);
        vec3 col = mix(horizonCol, skyTop, smoothstep(0.46, 0.92, h));

        // Subtle charcoal wash cloud wisps
        col = mix(col, mix(uWashColor, uInkColor, 0.18), smoothstep(0.56, 0.88, clouds) * smoothstep(0.45, 0.85, h) * 0.22);

        // Subtle distant dawn sun disk ahead (-Z)
        float sunDot = max(0.0, dot(dir, normalize(vec3(0.0, 0.14, -1.0))));
        col += uAccentColor * pow(sunDot, 12.0) * (0.14 + uWarmth * 0.34);

        // Lower fog band below horizon
        col = mix(col, mix(uPaperColor, uWashColor, 0.28), smoothstep(0.5, 0.2, h) * 0.48);

        // Cotton paper grain
        col += (fibre - 0.5) * 0.036;

        // Gentle atmospheric edge darken
        col = mix(col, uInkColor, smoothstep(0.75, 1.0, h) * uVignette * 0.18);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export interface CharcoalMeshOptions {
  color: string;
  wash?: number; // 0 = mostly paper, 1 = strong gouache fill
  opacity?: number;
  hatchScale?: number;
  drawStart?: number; // normalized stagger start
  doubleSide?: boolean;
  emissive?: string;
  emissiveStrength?: number;
}

/**
 * Tri-tone cross-hatched charcoal-on-cotton-paper shader with animated 3-stage self-drawing reveal:
 * 0.00..0.42: sketchy charcoal construction edge
 * 0.42..0.75: directional cross-hatch shading fills in
 * 0.75..1.00: subtle Munsell gouache watercolour wash settles
 */
export function createCharcoalMeshMaterial(
  shared: CharcoalSharedUniforms,
  opts: CharcoalMeshOptions,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    transparent: (opts.opacity ?? 1) < 0.999 || true,
    uniforms: {
      uTime: shared.uTime,
      uPaperColor: shared.uPaperColor,
      uInkColor: shared.uInkColor,
      uAccentColor: shared.uAccentColor,
      uFogColor: shared.uFogColor,
      uFogDensity: shared.uFogDensity,
      uLanternPos: shared.uLanternPos,
      uLanternColor: shared.uLanternColor,
      uLanternPower: shared.uLanternPower,
      uReducedMotion: shared.uReducedMotion,
      uHighContrast: shared.uHighContrast,
      uBaseColor: { value: new THREE.Color(opts.color) },
      uEmissive: { value: new THREE.Color(opts.emissive ?? "#000000") },
      uEmissiveStrength: { value: opts.emissiveStrength ?? 0 },
      uWash: { value: opts.wash ?? 0.65 },
      uOpacity: { value: opts.opacity ?? 1.0 },
      uHatchScale: { value: opts.hatchScale ?? 28.0 },
      uDrawProgress: { value: 1.0 },
      uHover: { value: 0.0 },
      uBloom: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec2 vUv;
      varying float vFogDist;
      varying float vLocalY;

      void main() {
        vUv = uv;
        vLocalY = position.y;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vec4 mv = viewMatrix * wp;
        vFogDist = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uPaperColor;
      uniform vec3 uInkColor;
      uniform vec3 uAccentColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform vec3 uLanternPos;
      uniform vec3 uLanternColor;
      uniform float uLanternPower;
      uniform float uReducedMotion;
      uniform float uHighContrast;
      uniform vec3 uBaseColor;
      uniform vec3 uEmissive;
      uniform float uEmissiveStrength;
      uniform float uWash;
      uniform float uOpacity;
      uniform float uHatchScale;
      uniform float uDrawProgress;
      uniform float uHover;
      uniform float uBloom;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec2 vUv;
      varying float vFogDist;
      varying float vLocalY;

      float hash(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.5);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        float dp = clamp(uDrawProgress, 0.0, 1.0);
        if (dp <= 0.005) discard;

        // Sketchy organic sweep mask so geometry draws itself in bottom-to-top with charcoal tooth
        float tooth = noise(vWorldPos.xz * 2.4 + vWorldPos.xy * 1.9);
        float revealCoord = clamp((vLocalY + 2.2) * 0.22 + tooth * 0.2, 0.0, 1.0);
        float edge = dp * 1.28;
        float drawMask = dp >= 0.995 ? 1.0 : (1.0 - smoothstep(edge - 0.26, edge + 0.02, revealCoord));
        if (dp < 0.995 && drawMask < 0.04) discard;

        // Fresh wet-charcoal leading edge line where sketching is happening right now
        float sketchEdge = (dp < 0.995) ? (1.0 - smoothstep(0.0, 0.14, abs(revealCoord - (edge - 0.12)))) : 0.0;

        vec3 n = normalize(vWorldNormal);
        vec3 sunDir = normalize(vec3(0.42, 0.78, 0.45));
        float ndl = dot(n, sunDir) * 0.5 + 0.5;

        // Mara's warm handheld lantern light pool
        vec3 toLantern = uLanternPos - vWorldPos;
        float lDist = length(toLantern);
        vec3 lDir = toLantern / max(lDist, 0.001);
        float lAtten = uLanternPower / (1.0 + lDist * lDist * 0.095);
        float lNdl = max(0.0, dot(n, lDir)) * 0.75 + 0.25;
        float lanternLight = lAtten * lNdl;

        float lum = clamp(ndl * 0.74 + lanternLight * 0.56, 0.0, 1.2);

        // Screen-space cross-hatching with subtle animated ink boil
        float boil = floor(uTime * 5.0 * (1.0 - uReducedMotion * 0.9)) * 0.13;
        vec2 hatchUv = (gl_FragCoord.xy / max(uHatchScale, 8.0)) + vec2(boil * 0.08, 0.0);
        float h1 = sin((hatchUv.x + hatchUv.y) * 18.0 + tooth * 1.8) * 0.5 + 0.5;
        float h2 = sin((hatchUv.x - hatchUv.y) * 19.0 - tooth * 1.6) * 0.5 + 0.5;

        float hatchStage = smoothstep(0.28, 0.68, dp);
        float washStage = smoothstep(0.55, 1.0, dp) * uWash;

        float hatchShadow = 0.0;
        if (lum < 0.64) {
          hatchShadow += (1.0 - smoothstep(0.24, 0.48, h1)) * (0.64 - lum) * 1.25;
        }
        if (lum < 0.36) {
          hatchShadow += (1.0 - smoothstep(0.22, 0.44, h2)) * (0.36 - lum) * 1.6;
        }
        hatchShadow = clamp(hatchShadow * hatchStage * (1.0 + uHighContrast * 0.4), 0.0, 0.85);

        // Blend cotton paper -> gouache wash -> charcoal cross-hatching
        float grain = noise(gl_FragCoord.xy * 0.24);
        vec3 baseWash = mix(uPaperColor, uBaseColor, washStage);
        // Subtle shade variation from light
        vec3 shaded = mix(mix(baseWash, uInkColor, 0.32), baseWash, clamp(lum, 0.0, 1.0));
        // Add warm lantern ochre glow pool
        shaded += uLanternColor * lanternLight * 0.34;
        // Overlay crisp charcoal hatching
        vec3 col = mix(shaded, uInkColor, hatchShadow * 0.72);
        // Hover & completion bloom
        col = mix(col, uAccentColor, clamp(uHover * 0.46 + uBloom * 0.58, 0.0, 0.75));
        col += uEmissive * uEmissiveStrength;
        // Sketching edge drawn in rich dark charcoal
        col = mix(col, uInkColor, sketchEdge * 0.88);
        // Paper grain
        col += (grain - 0.5) * 0.032;

        // Atmospheric coastal fog
        float fogAmt = 1.0 - exp(-pow(vFogDist * uFogDensity, 1.45));
        col = mix(col, uFogColor, clamp(fogAmt, 0.0, 0.94));

        float alpha = uOpacity * (dp < 0.995 ? max(drawMask, sketchEdge * 0.95) : 1.0);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/** Stroke-by-stroke animated charcoal ink edge line shader. */
export function createInkEdgeMaterial(
  shared: CharcoalSharedUniforms,
  opts?: { color?: string; opacity?: number; jitter?: number },
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: shared.uTime,
      uColor: { value: new THREE.Color(opts?.color ?? "#252930") },
      uFogColor: shared.uFogColor,
      uFogDensity: shared.uFogDensity,
      uReducedMotion: shared.uReducedMotion,
      uOpacity: { value: opts?.opacity ?? 0.85 },
      uJitter: { value: opts?.jitter ?? 0.008 },
      uDrawProgress: { value: 1.0 },
      uHover: { value: 0.0 },
      uAccentColor: shared.uAccentColor,
    },
    vertexShader: /* glsl */ `
      attribute float aOrder;
      uniform float uTime;
      uniform float uReducedMotion;
      uniform float uJitter;
      varying float vOrder;
      varying float vFogDist;

      void main() {
        vOrder = aOrder;
        float boil = floor(uTime * 6.0 * (1.0 - uReducedMotion * 0.92));
        float j = sin(position.x * 13.7 + position.y * 9.3 + position.z * 17.1 + boil * 2.1) * uJitter * (1.0 - uReducedMotion * 0.85);
        vec3 p = position + vec3(j, j * 0.6, -j * 0.7);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vFogDist = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 uFogColor;
      uniform vec3 uAccentColor;
      uniform float uFogDensity;
      uniform float uOpacity;
      uniform float uDrawProgress;
      uniform float uHover;
      varying float vOrder;
      varying float vFogDist;

      void main() {
        float dp = clamp(uDrawProgress, 0.0, 1.0);
        if (vOrder > dp * 1.02) discard;
        // Brief fresh charcoal tip brightening while drawing
        float tip = (dp < 0.995) ? smoothstep(dp - 0.14, dp, vOrder) : 0.0;
        vec3 col = mix(uColor, uAccentColor, uHover * 0.62 + tip * 0.35);
        float fogAmt = 1.0 - exp(-pow(vFogDist * uFogDensity, 1.45));
        col = mix(col, uFogColor, clamp(fogAmt, 0.0, 0.9));
        float ordFade = (dp < 0.995) ? (1.0 - smoothstep(dp - 0.08, dp + 0.02, vOrder)) : 1.0;
        gl_FragColor = vec4(col, uOpacity * (0.45 + 0.55 * ordFade));
      }
    `,
  });
}

/** Animated coastal harbour sea shader with undulating ink wave contours & lantern shimmer. */
export function createWaterMaterial(shared: CharcoalSharedUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      uTime: shared.uTime,
      uPaperColor: shared.uPaperColor,
      uInkColor: shared.uInkColor,
      uWashColor: shared.uWashColor,
      uAccentColor: shared.uAccentColor,
      uFogColor: shared.uFogColor,
      uFogDensity: shared.uFogDensity,
      uLanternPos: shared.uLanternPos,
      uLanternColor: shared.uLanternColor,
      uReducedMotion: shared.uReducedMotion,
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uReducedMotion;
      varying vec3 vWorldPos;
      varying float vFogDist;
      void main() {
        vec3 p = position;
        float t = uTime * (1.0 - uReducedMotion * 0.78);
        p.y += sin(p.x * 0.32 + t * 1.1) * 0.08 + cos(p.z * 0.41 + t * 0.9) * 0.06;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        vec4 mv = viewMatrix * wp;
        vFogDist = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uPaperColor;
      uniform vec3 uInkColor;
      uniform vec3 uWashColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform vec3 uLanternPos;
      uniform vec3 uLanternColor;
      uniform float uReducedMotion;
      varying vec3 vWorldPos;
      varying float vFogDist;

      void main() {
        float t = uTime * (1.0 - uReducedMotion * 0.75);
        float ripple = sin(vWorldPos.z * 1.65 + sin(vWorldPos.x * 0.45 + t) * 1.3 + t * 0.85);
        float contour = smoothstep(0.84, 0.96, ripple);
        float fine = smoothstep(0.9, 0.99, sin(vWorldPos.x * 0.8 - vWorldPos.z * 1.2 - t * 1.1));
        vec3 base = mix(uWashColor, uPaperColor, 0.42);
        vec3 col = mix(base, uInkColor, (contour * 0.48 + fine * 0.2));

        // Warm lantern reflection trail across the water
        vec2 toL = vWorldPos.xz - uLanternPos.xz;
        float lGlow = exp(-dot(toL, toL) * 0.018);
        col += uLanternColor * lGlow * (0.18 + contour * 0.25);

        float fogAmt = 1.0 - exp(-pow(vFogDist * uFogDensity, 1.45));
        col = mix(col, uFogColor, clamp(fogAmt, 0.0, 0.96));
        gl_FragColor = vec4(col, 0.9);
      }
    `,
  });
}

/** Volumetric lighthouse beam cone shader. */
export function createBeamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color("#ffe39a") },
      uOpacity: { value: 0.28 },
      uHot: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uHot;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float fresnel = pow(abs(dot(normalize(vNormal), normalize(vViewDir))), 0.85);
        float along = smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.1, vUv.y);
        vec3 col = mix(uColor, vec3(0.95, 0.58, 0.42), uHot);
        gl_FragColor = vec4(col, fresnel * along * uOpacity);
      }
    `,
  });
}

/** Soft glowing charcoal/ember/rain particle shader. */
export function createParticleMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aAlpha;
      attribute vec3 aColor;
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        vAlpha = aAlpha;
        vColor = aColor;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(aSize * (260.0 / max(-mv.z, 0.6)), 1.5, 42.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        vec2 c = gl_PointCoord - vec2(0.5);
        float d = length(c);
        if (d > 0.5) discard;
        float soft = smoothstep(0.5, 0.08, d);
        gl_FragColor = vec4(vColor, vAlpha * soft);
      }
    `,
  });
}
