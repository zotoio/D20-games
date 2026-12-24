import * as THREE from "three";
import { System } from "../system.ts";

/** One lamp, worn on foot and mounted on whatever the player drives. */
export class Lamp extends System {
  on = false;

  toggle(): void {
    this.on = !this.on;
    const v = this.game.sys.garage.riding;
    if (v) v.lights = this.on;
    this.game.sound("click");
  }

  override frame(): void {
    const { stage, player, sys } = this.game;
    const s = stage.fx.spot;
    if (!this.on || !player.alive) {
      s.intensity = 0;
      return;
    }
    const cam = stage.camera;
    const v = sys.garage.riding;
    const d = new THREE.Vector3();
    if (v) {
      d.set(0, -0.06, -1).applyQuaternion(v.quat);
      s.position.copy(v.rig.root.position).addScaledVector(d, 1.9);
      s.position.y += 1;
      s.intensity = 520;
      s.angle = 0.62;
    } else {
      cam.getWorldDirection(d);
      s.position.set(0.18, -0.12, 0).applyQuaternion(cam.quaternion).add(cam.position);
      s.intensity = stage.under > 0.3 ? 150 : 210;
      s.angle = 0.46;
    }
    s.target.position.copy(s.position).addScaledVector(d, 20);
    s.target.updateMatrixWorld();
  }

  override dispose(): void {
    this.game.stage.fx.spot.intensity = 0;
  }
}
