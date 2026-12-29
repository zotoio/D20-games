import * as THREE from "three";

export type PbrTier = "low" | "medium" | "high" | "ultra";

/** Packed dual-map PBR surface: `albedo` (sRGB RGB + height A) and `detail` (normal XY + roughness B + metalness A). */
export interface PackedPbrSurface {
  albedo: Uint8Array;
  detail: Uint8Array;
  size: number;
}

/**
 * Picks the texture resolution subdirectory for a quality tier.
 * Ultra uses crisp 2K WebP PBR maps (4x pixel density vs 1K);
 * High uses 1K WebP maps; Low & Medium use lightweight 512px WebP maps.
 */
export function pbrTierDir(tier: PbrTier): "2k" | "1k" | "512" {
  if (tier === "ultra") return "2k";
  if (tier === "high") return "1k";
  return "512";
}

/** Target DataArrayTexture / surface dimension for each tier. */
export function pbrTierSize(tier: PbrTier): 2048 | 1024 | 512 | 256 {
  if (tier === "ultra") return 2048;
  if (tier === "high") return 1024;
  if (tier === "medium") return 512;
  return 256;
}

const rawImageCache = new Map<string, Promise<Uint8Array>>();

async function decodeImageRgba(url: string, targetSize: number): Promise<Uint8Array> {
  const key = `${url}@${targetSize}`;
  let pending = rawImageCache.get(key);
  if (pending) return pending;

  pending = (async () => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to fetch PBR texture ${url}: HTTP ${res.status}`);
    const blob = await res.blob();
    const bitmap = await createImageBitmap(blob, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
    try {
      const canvas = document.createElement("canvas");
      canvas.width = targetSize;
      canvas.height = targetSize;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("2D canvas context unavailable for PBR decode");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(bitmap, 0, 0, targetSize, targetSize);
      const data = ctx.getImageData(0, 0, targetSize, targetSize).data;
      return new Uint8Array(data.buffer.slice(0));
    } finally {
      bitmap.close();
    }
  })().catch((err) => {
    rawImageCache.delete(key);
    throw err;
  });

  rawImageCache.set(key, pending);
  return pending;
}

/**
 * Loads three opaque RGB WebP PBR maps (`albedo`, `detail=[nx,ny,rough]`, `mh=[metal,height,0]`)
 * and repacks them into engine RGBA byte buffers (`albedo=[r,g,b,height]`, `detail=[nx,ny,rough,metal]`).
 * Keeping all WebP files opaque avoids lossy alpha-0 RGB erasure and Canvas2D premultiplication loss.
 */
export async function loadPackedPbrSurface(albedoUrl: string, detailUrl: string, mhUrl: string, targetSize: number): Promise<PackedPbrSurface> {
  const [albedo, detail, mh] = await Promise.all([
    decodeImageRgba(albedoUrl, targetSize),
    decodeImageRgba(detailUrl, targetSize),
    decodeImageRgba(mhUrl, targetSize),
  ]);
  const pixels = targetSize * targetSize;
  const albOut = new Uint8Array(pixels * 4);
  const detOut = new Uint8Array(pixels * 4);
  for (let i = 0; i < pixels; i++) {
    const k = i * 4;
    albOut[k] = albedo[k]!;
    albOut[k + 1] = albedo[k + 1]!;
    albOut[k + 2] = albedo[k + 2]!;
    albOut[k + 3] = mh[k + 1]!;
    detOut[k] = detail[k]!;
    detOut[k + 1] = detail[k + 1]!;
    detOut[k + 2] = detail[k + 2]!;
    detOut[k + 3] = mh[k]!;
  }
  return { albedo: albOut, detail: detOut, size: targetSize };
}

const cutoutCache = new Map<string, Promise<THREE.Texture>>();

/**
 * Loads an alpha-cutout RGBA foliage/decal texture (e.g. palm frond, fern frond)
 * once and caches it with anisotropic mipmap filtering and sRGB color space.
 */
export function loadPbrCutoutTexture(url: string, aniso = 8): Promise<THREE.Texture> {
  let pending = cutoutCache.get(url);
  if (pending) return pending;

  const loader = new THREE.TextureLoader();
  pending = loader
    .loadAsync(url)
    .then((tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = aniso;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.needsUpdate = true;
      return tex;
    })
    .catch((err) => {
      cutoutCache.delete(url);
      throw err;
    });

  cutoutCache.set(url, pending);
  return pending;
}

/** Clears cached decoded byte buffers when rebuilding across texture tiers. */
export function clearPbrCache(): void {
  rawImageCache.clear();
}

/**
 * Reusable GLSL anti-tiling snippet: blends a primary sample with a rotated,
 * irrational-scale secondary sample to hide macro repetition on cliffs, ground, and walls.
 */
export const ANTI_TILE_GLSL = /* glsl */ `
vec4 sampleAntiTile(sampler2D tex, vec2 uv, float m) {
  vec2 uv2 = vec2(uv.x * 0.809 - uv.y * 0.588, uv.x * 0.588 + uv.y * 0.809) * 0.371 + vec2(0.317, 0.713);
  return mix(texture2D(tex, uv), texture2D(tex, uv2), m);
}
`;
