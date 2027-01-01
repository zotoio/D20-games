import * as THREE from "three";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { publicAssetUrl, type PackedPbrSurface } from "@demos/render";

const LAND = new Set(["jungle", "sand", "basalt", "cave_rock", "concrete", "asphalt", "ash", "cobble"]);

let loader: KTX2Loader | null = null;

export function isLandSurface(name: string): boolean {
  return LAND.has(name);
}

/** Land maps ship at 1024 on High/Ultra, 512 on Medium, and 256 on Low/Mobile. */
export function landTextureSize(target: number): 256 | 512 | 1024 {
  if (target <= 256) return 256;
  if (target <= 512) return 512;
  return 1024;
}

function ktx2Loader(renderer: THREE.WebGLRenderer): KTX2Loader {
  if (!loader) {
    loader = new KTX2Loader();
    loader.setTranscoderPath(publicAssetUrl("assets/basis/"));
    loader.detectSupport(renderer);
  }
  return loader;
}

function flipRows(src: Uint8Array, size: number): Uint8Array {
  const row = size * 4;
  const out = new Uint8Array(src.length);
  for (let y = 0; y < size; y++) out.set(src.subarray((size - 1 - y) * row, (size - y) * row), y * row);
  return out;
}

async function decodeKtx2Rgba(url: string, size: number, renderer: THREE.WebGLRenderer): Promise<Uint8Array> {
  const tex = await ktx2Loader(renderer).loadAsync(url);
  tex.colorSpace = THREE.NoColorSpace;
  tex.flipY = false;
  const rt = new THREE.WebGLRenderTarget(size, size, {
    type: THREE.UnsignedByteType,
    format: THREE.RGBAFormat,
    colorSpace: THREE.NoColorSpace,
    depthBuffer: false,
    stencilBuffer: false,
  });
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const material = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  scene.add(quad);
  const prevTarget = renderer.getRenderTarget();
  const prevTone = renderer.toneMapping;
  const prevSpace = renderer.outputColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.setRenderTarget(rt);
  renderer.render(scene, camera);
  const raw = new Uint8Array(size * size * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, size, size, raw);
  renderer.setRenderTarget(prevTarget);
  renderer.toneMapping = prevTone;
  renderer.outputColorSpace = prevSpace;
  tex.dispose();
  material.dispose();
  quad.geometry.dispose();
  rt.dispose();
  return flipRows(raw, size);
}

function resizeRgba(src: Uint8Array, srcSize: number, dstSize: number): Uint8Array {
  if (srcSize === dstSize) return src;
  const canvas = document.createElement("canvas");
  canvas.width = srcSize;
  canvas.height = srcSize;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("2D canvas unavailable for KTX2 resize");
  const image = ctx.createImageData(srcSize, srcSize);
  image.data.set(src);
  ctx.putImageData(image, 0, 0);
  const out = document.createElement("canvas");
  out.width = dstSize;
  out.height = dstSize;
  const octx = out.getContext("2d", { willReadFrequently: true });
  if (!octx) throw new Error("2D canvas unavailable for KTX2 resize");
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = "high";
  octx.drawImage(canvas, 0, 0, dstSize, dstSize);
  return new Uint8Array(octx.getImageData(0, 0, dstSize, dstSize).data.buffer.slice(0));
}

/** Decode the three packed land maps from KTX2 into the same RGBA layout as the WebP loader. */
export async function loadPackedKtx2Surface(
  albedoUrl: string,
  detailUrl: string,
  mhUrl: string,
  targetSize: number,
  renderer: THREE.WebGLRenderer,
): Promise<PackedPbrSurface> {
  const [albedoSrc, detailSrc, mhSrc] = await Promise.all([
    decodeKtx2Rgba(albedoUrl, targetSize, renderer),
    decodeKtx2Rgba(detailUrl, targetSize, renderer),
    decodeKtx2Rgba(mhUrl, targetSize, renderer),
  ]);
  const albedo = resizeRgba(albedoSrc, targetSize, targetSize);
  const detail = resizeRgba(detailSrc, targetSize, targetSize);
  const mh = resizeRgba(mhSrc, targetSize, targetSize);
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
