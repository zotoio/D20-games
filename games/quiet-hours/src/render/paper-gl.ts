import type { BlendedAtmosphere } from "../content/index.ts";
import type { AudioReactivityFrame, GraphicsQuality } from "../world/index.ts";

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision highp float;
varying vec2 v_uv;
uniform float u_time;
uniform vec2 u_res;
uniform vec2 u_focus;
uniform vec3 u_paper;
uniform vec3 u_wash1;
uniform vec3 u_wash2;
uniform vec3 u_ink;
uniform float u_vignette;
uniform float u_fog;
uniform float u_rain;
uniform float u_warmth;
uniform float u_mirror;
uniform float u_reduced;
uniform float u_quality;
uniform vec4 u_audio; // x=bass, y=mid, z=high, w=transient
uniform float u_breath;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.54;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    v += a * noise(p);
    p = rot * p * 2.04 + vec2(13.1, 7.7);
    a *= 0.5;
  }
  return v;
}

void main() {
  float aspect = u_res.x / max(1.0, u_res.y);
  float motion = 1.0 - u_reduced * 0.84;
  float t = u_time * (1.0 - u_reduced * 0.85);
  float bass = u_audio.x * motion;
  float mid = u_audio.y * motion;
  float high = u_audio.z * motion;
  float trans = u_audio.w * motion;

  // Subtle living paper breathing on Ultra/High when motion is enabled
  vec2 breathe = vec2(sin(t * 0.35), cos(t * 0.27)) * (0.0018 + u_breath * 0.0011) * motion * step(0.5, u_quality);
  vec2 uv = v_uv + breathe;

  // Rich cold-press cotton-paper tooth, laid horizontal fibres & subtle deckle charcoal mottle
  float toothFine = noise(uv * vec2(340.0 * aspect, 340.0)) * 0.048;
  float toothCoarse = noise(uv * vec2(110.0 * aspect, 110.0)) * 0.032;
  float laidFibres = noise(vec2(uv.x * 34.0 * aspect, uv.y * 240.0)) * 0.026;
  float warmMottle = (fbm(uv * 2.4) - 0.5) * 0.042;
  // Paper-tooth granulation mask lets cotton paper break through charcoal/gouache darks
  float toothBreak = clamp(1.0 - (toothFine * 5.2 + toothCoarse * 5.8), 0.58, 1.0);
  vec3 col = u_paper - vec3(toothFine + toothCoarse + laidFibres) + vec3(warmMottle);
  // Subtle bass-driven paper-grain warmth pulse
  col += vec3(0.022, 0.017, 0.010) * bass;

  // Understated, granulated Munsell gouache watercolour bloom pulsing softly with mids & breath
  vec2 fUv = vec2(u_focus.x, 1.0 - u_focus.y);
  vec2 d = (uv - fUv) * vec2(aspect, 1.0);
  vec2 warp = vec2(noise(uv * 3.8 + vec2(t * 0.04, -t * 0.03)), noise(uv * 3.8 + vec2(-t * 0.03, t * 0.05) + 4.2));
  float wobble = fbm(uv * 4.0 + (warp - 0.5) * 1.1);
  float dist = length(d) + (wobble - 0.5) * (0.32 + mid * 0.08);
  float washReach = 0.72 + mid * 0.14 + u_breath * 0.05;
  float washBody = smoothstep(washReach, 0.10, dist) * toothBreak;
  // Characteristic dark watercolour wet-edge cauliflowers where pigment dries at the rim
  float wetEdge = smoothstep(washReach * 0.85, washReach * 0.68, dist) * smoothstep(0.34, washReach * 0.70, dist) * (0.65 + 0.7 * wobble);
  col = mix(col, u_wash1, washBody * (0.21 + mid * 0.09));
  col = mix(col, mix(u_wash1, u_ink, 0.42), wetEdge * (0.12 + u_quality * 0.035 + mid * 0.04));

  // Counter-corner secondary gouache wash with organic charcoal-tooth bleed
  float w2 = noise(uv * 2.9 - vec2(t * 0.03, t * 0.025) + warp * 0.45);
  float d2 = length((uv - vec2(0.84, 0.20)) * vec2(aspect, 1.0)) + (w2 - 0.5) * 0.36;
  float cornerBody = smoothstep(0.94 + bass * 0.08, 0.14, d2) * toothBreak;
  float cornerEdge = smoothstep(0.72, 0.58, d2) * smoothstep(0.45, 0.60, d2);
  col = mix(col, u_wash2, cornerBody * (0.17 + u_warmth * 0.15 + mid * 0.06));
  col = mix(col, mix(u_wash2, u_ink, 0.35), cornerEdge * 0.09);

  // Delicate transient luminescence shimmer around focal point on chimes / brass clicks
  if (trans > 0.01) {
    float spark = smoothstep(0.54, 0.02, length(d)) * trans * 0.052;
    col += vec3(0.96, 0.88, 0.72) * spark;
  }

  // Layered parallax coastal sea-fog drift swelling gently with bass
  if (u_fog > 0.01) {
    float swell = sin(uv.x * 4.0 + t * 0.45) * bass * 0.05;
    float fogNear = fbm(vec2(uv.x * 2.6 + t * 0.045, uv.y * 2.0 + sin(t * 0.15) * 0.08 + swell));
    float fogFar = noise(vec2(uv.x * 4.4 - t * 0.028, uv.y * 3.1 - swell * 0.6));
    float fogBlend = fogNear * 0.68 + fogFar * 0.32;
    vec3 mistTint = mix(u_paper, vec3(0.87, 0.91, 0.91), 0.52);
    col = mix(col, mistTint, smoothstep(0.28, 0.85, fogBlend) * (u_fog * 0.40 + bass * 0.09));
  }

  // Unspoken storm diagonal iron-indigo & muted ochre rain wash shimmering on highs/transients
  if (u_rain > 0.02) {
    vec2 ruv1 = vec2(uv.x * 32.0 * aspect + uv.y * 10.5, uv.y * 7.0 - t * (2.6 + high * 0.65));
    vec2 ruv2 = vec2(uv.x * 58.0 * aspect + uv.y * 18.0, uv.y * 11.0 - t * (3.8 + high * 0.8));
    float streak1 = smoothstep(0.76, 0.96, noise(ruv1));
    float streak2 = smoothstep(0.82, 0.98, noise(ruv2)) * step(0.5, u_quality);
    vec3 rainCol = mix(u_ink, u_wash2, 0.36 + high * 0.25);
    col = mix(col, rainCol, (streak1 * (0.22 + high * 0.10) + streak2 * (0.12 + trans * 0.12)) * u_rain);
  }

  // Grounded sunlit parchment radiance & warm window/lamp luminance shimmer
  float lampGlow = u_warmth + mid * 0.18 + u_breath * 0.05;
  if (lampGlow > 0.04) {
    float sun = smoothstep(0.92, 0.04, length((uv - vec2(0.5, 0.72)) * vec2(aspect * 0.68, 1.0)));
    col += vec3(0.068, 0.052, 0.026) * sun * lampGlow;
  }

  // Symmetry Thief reflective harbour water ripples heaving gently with bass below waterline
  if (u_mirror > 0.01 && uv.y < u_mirror) {
    float depth = clamp((u_mirror - uv.y) / max(0.01, u_mirror), 0.0, 1.0);
    float rip1 = sin(uv.y * 150.0 + t * (2.5 + bass * 1.4) + wobble * (5.0 + bass * 2.5)) * 0.5 + 0.5;
    float rip2 = sin(uv.x * 45.0 * aspect - t * 1.4 + uv.y * 80.0) * 0.5 + 0.5;
    float sheen = smoothstep(0.65, 0.98, rip1 * 0.65 + rip2 * 0.35) * (1.0 - depth * 0.5);
    col = mix(col, u_wash1, (0.18 + depth * 0.12) * toothBreak);
    col += vec3(0.045, 0.05, 0.052) * sheen * (1.0 + high * 0.6);
  }

  // Subtle hand-smudged charcoal deckle margin & adaptive vignette (softer, welcoming, never harsh)
  float edge = length((uv - 0.5) * vec2(1.16, 1.12));
  float vig = smoothstep(0.40, 1.02, edge) * u_vignette * (0.34 - bass * 0.03) * (0.85 + 0.3 * toothCoarse * 16.0);
  col = mix(col, u_ink, clamp(vig, 0.0, 0.45));

  // Linear -> sRGB gamma
  col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
  gl_FragColor = vec4(col, 1.0);
}
`;

export interface GpuStats {
  readonly webglActive: boolean;
  readonly programs: number;
  readonly buffers: number;
  readonly textures: number;
}

export class PaperGlRenderer {
  private readonly canvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private vertShader: WebGLShader | null = null;
  private fragShader: WebGLShader | null = null;
  private buffer: WebGLBuffer | null = null;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private disposed = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.initWebGl();
  }

  private initWebGl(): void {
    const gl = this.canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true,
    });
    if (!gl) return;

    const compile = (type: number, source: string): WebGLShader | null => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, source);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };

    const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return;
    }

    const prog = gl.createProgram();
    if (!prog) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return;
    }

    const buf = gl.createBuffer();
    if (!buf) {
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return;
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    this.gl = gl;
    this.vertShader = vs;
    this.fragShader = fs;
    this.program = prog;
    this.buffer = buf;

    const names = [
      "u_time",
      "u_res",
      "u_focus",
      "u_paper",
      "u_wash1",
      "u_wash2",
      "u_ink",
      "u_vignette",
      "u_fog",
      "u_rain",
      "u_warmth",
      "u_mirror",
      "u_reduced",
      "u_quality",
      "u_audio",
      "u_breath",
    ];
    for (const n of names) {
      this.uniforms[n] = gl.getUniformLocation(prog, n);
    }
  }

  resize(width: number, height: number, dpr: number): void {
    const w = Math.max(1, Math.round(width * dpr));
    const h = Math.max(1, Math.round(height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.gl?.viewport(0, 0, w, h);
  }

  draw(
    time: number,
    atm: BlendedAtmosphere,
    focus: readonly [number, number],
    rainOverride: number | undefined,
    mirrorSplit: number | undefined,
    reducedMotion: boolean,
    quality: GraphicsQuality,
    audio?: AudioReactivityFrame,
  ): void {
    if (this.disposed || !this.gl || !this.program || !this.buffer) return;
    const gl = this.gl;
    gl.useProgram(this.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    const loc = gl.getAttribLocation(this.program, "a_pos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const qLevel = quality === "ultra" ? 2.0 : quality === "high" ? 1.0 : 0.0;
    gl.uniform1f(this.uniforms.u_time ?? null, time);
    gl.uniform2f(this.uniforms.u_res ?? null, this.canvas.width, this.canvas.height);
    gl.uniform2f(this.uniforms.u_focus ?? null, focus[0], focus[1]);
    gl.uniform3f(this.uniforms.u_paper ?? null, atm.paperRgb[0], atm.paperRgb[1], atm.paperRgb[2]);
    gl.uniform3f(this.uniforms.u_wash1 ?? null, atm.washPrimaryRgb[0], atm.washPrimaryRgb[1], atm.washPrimaryRgb[2]);
    gl.uniform3f(this.uniforms.u_wash2 ?? null, atm.washSecondaryRgb[0], atm.washSecondaryRgb[1], atm.washSecondaryRgb[2]);
    gl.uniform3f(this.uniforms.u_ink ?? null, atm.inkRgb[0], atm.inkRgb[1], atm.inkRgb[2]);
    gl.uniform1f(this.uniforms.u_vignette ?? null, atm.vignette);
    gl.uniform1f(this.uniforms.u_fog ?? null, atm.fogDensity);
    gl.uniform1f(this.uniforms.u_rain ?? null, rainOverride !== undefined ? rainOverride : atm.rainAmount);
    gl.uniform1f(this.uniforms.u_warmth ?? null, atm.bloomWarmth);
    gl.uniform1f(this.uniforms.u_mirror ?? null, mirrorSplit ?? 0);
    gl.uniform1f(this.uniforms.u_reduced ?? null, reducedMotion ? 1 : 0);
    gl.uniform1f(this.uniforms.u_quality ?? null, qLevel);
    gl.uniform4f(
      this.uniforms.u_audio ?? null,
      audio?.bass ?? 0.14,
      audio?.mid ?? 0.12,
      audio?.high ?? 0.08,
      audio?.transient ?? 0,
    );
    gl.uniform1f(this.uniforms.u_breath ?? null, audio?.breath ?? 0.5);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  samplePixels(): { mean: number; spread: number; colour: number; black: number; white: number } | null {
    if (!this.gl || this.disposed) return null;
    const gl = this.gl;
    const w = this.canvas.width;
    const h = this.canvas.height;
    if (w < 4 || h < 4) return null;
    const px = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let sum = 0;
    let sq = 0;
    let colSum = 0;
    let blacks = 0;
    let whites = 0;
    let count = 0;
    for (let i = 0; i < px.length; i += 4 * 17) {
      const r = px[i]! / 255;
      const g = px[i + 1]! / 255;
      const b = px[i + 2]! / 255;
      const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      sum += l;
      sq += l * l;
      colSum += Math.max(r, g, b) - Math.min(r, g, b);
      if (l < 0.05) blacks++;
      if (l > 0.96) whites++;
      count++;
    }
    const mean = sum / Math.max(1, count);
    const spread = Math.sqrt(Math.max(0, sq / Math.max(1, count) - mean * mean));
    return {
      mean: Math.round(mean * 1000) / 1000,
      spread: Math.round(spread * 1000) / 1000,
      colour: Math.round((colSum / Math.max(1, count)) * 1000) / 1000,
      black: Math.round((blacks / Math.max(1, count)) * 1000) / 1000,
      white: Math.round((whites / Math.max(1, count)) * 1000) / 1000,
    };
  }

  getGpuStats(): GpuStats {
    if (this.disposed || !this.gl) {
      return { webglActive: false, programs: 0, buffers: 0, textures: 0 };
    }
    return {
      webglActive: true,
      programs: this.program ? 1 : 0,
      buffers: this.buffer ? 1 : 0,
      textures: 0,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.gl) {
      if (this.buffer) this.gl.deleteBuffer(this.buffer);
      if (this.program) this.gl.deleteProgram(this.program);
      if (this.vertShader) this.gl.deleteShader(this.vertShader);
      if (this.fragShader) this.gl.deleteShader(this.fragShader);
    }
    this.buffer = null;
    this.program = null;
    this.vertShader = null;
    this.fragShader = null;
    this.gl = null;
  }
}
