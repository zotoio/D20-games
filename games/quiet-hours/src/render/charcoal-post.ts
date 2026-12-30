import * as THREE from "three";
import type { CharcoalSharedUniforms } from "./shaders.ts";

export interface CharcoalViewModelLayer {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
}

export interface CharcoalPostProcessor {
  resize(width: number, height: number, dpr: number): void;
  setMobileMode(on: boolean): void;
  render(
    gl: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    shared: CharcoalSharedUniforms,
    drawProgress: number,
    vm?: CharcoalViewModelLayer,
  ): void;
  dispose(): void;
}

/**
 * True 2-pass NPR Charcoal-on-Cotton-Paper post-processing pipeline:
 *  - Pass A: Color buffer (with DepthTexture) of the full 3D scene
 *  - Pass B: View-space Normal + Linear Depth buffer (overrideMaterial, skipping sky/particles/signs)
 *  - Pass C: Full-screen wobbly Sobel ink-edge detection + double-stroke charcoal contour
 *            + lighting-driven 4-layer directional cross-hatching broken by cold-press paper tooth
 *            + soft graphite smudge + cotton cellulose fiber overlay + warm lantern glow preservation.
 */
export function createCharcoalPostProcessor(
  shared: CharcoalSharedUniforms,
): CharcoalPostProcessor {
  const depthTex = new THREE.DepthTexture(1280, 720);
  depthTex.format = THREE.DepthFormat;
  depthTex.type = THREE.UnsignedIntType;

  const rtOpts: THREE.RenderTargetOptions = {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    depthBuffer: true,
    stencilBuffer: false,
  };
  const colorRT = new THREE.WebGLRenderTarget(1280, 720, { ...rtOpts, depthTexture: depthTex });
  const normalRT = new THREE.WebGLRenderTarget(1280, 720, { ...rtOpts });

  // Override material encoding view-space normal (RGB) + normalized depth (A)
  const normalMat = new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying float vDepth;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vDepth = clamp(-mv.z / 55.0, 0.0, 1.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vNormal;
      varying float vDepth;
      void main() {
        gl_FragColor = vec4(vNormal * 0.5 + 0.5, vDepth);
      }
    `,
  });

  // Full-screen charcoal composite shader
  const postMat = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tColor: { value: colorRT.texture },
      tNormal: { value: normalRT.texture },
      tDepth: { value: depthTex },
      uResolution: { value: new THREE.Vector2(1280, 720) },
      uTime: shared.uTime,
      uPaperColor: shared.uPaperColor,
      uInkColor: shared.uInkColor,
      uAccentColor: shared.uAccentColor,
      uReducedMotion: shared.uReducedMotion,
      uHighContrast: shared.uHighContrast,
      uDrawProgress: { value: 1.0 },
      uMobileMode: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tColor;
      uniform sampler2D tNormal;
      uniform vec2 uResolution;
      uniform float uTime;
      uniform vec3 uPaperColor;
      uniform vec3 uInkColor;
      uniform vec3 uAccentColor;
      uniform float uReducedMotion;
      uniform float uHighContrast;
      uniform float uDrawProgress;
      uniform float uMobileMode;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.5);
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

      // Cold-press Arches cotton paper tooth & subtle cellulose fibers
      float paperTooth(vec2 px) {
        float coarse = noise(px * 0.045);
        float medium = noise(px * 0.19 + vec2(7.3, 2.1));
        float fine = noise(px * 0.58 - vec2(4.2, 9.7));
        float fibers = sin((px.x * 0.16 + medium * 3.0)) * sin((px.y * 0.14 - coarse * 2.5));
        return clamp(coarse * 0.35 + medium * 0.4 + fine * 0.25 + fibers * 0.05, 0.0, 1.0);
      }

      // Sample Sobel edge strength from normal + depth buffer at wobbly UV
      float sampleEdge(vec2 uv, vec2 texel) {
        vec4 c = texture2D(tNormal, uv);
        vec4 l = texture2D(tNormal, uv - vec2(texel.x, 0.0));
        vec4 r = texture2D(tNormal, uv + vec2(texel.x, 0.0));
        vec4 u = texture2D(tNormal, uv + vec2(0.0, texel.y));
        vec4 d = texture2D(tNormal, uv - vec2(0.0, texel.y));

        // Normal discontinuity (architectural corners, creases, silhouettes)
        float nDiff = length(r.rgb - l.rgb) + length(u.rgb - d.rgb);
        // Depth discontinuity (object outlines against background/sky)
        float dDiff = (abs(r.a - l.a) + abs(u.a - d.a)) * 8.5;

        // Soft fade with distance so horizon stays airy charcoal wash
        float distFade = 1.0 - smoothstep(0.45, 0.96, c.a);
        return clamp((smoothstep(0.28, 0.72, nDiff) * 0.85 + smoothstep(0.14, 0.42, dDiff)) * distFade, 0.0, 1.0);
      }

      void main() {
        vec2 px = vUv * uResolution;
        vec2 texel = 1.0 / uResolution;
        float boilStep = floor(uTime * 5.0 * (1.0 - uReducedMotion * 0.92));

        // Wobbly UV displacement — gives EVERY silhouette hand-sketched willow charcoal wobble!
        float wx = noise(px * 0.042 + vec2(boilStep * 1.7, 0.0)) - 0.5;
        float wy = noise(px * 0.042 + vec2(0.0, boilStep * 1.3 + 5.2)) - 0.5;
        vec2 wobble = vec2(wx, wy) * texel * (2.6 - uReducedMotion * 1.2);
        vec2 wobbleGhost = vec2(-wy, wx) * texel * 4.2;

        vec3 baseCol = texture2D(tColor, vUv + wobble * 0.35).rgb;
        float lum = dot(baseCol, vec3(0.299, 0.587, 0.114));
        float sat = max(baseCol.r, max(baseCol.g, baseCol.b)) - min(baseCol.r, min(baseCol.g, baseCol.b));

        // Preserve vibrant warm golden highlights (lantern flame, particle stream, lit windows, completion bloom)
        float warmKeep = smoothstep(0.16, 0.42, sat) * smoothstep(0.32, 0.78, lum);

        float tooth = paperTooth(px);

        // 1. Double-stroke charcoal edge contour on desktop; single crisp wobbly charcoal stroke on mobile
        float edgeMain = sampleEdge(vUv + wobble, texel * 1.35);
        float edgeGhost = uMobileMode > 0.5 ? 0.0 : sampleEdge(vUv + wobbleGhost, texel * 1.9);
        float edgeBreak = smoothstep(0.12, 0.58, tooth + 0.18);
        float charcoalLine = clamp((edgeMain * 0.94 + edgeGhost * 0.38) * edgeBreak * (1.0 + uHighContrast * 0.45), 0.0, 1.0);

        // 2. Lighting-driven straight diagonal willow-charcoal cross-hatching (broken by cotton tooth amplitude, NO wavy moire!)
        float g1 = abs(fract((px.x + px.y * 0.92) * 0.095) - 0.5) * 2.0;
        float g2 = abs(fract((px.x * 0.9 - px.y) * 0.105) - 0.5) * 2.0;
        float g3 = abs(fract((px.y * 0.13) + 0.25) - 0.5) * 2.0;
        // Soften stroke edge slightly & break organically with Arches cold-press paper tooth
        float toothBreak = smoothstep(0.18, 0.72, tooth + 0.06);
        float s1 = smoothstep(0.18, 0.42, g1);
        float s2 = smoothstep(0.18, 0.42, g2);
        float s3 = smoothstep(0.22, 0.48, g3);

        float hatchStage = smoothstep(0.22, 0.64, uDrawProgress);
        float hatch = 0.0;
        // Keep bright highlights & open sky pure calm cotton paper!
        float isSkyFade = smoothstep(0.4, 0.96, texture2D(tNormal, vUv).a);
        if (lum < 0.66) hatch += (1.0 - s1) * smoothstep(0.66, 0.36, lum) * 0.36;
        if (lum < 0.46) hatch += (1.0 - s2) * smoothstep(0.46, 0.22, lum) * 0.48;
        if (uMobileMode < 0.5 && lum < 0.28) hatch += (1.0 - s3) * smoothstep(0.28, 0.08, lum) * 0.44;

        hatch *= (1.0 - warmKeep * 0.88) * (1.0 - isSkyFade * 0.82) * hatchStage * (0.45 + toothBreak * 0.68) * (1.0 + uHighContrast * 0.35);
        hatch = clamp(hatch, 0.0, 0.76);

        // 3. Soft charcoal smudge blur around dark regions (skipped on mobile to save 4 texture taps/px)
        vec3 washed = baseCol;
        if (uMobileMode < 0.5) {
          vec3 blur = (
            texture2D(tColor, vUv + texel * vec2(2.0, 0.0)).rgb +
            texture2D(tColor, vUv - texel * vec2(2.0, 0.0)).rgb +
            texture2D(tColor, vUv + texel * vec2(0.0, 2.0)).rgb +
            texture2D(tColor, vUv - texel * vec2(0.0, 2.0)).rgb
          ) * 0.25;
          washed = mix(baseCol, blur, smoothstep(0.6, 0.2, lum) * 0.28 * (1.0 - warmKeep));
        }

        // 4. Composite onto warm cotton paper tooth
        vec3 paperGrain = mix(uPaperColor * 0.94, uPaperColor * 1.04, tooth);
        vec3 col = mix(washed, paperGrain, 0.09);
        // Apply velvety hatching & rubbed charcoal smudge
        col = mix(col, uInkColor, hatch * 0.62);
        // Apply bold wobbly charcoal ink outlines (even stronger during early draw-on stage!)
        col = mix(col, uInkColor * 0.86, charcoalLine * (0.72 + (1.0 - smoothstep(0.25, 0.75, uDrawProgress)) * 0.28));

        // 5. Preserve luminous golden embers & lantern warmth cleanly
        col = mix(col, baseCol * 1.06 + uAccentColor * 0.06, warmKeep * 0.65);

        // 6. Subtle deckle-edge cotton-paper vignette
        float vig = length((vUv - vec2(0.5, 0.48)) * vec2(1.18, 1.32));
        col = mix(col, mix(uPaperColor * 0.86, uInkColor, 0.28), smoothstep(0.58, 1.18, vig) * (0.28 + tooth * 0.14));

        // Subtle physical tooth micro-texture
        col += (tooth - 0.5) * 0.042;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const postScene = new THREE.Scene();
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const postQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMat);
  postQuad.frustumCulled = false;
  postScene.add(postQuad);

  // Track temporarily hidden objects during the normal/depth edge pass
  const hiddenDuringNormal: THREE.Object3D[] = [];

  return {
    resize(width, height, dpr) {
      const w = Math.max(1, Math.round(width * dpr));
      const h = Math.max(1, Math.round(height * dpr));
      colorRT.setSize(w, h);
      normalRT.setSize(w, h);
      postMat.uniforms.uResolution!.value.set(w, h);
    },
    setMobileMode(on) {
      postMat.uniforms.uMobileMode!.value = on ? 1.0 : 0.0;
    },
    render(gl, scene, camera, _shared, drawProgress, vm) {
      postMat.uniforms.uDrawProgress!.value = drawProgress;

      // Pass A: Render full beauty color scene into colorRT, then isolated viewmodel with cleared depth
      gl.setRenderTarget(colorRT);
      gl.clear(true, true, false);
      gl.render(scene, camera);
      if (vm?.scene.visible) {
        const prevAutoClear = gl.autoClear;
        gl.autoClear = false;
        gl.clearDepth();
        gl.render(vm.scene, vm.camera);
        gl.autoClear = prevAutoClear;
      }

      // Pass B: Render view-space normals & depth into normalRT (hide sky, particles, beams, signs, flame/glass)
      hiddenDuringNormal.length = 0;
      const hideSkips = (target: THREE.Object3D) => {
        target.traverse((obj) => {
          if (!obj.visible) return;
          const skip =
            obj.userData.skipEdgePass === true ||
            obj instanceof THREE.Points ||
            obj instanceof THREE.Sprite ||
            obj instanceof THREE.Line ||
            obj instanceof THREE.LineSegments;
          if (skip) {
            obj.visible = false;
            hiddenDuringNormal.push(obj);
          }
        });
      };
      hideSkips(scene);
      if (vm?.scene.visible) hideSkips(vm.scene);

      const prevOverride = scene.overrideMaterial;
      const prevBg = scene.background;
      scene.overrideMaterial = normalMat;
      scene.background = null;
      gl.setRenderTarget(normalRT);
      gl.setClearColor(new THREE.Color(0.5, 0.5, 1.0), 1.0);
      gl.clear(true, true, false);
      gl.render(scene, camera);
      scene.overrideMaterial = prevOverride;
      scene.background = prevBg;

      if (vm?.scene.visible) {
        const prevVmOverride = vm.scene.overrideMaterial;
        const prevAutoClear = gl.autoClear;
        vm.scene.overrideMaterial = normalMat;
        gl.autoClear = false;
        gl.clearDepth();
        gl.render(vm.scene, vm.camera);
        gl.autoClear = prevAutoClear;
        vm.scene.overrideMaterial = prevVmOverride;
      }

      for (const obj of hiddenDuringNormal) {
        obj.visible = true;
      }

      // Pass C: Full-screen wobbly charcoal edge + 4-layer cross-hatch + paper composite to screen
      gl.setRenderTarget(null);
      gl.render(postScene, postCam);
    },
    dispose() {
      colorRT.dispose();
      normalRT.dispose();
      depthTex.dispose();
      normalMat.dispose();
      postMat.dispose();
      postQuad.geometry.dispose();
    },
  };
}
