import * as THREE from "three";
import { AIR, AIR_UNIFORMS, shared } from "./air.ts";
import { noiseTexture, particleAtlas, surfaceTexture, type SurfaceName } from "./textures.ts";

export type Shader = Parameters<THREE.Material["onBeforeCompile"]>[0];

export const ROOMS = 6;
/** The lights of the rooms nearest the eye. They reach only surfaces drawn with the interior material. */
export const inside = {
  /** Ends of the light fitting, in ship space. The first also carries its strength. */
  uRoomA: { value: Array.from({ length: ROOMS }, () => new THREE.Vector4()) },
  uRoomB: { value: Array.from({ length: ROOMS }, () => new THREE.Vector3()) },
  uRoomLo: { value: Array.from({ length: ROOMS }, () => new THREE.Vector3()) },
  uRoomHi: { value: Array.from({ length: ROOMS }, () => new THREE.Vector3()) },
  uRoomColor: { value: Array.from({ length: ROOMS }, () => new THREE.Color(0, 0, 0)) },
  /** Ship space to view space. */
  uShipView: { value: new THREE.Matrix4() },
  /** World space to ship space, for things that move about aboard. */
  uIntoShip: { value: new THREE.Matrix4() },
  /** Share of sunlight let in, for when shadows are off. */
  uSunIn: { value: 1 },
  /** Mains: 1 steady, less when something is broken. */
  uMains: { value: 1 },
};

const TRI_VERT = /* glsl */ `
attribute vec3 pbr;
varying vec3 vPbr; varying vec3 vTPos; varying vec3 vTNor; varying mat3 vT2V; varying vec3 vWPos;`;

const TRI_BEGIN = /* glsl */ `
#include <begin_vertex>
{
  mat4 im = mat4(1.0);
  vec3 sc = vec3(1.0);
  #ifdef USE_INSTANCING
    im = instanceMatrix;
    sc = vec3(length(im[0].xyz), length(im[1].xyz), length(im[2].xyz));
  #endif
  vPbr = pbr;
  vTPos = position * sc + fract(im[3].xyz * 0.37) * 5.0;
  vTNor = normal;
  vT2V = normalMatrix * mat3(im[0].xyz / sc.x, im[1].xyz / sc.y, im[2].xyz / sc.z);
  vWPos = (modelMatrix * im * vec4(position, 1.0)).xyz;
}`;

const TRI_FRAG = /* glsl */ `
varying vec3 vPbr; varying vec3 vTPos; varying vec3 vTNor; varying mat3 vT2V; varying vec3 vWPos;
uniform sampler2D tSurf; uniform float uTile; uniform float uBump; uniform float uGlow;
vec4 surf; vec3 surfN;
void triSample() {
  vec3 n = normalize(vTNor);
  vec3 w = pow(abs(n), vec3(6.0));
  w /= (w.x + w.y + w.z);
  vec3 p = vTPos * uTile;
  vec4 a = texture2D(tSurf, p.zy), b = texture2D(tSurf, p.xz), c = texture2D(tSurf, p.xy);
  surf = a * w.x + b * w.y + c * w.z;
  vec3 g = vec3(0.0, a.y - 0.5, a.x - 0.5) * w.x + vec3(b.x - 0.5, 0.0, b.y - 0.5) * w.y + vec3(c.x - 0.5, c.y - 0.5, 0.0) * w.z;
  surfN = normalize(n + g * 2.0 * uBump);
}`;

const FOG = /* glsl */ `
{
  vec3 r = vWPos - cameraPosition;
  float d = length(r);
  vec3 through;
  vec3 l = airlight(cameraPosition, r / max(d, 0.001), d, 4, through);
  gl_FragColor.rgb = gl_FragColor.rgb * through + l;
}`;

/** Room lights with walls: each stops at the edges of its own room, with a little spill through the doors. */
const ROOM_PARS = /* glsl */ `
uniform vec4 uRoomA[${ROOMS}]; uniform vec3 uRoomB[${ROOMS}]; uniform vec3 uRoomLo[${ROOMS}]; uniform vec3 uRoomHi[${ROOMS}]; uniform vec3 uRoomColor[${ROOMS}];
uniform mat4 uShipView; uniform float uSunIn; uniform float uMains;
varying vec3 vShip;`;
const ROOM_LIGHT = /* glsl */ `
{
  float ao = 1.0;
  for (int i = 0; i < ${ROOMS}; i++) {
    vec3 lo = uRoomLo[i], hi = uRoomHi[i];
    vec3 over = max(max(lo - vShip, vShip - hi), 0.0);
    float spill = 1.0 - smoothstep(0.05, 1.5, length(over));
    if (spill <= 0.0) continue;
    vec3 ab = uRoomB[i] - uRoomA[i].xyz;
    float t = clamp(dot(vShip - uRoomA[i].xyz, ab) / max(dot(ab, ab), 0.001), 0.0, 1.0);
    vec3 at = uRoomA[i].xyz + ab * t;
    vec3 to = (uShipView * vec4(at - vShip, 0.0)).xyz;
    float d2 = dot(to, to);
    IncidentLight room;
    room.direction = normalize(to);
    // Fittings throw their light down and out, not up at the ceiling they hang from.
    room.color = uRoomColor[i] * uRoomA[i].w * spill * smoothstep(-0.05, 0.55, (at.y - vShip.y) / sqrt(d2 + 0.01)) / (0.55 + d2);
    room.visible = true;
    RE_Direct(room, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
    // Corners gather shade: near a wall, floor or ceiling, less of the room can be seen.
    vec3 near = min(vShip - lo, hi - vShip) + abs(normalize(vTNor)) * 4.0;
    float corner = smoothstep(-0.12, 0.75, min(near.x, min(near.y, near.z)));
    reflectedLight.indirectDiffuse += uRoomColor[i] * spill * 0.3 * mix(0.3, 1.0, corner) * material.diffuseColor;
    ao = min(ao, mix(1.0, mix(0.55, 1.0, corner), spill));
  }
  reflectedLight.directDiffuse *= mix(0.75, 1.0, ao);
  reflectedLight.indirectSpecular *= ao * (0.15 + 0.85 * uMains);
}`;

interface HardOptions {
  surface: THREE.Texture;
  /** Repeats a metre. */
  tile: number;
  bump?: number;
  interior?: boolean;
  /** Extra edits, and a key for what they are. */
  key?: string;
  edit?: (s: Shader) => void;
  params?: THREE.MeshStandardMaterialParameters;
}

/** Everything made or grown: colour from the vertices, and roughness, metal and glow from the `pbr` attribute. */
export function hardSurface(o: HardOptions): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, ...o.params });
  const glow = { value: 1 };
  mat.userData.glow = glow;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared, { tSurf: { value: o.surface }, uTile: { value: o.tile }, uBump: { value: o.bump ?? 1 }, uGlow: glow });
    if (o.interior) Object.assign(s.uniforms, inside);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>\n${TRI_VERT}\n${o.interior ? "varying vec3 vShip;" : ""}`)
      .replace("#include <begin_vertex>", `${TRI_BEGIN}\n${o.interior ? "#ifdef USE_INSTANCING\nvShip = (instanceMatrix * vec4(position, 1.0)).xyz;\n#else\nvShip = position;\n#endif" : ""}`);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\n${AIR_UNIFORMS}\n${TRI_FRAG}\n${o.interior ? ROOM_PARS : AIR}`)
      .replace("#include <map_fragment>", "triSample();\nvec3 paint = vColor.rgb;\n")
      .replace("#include <color_fragment>", "diffuseColor.rgb = paint * mix(surf.b * 2.0, 1.0, min(1.0, vPbr.z)) ;")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = clamp(vPbr.x * (0.45 + surf.a * 0.85), 0.05, 1.0);")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = vPbr.y;")
      .replace("#include <normal_fragment_maps>", "normal = normalize(vT2V * surfN);\n#ifdef DOUBLE_SIDED\n normal *= faceDirection;\n#endif")
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += paint * vPbr.z * uGlow;")
      .replace("#include <fog_fragment>", "")
      .replace("#include <opaque_fragment>", `#include <opaque_fragment>\n${o.interior ? "" : FOG}`);
    if (o.interior) {
      const begin = THREE.ShaderChunk.lights_fragment_begin.replace("getDirectionalLightInfo( directionalLight, directLight );", "getDirectionalLightInfo( directionalLight, directLight );\n directLight.color *= uSunIn;").replace("irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );", "");
      s.fragmentShader = s.fragmentShader.replace("#include <lights_fragment_begin>", begin).replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n${ROOM_LIGHT}`);
    }
    o.edit?.(s);
  };
  mat.customProgramCacheKey = () => `hard-${o.interior ? "in" : "out"}-${o.key ?? ""}`;
  return mat;
}

/** Textures and shared materials, made once. */
export class Library {
  readonly surfaces: Readonly<Record<SurfaceName, THREE.DataTexture>>;
  readonly noise = noiseTexture();
  readonly atlas = particleAtlas();
  /** Large painted structure: hulls and stations. */
  readonly hull: THREE.MeshStandardMaterial;
  /** Smaller made things in the open. */
  readonly prop: THREE.MeshStandardMaterial;
  /** Rock, plants and wreckage. */
  readonly stone: THREE.MeshStandardMaterial;
  /** Inside the ship: structure, and everything fitted to it. */
  readonly wall: THREE.MeshStandardMaterial;
  readonly fitting: THREE.MeshStandardMaterial;
  /** The pilot, in the light of the rooms. */
  readonly suit: THREE.MeshStandardMaterial;
  readonly glass: THREE.MeshStandardMaterial;

  constructor(size: number) {
    const names: SurfaceName[] = ["rock", "grit", "ice", "plate", "worn"];
    this.surfaces = Object.fromEntries(names.map((n) => [n, surfaceTexture(n, size)])) as Record<SurfaceName, THREE.DataTexture>;
    const s = this.surfaces;
    this.hull = hardSurface({ surface: s.plate, tile: 1 / 5.2, bump: 0.8 });
    this.prop = hardSurface({ surface: s.worn, tile: 0.8, bump: 0.7 });
    this.stone = hardSurface({ surface: s.rock, tile: 0.34, bump: 1.1 });
    this.wall = hardSurface({ surface: s.worn, tile: 0.4, bump: 0.22, interior: true });
    this.fitting = hardSurface({ surface: s.worn, tile: 0.8, bump: 0.22, interior: true });
    this.suit = hardSurface({ surface: s.worn, tile: 0.8, bump: 0.3, interior: true, key: "moving", edit: (o) => { o.vertexShader = o.vertexShader.replace("#include <common>", "#include <common>\nuniform mat4 uIntoShip;").replace("vShip = position;", "vShip = (uIntoShip * modelMatrix * vec4(position, 1.0)).xyz;"); } });
    this.glass = new THREE.MeshStandardMaterial({ color: 0x9fb4b8, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 0.5 });
  }

  dispose(): void {
    for (const t of Object.values(this.surfaces)) t.dispose();
    for (const d of [this.noise, this.atlas, this.hull, this.prop, this.stone, this.wall, this.fitting, this.suit, this.glass]) d.dispose();
  }
}
