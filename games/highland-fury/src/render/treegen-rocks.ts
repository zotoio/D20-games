import * as THREE from "three";
import { configureGlbDecoders, loadGlb, publicAssetUrl } from "@demos/render";

export async function loadHighlandRock(renderer: THREE.WebGLRenderer, tier: "game" | "mobile"): Promise<{ geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial }> {
  configureGlbDecoders({
    dracoDecoderPath: publicAssetUrl("assets/draco/"),
    ktx2TranscoderPath: publicAssetUrl("assets/basis/"),
    renderer,
  });
  const gltf = await loadGlb(publicAssetUrl(`assets/foliage/granite/${tier}/LOD0.glb`));
  let geometry: THREE.BufferGeometry | null = null;
  let material: THREE.MeshStandardMaterial | null = null;
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || geometry) return;
    const cloned = obj.geometry.clone();
    cloned.applyMatrix4(obj.matrixWorld);
    geometry = cloned;
    const source = (Array.isArray(obj.material) ? obj.material[0] : obj.material) as THREE.MeshStandardMaterial;
    const clonedMat = source.clone();
    // Wool-diorama stone: keep the TreeGen rock shape, soften the realistic scan toward felted coastal stone.
    // Pull the scan toward the felted moss-stone of the wool diorama.
    clonedMat.color.set(0xc5cbb4);
    clonedMat.roughness = 0.98;
    clonedMat.normalScale.set(0.55, 0.55);
    clonedMat.metalness = 0;
    material = clonedMat;
  });
  if (!geometry || !material) throw new Error("TreeGen granite kit has no mesh");
  const meshGeometry: THREE.BufferGeometry = geometry;
  const meshMaterial: THREE.MeshStandardMaterial = material;
  meshGeometry.computeBoundingBox();
  const box = meshGeometry.boundingBox!;
  const size = new THREE.Vector3();
  box.getSize(size);
  const scale = 1 / Math.max(size.x, size.y, size.z, 0.001);
  meshGeometry.scale(scale, scale, scale);
  meshGeometry.translate(0, -box.min.y * scale, 0);
  return { geometry: meshGeometry, material: meshMaterial };
}
