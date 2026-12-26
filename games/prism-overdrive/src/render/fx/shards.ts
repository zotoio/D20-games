import * as THREE from "three";
import { glass } from "../furniture.ts";
import { Bin, type Part, type Shared } from "../kit.ts";

/** Broken glass. The rules move each piece as a loose body, and this draws them all in one call. */
export class Shards implements Part {
  readonly object: THREE.InstancedMesh;
  private readonly bin = new Bin();
  private readonly tint: THREE.InstancedBufferAttribute;

  constructor(most: number, shared: Shared) {
    // A splinter: a flat, crooked wedge.
    const p = [[-1, -1, -0.6], [1, -0.7, -0.2], [0.3, 1, 0.1], [-0.4, 0.1, 1], [0.7, -0.9, 0.8]] as const;
    const faces = [[0, 2, 1], [0, 3, 2], [2, 3, 4], [1, 2, 4], [0, 1, 4], [0, 4, 3]] as const;
    const g = this.bin.keep(new THREE.BufferGeometry());
    g.setAttribute("position", new THREE.Float32BufferAttribute(faces.flatMap((f) => f.flatMap((i) => [...p[i]!])), 3));
    g.computeVertexNormals();
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4);
    g.setAttribute("aExtra", this.tint);
    const material = this.bin.keep(glass(shared));
    material.side = THREE.DoubleSide;
    this.object = this.bin.keep(new THREE.InstancedMesh(g, material, most));
    this.object.count = 0;
    this.object.frustumCulled = false;
  }

  begin(): void {
    this.object.count = 0;
  }
  put(matrix: THREE.Matrix4, tint: number): void {
    const i = this.object.count++;
    this.object.setMatrixAt(i, matrix);
    this.tint.setX(i, tint);
  }
  end(): void {
    this.object.instanceMatrix.needsUpdate = true;
    this.tint.needsUpdate = true;
  }

  dispose(): void {
    this.bin.empty();
  }
}
