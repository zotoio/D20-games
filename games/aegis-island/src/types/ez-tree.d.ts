declare module "ez-tree-core" {
  import type * as THREE from "three";
  export class Tree extends THREE.Group {
    branchesMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhongMaterial>;
    leavesMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhongMaterial>;
    options: {
      seed: number;
      bark: { type: string; textured: boolean };
      branch: {
        levels: number;
        children: Record<number, number>;
        length: Record<number, number>;
        radius: Record<number, number>;
        sections: Record<number, number>;
        segments: Record<number, number>;
        start: Record<number, number>;
        angle: Record<number, number>;
        gnarliness: Record<number, number>;
      };
      leaves: { type: string; billboard: string; count: number; size: number; start: number; sizeVariance: number };
    };
    loadPreset(name: string): void;
    generate(): void;
  }
}
declare module "ez-tree-assets/*" {
  const url: string;
  export default url;
}
