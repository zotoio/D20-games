import * as THREE from "three";
import { BEACONS } from "../content/beacons.ts";
import { RULES } from "../content/rules.ts";
import type { Arena } from "../world/arena.ts";

/** Everything drawn for one run. Whatever it allocates, `dispose` frees. */
export class Stage {
  readonly player: THREE.Mesh;
  readonly beacons: readonly THREE.Mesh[];
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  private readonly owned: { dispose(): void }[] = [];

  constructor(renderer: THREE.WebGLRenderer, arena: Arena) {
    this.renderer = renderer;
    this.scene.background = new THREE.Color(0x10181b);
    this.camera.position.set(0, 24, 19);
    this.camera.lookAt(0, 0, 1);
    const sun = new THREE.DirectionalLight(0xffffff, 2.4);
    sun.position.set(6, 12, 4);
    this.scene.add(sun, new THREE.HemisphereLight(0xbfd8dc, 0x2a3438, 1.2));

    const floor = this.mesh(new THREE.BoxGeometry(RULES.arena * 2, 0.5, RULES.arena * 2), 0x2b3a3f);
    floor.position.y = -0.25;
    this.player = this.mesh(new THREE.SphereGeometry(RULES.playerSize, 24, 16), 0xe8eef0);
    this.beacons = arena.beacons.map((b) => {
      const def = BEACONS[b.kind];
      const m = this.mesh(new THREE.OctahedronGeometry(def.size), def.color);
      m.position.set(b.x, 0.7, b.z);
      return m;
    });
  }

  resize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    for (const o of this.owned) o.dispose();
    this.scene.clear();
  }

  private mesh(geometry: THREE.BufferGeometry, color: number): THREE.Mesh {
    const material = new THREE.MeshStandardMaterial({ color, roughness: 0.6 });
    this.owned.push(geometry, material);
    const m = new THREE.Mesh(geometry, material);
    this.scene.add(m);
    return m;
  }
}
