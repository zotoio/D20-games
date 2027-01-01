import * as THREE from "three";
import { loadGlb, publicAssetUrl } from "@demos/render";

export interface KitPart {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  leaf: boolean;
}

export interface TreeKit {
  near: KitPart[];
  mid: KitPart[];
  height: number;
}

function partsOf(scene: THREE.Object3D, height: number, aniso: number): KitPart[] {
  scene.updateMatrixWorld(true);
  const parts: KitPart[] = [];
  scene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const geometry = obj.geometry.clone();
    geometry.applyMatrix4(obj.matrixWorld);
    const source = (Array.isArray(obj.material) ? obj.material[0] : obj.material) as THREE.MeshStandardMaterial;
    const material = source.clone();
    material.side = THREE.DoubleSide;
    if (material.map) material.map.anisotropy = aniso;
    if (material.normalMap) material.normalMap.anisotropy = aniso;
    const leaf = material.alphaTest > 0 || material.transparent || /leaf/i.test(material.name);
    if (leaf) {
      material.alphaTest = Math.max(material.alphaTest, 0.35);
      material.transparent = false;
    }
    parts.push({ geometry, material, leaf });
  });
  const box = new THREE.Box3();
  for (const part of parts) {
    part.geometry.computeBoundingBox();
    box.union(part.geometry.boundingBox!);
  }
  const tall = Math.max(0.001, box.max.y - Math.min(0, box.min.y));
  const scale = height / tall;
  for (const part of parts) {
    part.geometry.scale(scale, scale, scale);
    part.geometry.translate(0, -box.min.y * scale, 0);
  }
  return parts;
}

/** Loads a compressed TreeGen LOD chain and scales it to `height` metres. */
export async function loadTreeKit(id: string, tier: "game" | "mobile", height: number, aniso: number): Promise<TreeKit> {
  const root = publicAssetUrl(`assets/foliage/${id}/${tier}`);
  const [near, mid] = await Promise.all([loadGlb(`${root}/LOD0.glb`), loadGlb(`${root}/LOD2.glb`)]);
  return { near: partsOf(near.scene, height, aniso), mid: partsOf(mid.scene, height, aniso), height };
}

export async function loadRockKit(id: string, tier: "game" | "mobile", aniso: number): Promise<KitPart[]> {
  const gltf = await loadGlb(publicAssetUrl(`assets/foliage/${id}/${tier}/LOD0.glb`));
  const parts = partsOf(gltf.scene, 1, aniso);
  for (const part of parts) {
    part.material.side = THREE.FrontSide;
    part.material.roughness = Math.max(part.material.roughness, 0.92);
    part.material.metalness = 0;
  }
  return parts;
}
