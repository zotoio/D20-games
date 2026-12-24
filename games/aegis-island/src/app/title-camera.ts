import type { Stage } from "../render/stage.ts";

/** Drifts along the shore behind the title, with the crater in view. */
export class TitleCamera {
  private clock = 0;

  update(s: Stage, dt: number): void {
    this.clock += dt;
    const w = s.world;
    const v = w.volcano;
    const a = Math.atan2(w.spawn.z - v.z, w.spawn.x - v.x) + Math.sin(this.clock * 0.02) * 0.35;
    const r = Math.hypot(w.spawn.z - v.z, w.spawn.x - v.x) + 30;
    const x = v.x + Math.cos(a) * r;
    const z = v.z + Math.sin(a) * r;
    const y = Math.max(s.collision.groundAt(x, z, 1e4, 0), 0) + 24;
    s.camera.position.set(x, y, z);
    s.camera.fov = 50;
    s.camera.updateProjectionMatrix();
    s.camera.lookAt(v.x + Math.sin(a) * 210, 95, v.z - Math.cos(a) * 210);
  }
}
