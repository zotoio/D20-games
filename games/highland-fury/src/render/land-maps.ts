import * as THREE from "three";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { publicAssetUrl } from "@demos/render";

export interface HighlandLandMaps {
  turf: THREE.Texture;
  detail: THREE.Texture;
  normal: THREE.Texture;
}

let loader: KTX2Loader | null = null;

function ktx2Loader(renderer: THREE.WebGLRenderer): KTX2Loader {
  if (!loader) {
    loader = new KTX2Loader();
    loader.setTranscoderPath(publicAssetUrl("assets/basis/"));
    loader.detectSupport(renderer);
  }
  return loader;
}

function finish(tex: THREE.Texture, srgb: boolean, repeat: number, aniso: number): THREE.Texture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = aniso;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Compressed wool-diorama ground maps. Mobile uses the 256 set; desktop uses 512. */
export async function loadHighlandLandMaps(renderer: THREE.WebGLRenderer, mobile: boolean): Promise<HighlandLandMaps> {
  const dir = mobile ? "256" : "512";
  const aniso = mobile ? 2 : 8;
  const ktx2 = ktx2Loader(renderer);
  const [turf, detail, normal] = await Promise.all([
    ktx2.loadAsync(publicAssetUrl(`assets/textures/ktx2/${dir}/turf_albedo.ktx2`)),
    ktx2.loadAsync(publicAssetUrl(`assets/textures/ktx2/${dir}/terrain_detail.ktx2`)),
    ktx2.loadAsync(publicAssetUrl(`assets/textures/ktx2/${dir}/terrain_normal.ktx2`)),
  ]);
  return {
    turf: finish(turf, true, 7, aniso),
    detail: finish(detail, true, 28, aniso),
    normal: finish(normal, false, 28, aniso),
  };
}
