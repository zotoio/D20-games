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
  uCameraPos: { value: THREE.Vector3 };
  uWalkRevealFar: { value: number };
  uReducedMotion: { value: number };
  uHighContrast: { value: number };
}

export function createSharedUniforms(): CharcoalSharedUniforms {
  return {
    uTime: { value: 0 },
    uPaperColor: { value: new THREE.Color("#f3ede0") },
    uInkColor: { value: new THREE.Color("#22262e") },
    uWashColor: { value: new THREE.Color("#6e8094") },
    uAccentColor: { value: new THREE.Color("#d9a24e") },
    uFogColor: { value: new THREE.Color("#ebe4d7") },
    uFogDensity: { value: 0.018 },
    uLanternPos: { value: new THREE.Vector3(-0.35, 1.4, 1.7) },
    uLanternColor: { value: new THREE.Color("#ffd078") },
    uLanternPower: { value: 1.0 },
    uCameraPos: { value: new THREE.Vector3(0, 1.62, 1.8) },
    uWalkRevealFar: { value: 28.0 },
    uReducedMotion: { value: 0.0 },
    uHighContrast: { value: 0.0 },
  };
}

/** Procedural cotton-paper + Munsell sky dome with cloud wash & dawn horizon. */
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
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
        float drift = uTime * 0.012 * (1.0 - uReducedMotion * 0.85);

        vec2 uv = vec2(atan(dir.z, dir.x) * 2.4, dir.y * 5.2);
        float clouds = noise(uv * 2.2 + vec2(drift, 0.0)) * 0.65 + noise(uv * 5.1 - vec2(drift * 0.6, 0.0)) * 0.35;
        float streak = noise(vec2(uv.x * 1.4 + drift * 0.4, uv.y * 14.0));

        // Bare cotton-paper sky tinted lightly by emotional Munsell wash
        vec3 skyTop = mix(uPaperColor, uWashColor, 0.28 - uWarmth * 0.14);
        vec3 horizonCol = mix(uPaperColor, uAccentColor, uWarmth * 0.34 + 0.04);
        vec3 col = mix(horizonCol, skyTop, smoothstep(0.45, 0.9, h));

        // Charcoal-rubbed horizontal cloud wash streaks
        float cloudMask = smoothstep(0.5, 0.84, clouds) * smoothstep(0.47, 0.86, h);
        col = mix(col, mix(uWashColor, uInkColor, 0.24), cloudMask * (0.18 + streak * 0.14));

        // Soft glowing horizon sun/moon bloom ahead (-Z)
        float sunDot = max(0.0, dot(dir, normalize(vec3(0.18, 0.14, -1.0))));
        col += uAccentColor * pow(sunDot, 10.0) * (0.12 + uWarmth * 0.38);

        // Soft horizon fog mist band
        col = mix(col, mix(uPaperColor, uWashColor, 0.18), smoothstep(0.52, 0.38, h) * 0.5);

        // Delicate high-sky smudge vignette
        col = mix(col, uInkColor, smoothstep(0.78, 1.0, h) * uVignette * 0.16);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export interface CharcoalMeshOptions {
  color: string;
  wash?: number;
  opacity?: number;
  hatchScale?: number;
  drawStart?: number;
  doubleSide?: boolean;
  emissive?: string;
  emissiveStrength?: number;
  /** Keep first-person rig & near props exempt from walk-forward distance clipping. */
  alwaysDrawn?: boolean;
}

/**
 * Tri-tone charcoal-on-cotton-paper surface shader with dramatic 3-stage self-drawing reveal:
 *   0.00..0.38: bare paper with dark sketching charcoal construction contours ONLY
 *   0.38..0.72: diagonal willow-charcoal hatching sweeps across shaded planes
 *   0.72..1.00: soft Munsell watercolour/gouache wash settles into paper tooth
 * Plus spatial walk-forward reveal so distant forms sketch themselves in as Mara walks closer.
 */
export function createCharcoalMeshMaterial(
  shared: CharcoalSharedUniforms,
  opts: CharcoalMeshOptions,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    transparent: (opts.opacity ?? 1) < 0.999,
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
      uCameraPos: shared.uCameraPos,
      uWalkRevealFar: shared.uWalkRevealFar,
      uReducedMotion: shared.uReducedMotion,
      uHighContrast: shared.uHighContrast,
      uBaseColor: { value: new THREE.Color(opts.color) },
      uEmissive: { value: new THREE.Color(opts.emissive ?? "#000000") },
      uEmissiveStrength: { value: opts.emissiveStrength ?? 0 },
      uWash: { value: opts.wash ?? 0.65 },
      uOpacity: { value: opts.opacity ?? 1.0 },
      uHatchScale: { value: opts.hatchScale ?? 26.0 },
      uDrawProgress: { value: 1.0 },
      uHover: { value: 0.0 },
      uBloom: { value: 0.0 },
      uAlwaysDrawn: { value: opts.alwaysDrawn ? 1.0 : 0.0 },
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
      uniform vec3 uCameraPos;
      uniform float uWalkRevealFar;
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
      uniform float uAlwaysDrawn;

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

        // Organic tooth-broken progress combining chapter draw-on and walk-forward distance reveal
        float tooth = noise(vWorldPos.xz * 2.1 + vWorldPos.xy * 1.7);
        float fineTooth = noise(vWorldPos.xz * 8.5 + vWorldPos.yz * 7.2);
        float distFromCam = length(vWorldPos - uCameraPos);
        float walkFactor = uAlwaysDrawn > 0.5
          ? 1.0
          : (1.0 - smoothstep(uWalkRevealFar * 0.62, uWalkRevealFar, distFromCam + (tooth - 0.5) * 4.5));
        float effDp = clamp(dp * walkFactor, 0.0, 1.0);

        // Stage 1: pure paper + dark sketching leading edge where charcoal meets blank paper
        float revealCoord = clamp((vLocalY + 1.8) * 0.24 + tooth * 0.18 + (vUv.x - 0.5) * 0.1, 0.0, 1.0);
        float sweep = effDp * 1.32;
        float visibleMask = effDp >= 0.99 ? 1.0 : (1.0 - smoothstep(sweep - 0.28, sweep + 0.03, revealCoord));
        if (effDp < 0.99 && visibleMask < 0.04) discard;

        // Distinct 3-stage progression across faces:
        //  stageHatch: charcoal cross-hatch strokes sweep in after the contour line
        //  stageWash:  Munsell gouache color bleeds softly over paper tooth
        float stageHatch = smoothstep(0.28, 0.68, effDp);
        float stageWash = smoothstep(0.56, 0.98, effDp) * uWash;
        float activeSketchBand = (effDp < 0.98)
          ? (1.0 - smoothstep(0.0, 0.11, abs(revealCoord - (sweep - 0.1))))
          : 0.0;

        vec3 n = normalize(vWorldNormal);
        vec3 keyDir = normalize(vec3(0.48, 0.72, 0.5));
        float ndl = dot(n, keyDir) * 0.5 + 0.5;
        // High-contrast terminator for unmistakable charcoal light/shadow form
        float sculpted = smoothstep(0.18, 0.88, ndl);

        // Warm handheld brass lantern pool
        vec3 toLantern = uLanternPos - vWorldPos;
        float lDist = length(toLantern);
        vec3 lDir = toLantern / max(lDist, 0.001);
        float lAtten = uLanternPower / (1.0 + lDist * lDist * 0.08);
        float lanternLight = lAtten * (max(0.0, dot(n, lDir)) * 0.72 + 0.28);

        float lum = clamp(sculpted * 0.78 + lanternLight * 0.52, 0.0, 1.25);

        // Crisp straight diagonal willow-charcoal hatching broken by paper tooth amplitude (ZERO moire ripples!)
        vec2 hPx = gl_FragCoord.xy / max(uHatchScale * 0.34, 7.0);
        float g1 = abs(fract((hPx.x + hPx.y * 0.88) * 0.9) - 0.5) * 2.0;
        float g2 = abs(fract((hPx.x * 0.86 - hPx.y) * 1.0) - 0.5) * 2.0;
        float s1 = smoothstep(0.2, 0.46, g1);
        float s2 = smoothstep(0.2, 0.46, g2);

        float hAmt = 0.0;
        if (lum < 0.62) hAmt += (1.0 - s1) * (0.62 - lum) * 0.88;
        if (lum < 0.36) hAmt += (1.0 - s2) * (0.36 - lum) * 1.15;
        hAmt = clamp(hAmt * stageHatch * (0.45 + fineTooth * 0.68) * (1.0 + uHighContrast * 0.35), 0.0, 0.72);

        // Base color transitions cleanly from bare cotton paper (during Stage 1-2) to tinted gouache wash
        vec3 basePaper = mix(uPaperColor, uBaseColor, stageWash);
        vec3 shaded = mix(mix(basePaper, uInkColor, 0.34), basePaper, clamp(lum, 0.0, 1.0));
        // Subtle warm golden light from Mara's lantern
        shaded += uLanternColor * lanternLight * (0.36 * stageWash + 0.16);
        // Apply charcoal hatch strokes
        vec3 col = mix(shaded, uInkColor, hAmt * 0.74);

        // Mid-draw bare paper stage keeps sketching lines crisp over cream paper!
        float paperKeep = 1.0 - smoothstep(0.08, 0.52, effDp);
        col = mix(col, mix(uPaperColor, uInkColor, activeSketchBand * 0.88), paperKeep * 0.78);
        // Active wet-charcoal front during draw-on sweep
        col = mix(col, uInkColor, activeSketchBand * 0.92);

        // Hover & completion bloom
        col = mix(col, uAccentColor, clamp(uHover * 0.48 + uBloom * 0.55, 0.0, 0.78));
        col += uEmissive * uEmissiveStrength;

        // Atmospheric coastal fog blending into paper
        float fogAmt = 1.0 - exp(-pow(vFogDist * uFogDensity, 1.48));
        col = mix(col, uFogColor, clamp(fogAmt, 0.0, 0.93));

        float alpha = uOpacity * (effDp < 0.99 ? max(visibleMask, activeSketchBand * 0.95) : 1.0);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/** Stroke-by-stroke animated wobbly charcoal ink edge line shader (leads the draw-on reveal!). */
export function createInkEdgeMaterial(
  shared: CharcoalSharedUniforms,
  opts?: { color?: string; opacity?: number; jitter?: number; alwaysDrawn?: boolean },
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: shared.uTime,
      uColor: { value: new THREE.Color(opts?.color ?? "#1e2229") },
      uFogColor: shared.uFogColor,
      uFogDensity: shared.uFogDensity,
      uCameraPos: shared.uCameraPos,
      uWalkRevealFar: shared.uWalkRevealFar,
      uReducedMotion: shared.uReducedMotion,
      uOpacity: { value: opts?.opacity ?? 0.9 },
      uJitter: { value: opts?.jitter ?? 0.011 },
      uDrawProgress: { value: 1.0 },
      uHover: { value: 0.0 },
      uAccentColor: shared.uAccentColor,
      uAlwaysDrawn: { value: opts?.alwaysDrawn ? 1.0 : 0.0 },
    },
    vertexShader: /* glsl */ `
      attribute float aOrder;
      uniform float uTime;
      uniform float uReducedMotion;
      uniform float uJitter;
      varying float vOrder;
      varying float vFogDist;
      varying vec3 vWorldPos;

      void main() {
        vOrder = aOrder;
        float boil = floor(uTime * 6.0 * (1.0 - uReducedMotion * 0.92));
        float j1 = sin(position.x * 15.7 + position.y * 11.3 + position.z * 19.1 + boil * 2.3);
        float j2 = cos(position.x * 12.1 - position.y * 16.4 + position.z * 13.7 + boil * 1.9);
        vec3 p = position + vec3(j1, j2 * 0.65, -j1 * 0.72) * uJitter * (1.0 - uReducedMotion * 0.85);
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        vec4 mv = viewMatrix * wp;
        vFogDist = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 uFogColor;
      uniform vec3 uAccentColor;
      uniform float uFogDensity;
      uniform vec3 uCameraPos;
      uniform float uWalkRevealFar;
      uniform float uOpacity;
      uniform float uDrawProgress;
      uniform float uHover;
      uniform float uAlwaysDrawn;
      varying float vOrder;
      varying float vFogDist;
      varying vec3 vWorldPos;

      void main() {
        // Edges lead faces: complete drawing at dp=0.52 so lines appear clearly FIRST!
        float distFromCam = length(vWorldPos - uCameraPos);
        float walkLead = uAlwaysDrawn > 0.5 ? 1.0 : (1.0 - smoothstep(uWalkRevealFar * 0.7, uWalkRevealFar * 1.15, distFromCam));
        float dp = clamp(uDrawProgress * 1.95 * walkLead, 0.0, 1.0);
        if (vOrder > dp * 1.03) discard;

        // Fresh velvety tip glow as stroke advances across paper
        float tip = (dp < 0.99) ? smoothstep(dp - 0.16, dp, vOrder) : 0.0;
        vec3 col = mix(uColor, uAccentColor, uHover * 0.65 + tip * 0.25);
        float fogAmt = 1.0 - exp(-pow(vFogDist * uFogDensity, 1.48));
        col = mix(col, uFogColor, clamp(fogAmt, 0.0, 0.88));
        float ordFade = (dp < 0.99) ? (1.0 - smoothstep(dp - 0.08, dp + 0.02, vOrder)) : 1.0;
        gl_FragColor = vec4(col, uOpacity * (0.62 + 0.38 * ordFade));
      }
    `,
  });
}

/** Animated coastal harbour sea shader with undulating ink wave contours, whitecaps & lantern shimmer. */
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
      varying float vWaveH;
      void main() {
        vec3 p = position;
        float t = uTime * (1.0 - uReducedMotion * 0.78);
        float w = sin(p.x * 0.28 + t * 1.15) * 0.14 + cos(p.z * 0.37 + t * 0.92) * 0.11 + sin((p.x + p.z) * 0.19 - t * 0.7) * 0.08;
        p.y += w;
        vWaveH = w;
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
      varying float vWaveH;

      void main() {
        float t = uTime * (1.0 - uReducedMotion * 0.75);
        float r1 = sin(vWorldPos.z * 1.45 + sin(vWorldPos.x * 0.42 + t) * 1.5 + t * 0.95);
        float r2 = sin(vWorldPos.x * 0.72 - vWorldPos.z * 1.18 - t * 1.15);
        float contour = smoothstep(0.76, 0.95, r1);
        float crest = smoothstep(0.18, 0.3, vWaveH);
        float hatchLine = smoothstep(0.86, 0.98, r2);

        vec3 troughCol = mix(uWashColor, uInkColor, 0.35);
        vec3 base = mix(troughCol, mix(uWashColor, uPaperColor, 0.42), smoothstep(-0.2, 0.25, vWaveH));
        vec3 col = mix(base, uInkColor, contour * 0.56 + hatchLine * 0.22);
        // Chalky whitecap crests
        col = mix(col, uPaperColor, crest * 0.55);

        // Warm lantern reflection trail shimmering on water
        vec2 toL = vWorldPos.xz - uLanternPos.xz;
        float lGlow = exp(-dot(toL, toL) * 0.015);
        col += uLanternColor * lGlow * (0.2 + contour * 0.35);

        float fogAmt = 1.0 - exp(-pow(vFogDist * uFogDensity * 0.95, 1.45));
        col = mix(col, uFogColor, clamp(fogAmt, 0.0, 0.95));
        gl_FragColor = vec4(col, 0.94);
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
      uColor: { value: new THREE.Color("#ffe599") },
      uOpacity: { value: 0.32 },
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
        float fresnel = pow(abs(dot(normalize(vNormal), normalize(vViewDir))), 0.65);
        float along = smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.05, vUv.y);
        vec3 col = mix(uColor, vec3(0.98, 0.64, 0.42), uHot);
        gl_FragColor = vec4(col, fresnel * along * uOpacity);
      }
    `,
  });
}

/** Bright soft glowing charcoal/ember/rain particle shader. */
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
        gl_PointSize = clamp(aSize * (390.0 / max(-mv.z, 0.45)), 3.0, 62.0);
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
        // Soft glowing core + chalky outer halo
        float core = smoothstep(0.32, 0.02, d);
        float halo = smoothstep(0.5, 0.14, d);
        vec3 col = mix(vColor, min(vec3(1.0), vColor * 1.28 + 0.14), core * 0.72);
        gl_FragColor = vec4(col, vAlpha * halo);
      }
    `,
  });
}
