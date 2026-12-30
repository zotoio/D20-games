import { BlendFunction, BloomEffect, Effect, EffectAttribute, EffectComposer, EffectPass, FXAAEffect, RenderPass, SMAAEffect, SMAAPreset, ToneMappingEffect, ToneMappingMode } from "postprocessing";
import * as THREE from "three";
import type { EffectLevels } from "../content/effects.ts";
import { SHARED } from "./glsl.ts";

/** How the picture is being driven, all 0 to 1. */
export interface Rush {
  /** Share of a very high speed. */
  speed: number;
  /** A boost is running. */
  boost: number;
  /** Prism Overdrive, or the pull of a warp ring. */
  warp: number;
  /** On the beat. */
  pulse: number;
}

const film = SHARED.slice(SHARED.indexOf("vec3 film("), SHARED.indexOf("/** The colours of a prism"));

/**
 * The lens. Round the edge of the view it folds the picture into mirrors, pulls its colours apart and
 * turns their hue. The middle, where the road is, always stays as it was.
 */
class Prism extends Effect {
  constructor() {
    super(
      "Prism",
      /* glsl */ `
uniform float uAberration, uKaleido, uWarp, uSpeed, uHue, uTurn, uVignette, uRipple, uClock, uLite;
uniform vec2 uCentre;
${film}
vec3 safe(vec3 c) { return clamp(mix(vec3(0.), c, vec3(equal(c, c))), 0., 16.); }
vec3 turned(vec3 c, float a) {
  // Turns hue round the grey axis and leaves the brightness alone.
  vec3 k = vec3(.57735);
  float co = cos(a);
  return max(c * co + cross(k, c) * sin(a) + k * dot(k, c) * (1. - co), 0.);
}
vec3 split(vec2 uv, vec2 dir) {
  if (uLite > 0.5) {
    // Lightweight 2-tap tint preserving prism fringe without 5-tap convolution cost.
    vec3 c0 = safe(texture2D(inputBuffer, uv).rgb);
    float r1 = safe(texture2D(inputBuffer, uv + dir * 0.65).rgb).r;
    return vec3(mix(c0.r, r1, 0.55), c0.g, c0.b);
  }
  // Five taps, from red on the outside to violet on the inside.
  vec3 a = safe(texture2D(inputBuffer, uv + dir).rgb);
  vec3 b = safe(texture2D(inputBuffer, uv + dir * .5).rgb);
  vec3 c = safe(texture2D(inputBuffer, uv).rgb);
  vec3 d = safe(texture2D(inputBuffer, uv - dir * .5).rgb);
  vec3 e = safe(texture2D(inputBuffer, uv - dir).rgb);
  return vec3((a.r * 2. + b.r * 2. + c.r) / 5., (b.g + c.g * 3. + d.g) / 5., (c.b + d.b * 2. + e.b * 2.) / 5.);
}
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec2 wide = vec2(aspect, 1.);
  vec2 p = (uv - uCentre) * wide;
  float r = length(p);
  float a = atan(p.y, p.x);
  float rim = smoothstep(mix(.42, .27, uWarp), mix(1.02, .82, uWarp), r);
  if (rim < .002) {
    outputColor = vec4(safe(inputColor.rgb), 1.);
    return;
  }
  vec2 out2 = p / max(r, 1e-4);

  // A ring that runs outwards on each beat.
  float ring = sin(r * 34. - uClock * 9.) * uRipple * rim;
  // Cut glass: each sector and band bends the view its own way.
  float cut = 6.28318 / 12.;
  float sector = floor((a + uClock * .06) / cut);
  float band = floor(r * 5.5 - uClock * .12);
  float id = fract(sin(sector * 12.9 + band * 78.2) * 43758.5);
  float turn = (id - .5) * 1.6;
  vec2 bend = vec2(out2.x * cos(turn) - out2.y * sin(turn), out2.x * sin(turn) + out2.y * cos(turn));
  vec2 q = uv + (out2 * (ring * .012 - uWarp * rim * .035) + bend * uKaleido * rim * (.008 + .03 * uWarp)) / wide;
  vec2 dir = out2 * uAberration * rim * (.0035 + .011 * uSpeed + .016 * uWarp) / wide;
  vec3 c = split(q, dir);

  // The kaleidoscope: six mirrors round the centre, seen through the outer part only.
  if (uLite < 0.5) {
    float fold = 6.28318 / 6.;
    float k = abs(mod(a + uClock * .11, fold) - fold * .5) + .35;
    float fr = .24 + abs(fract(r * .8 + uClock * .03) - .5) * .8;
    vec2 mirror = uCentre + vec2(cos(k), sin(k)) * fr / wide;
    float seen = uKaleido * smoothstep(.3, 1., rim) * (.22 + .6 * uWarp);
    c = mix(c, split(clamp(mirror, .003, .997), dir), seen);
  }

  // Iridescent edges where the cuts meet.
  float seam = smoothstep(.022, .0, abs(fract((a + uClock * .06) / cut + .5) - .5) * r) + smoothstep(.045, .0, abs(fract(r * 5.5 - uClock * .12 + .5) - .5));
  float light = dot(c, vec3(.3, .5, .2));
  c += film(clamp(1. - r * .5, 0., 1.), 260. + 180. * id + uClock * 14.) * seam * uKaleido * rim * (.04 + light * .3) * (.45 + uWarp);

  c = turned(c, (uHue * sin(uClock * uTurn + r * 3.) + uWarp * .7 * sin(uClock * 1.3 * uTurn + a)) * rim);
  c *= 1. - uVignette * rim * (.3 + .35 * uSpeed);
  outputColor = vec4(safe(c), 1.);
}`,
      {
        blendFunction: BlendFunction.SET,
        attributes: EffectAttribute.CONVOLUTION,
        uniforms: new Map<string, THREE.Uniform>([
          ...["uAberration", "uKaleido", "uWarp", "uSpeed", "uHue", "uTurn", "uVignette", "uRipple", "uClock", "uLite"].map((n): [string, THREE.Uniform] => [n, new THREE.Uniform(0)]),
          ["uCentre", new THREE.Uniform(new THREE.Vector2(0.5, 0.5))],
        ]),
      },
    );
  }
}

/** Light above this never reaches the bloom, so that one bright pixel cannot white out the frame. */
const MOST = 9;

/** The chain: scene, bloom, lens with ACES tone mapping, and smoothing. */
export class Post {
  readonly composer: EffectComposer;
  private readonly render: RenderPass;
  private readonly bloom: BloomEffect;
  private readonly bloomPass: EffectPass;
  private readonly prism = new Prism();
  private readonly tone: ToneMappingEffect;
  private readonly smooth: EffectPass;
  private readonly quick: EffectPass;
  private readonly renderer: THREE.WebGLRenderer;
  private clock = 0;
  private liteMode = false;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, lite = false) {
    this.renderer = renderer;
    this.liteMode = lite;
    this.composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 0 });
    this.render = new RenderPass(scene, camera);
    this.bloom = new BloomEffect({ blendFunction: BlendFunction.ADD, mipmapBlur: true, luminanceThreshold: 0.82, luminanceSmoothing: 0.28, intensity: 1, radius: 0.72, levels: lite ? 4 : 7 });
    const lum = this.bloom.luminanceMaterial;
    const read = "vec4 texel=texture2D(inputBuffer,vUv);";
    if (!lum.fragmentShader.includes(read)) throw new Error("the bloom shader has changed: its input is no longer held in range");
    lum.fragmentShader = lum.fragmentShader.replace(read, `${read}texel.rgb=clamp(mix(vec3(0.0),texel.rgb,vec3(equal(texel.rgb,texel.rgb))),0.0,${MOST.toFixed(1)});`);
    lum.needsUpdate = true;
    this.tone = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
    this.smooth = new EffectPass(camera, new SMAAEffect({ preset: SMAAPreset.MEDIUM }));
    this.quick = new EffectPass(camera, new FXAAEffect());
    this.composer.addPass(this.render);
    this.bloomPass = new EffectPass(camera, this.bloom);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new EffectPass(camera, this.prism, this.tone));
    this.composer.addPass(this.smooth);
    this.composer.addPass(this.quick);
    this.sharp = !lite;
    this.setLite(lite);
  }

  /** Lightweight mobile/low mode keeping the signature prism look at lower shader cost. */
  setLite(on: boolean): void {
    this.liteMode = on;
    this.prism.uniforms.get("uLite")!.value = on ? 1 : 0;
    this.bloomPass.enabled = !on;
    this.sharp = !on;
  }

  /** SMAA, or the cheaper FXAA for graphics cards that are struggling. */
  set sharp(on: boolean) {
    this.smooth.enabled = on;
    this.quick.enabled = !on;
    this.smooth.renderToScreen = on;
    this.quick.renderToScreen = !on;
  }

  /** `centre` is where the road runs to on the screen, 0 to 1 from the bottom left. */
  update(dt: number, levels: EffectLevels, rush: Rush, centre: THREE.Vector2): void {
    this.clock = (this.clock + dt * (0.5 + levels.hueSpeed)) % 10000;
    const u = this.prism.uniforms;
    const set = (name: string, v: number) => {
      u.get(name)!.value = v;
    };
    const warp = rush.warp;
    set("uClock", this.clock);
    set("uAberration", levels.aberration);
    set("uKaleido", levels.kaleidoscope * (0.3 + 0.25 * rush.speed + 0.45 * warp));
    set("uWarp", warp * Math.min(1, levels.kaleidoscope * 1.3));
    set("uSpeed", Math.min(1, rush.speed * 0.6 + rush.boost * 0.5));
    set("uHue", 0.18 + 0.4 * levels.kaleidoscope);
    set("uTurn", levels.hueSpeed);
    set("uVignette", levels.vignette);
    set("uRipple", rush.pulse * levels.audio * levels.kaleidoscope);
    (u.get("uCentre")!.value as THREE.Vector2).copy(centre);
    this.bloom.intensity = levels.bloom * (this.liteMode ? 0.55 : 0.85 + 0.25 * warp);
    this.renderer.toneMappingExposure = levels.exposure;
  }

  size(w: number, h: number): void {
    this.composer.setSize(w, h);
  }

  draw(dt: number): void {
    this.composer.render(dt);
  }

  dispose(): void {
    this.composer.dispose();
  }
}
