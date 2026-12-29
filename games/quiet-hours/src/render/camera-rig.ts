import * as THREE from "three";

export interface CameraRig {
  readonly position: THREE.Vector3;
  readonly forward: THREE.Vector3;
  yaw: number;
  pitch: number;
  moveSpeed: number;
  yawVel: number;
  pitchVel: number;
  resetForChapter(): void;
  applyLookDelta(dxPx: number, dyPx: number): void;
  update(
    dt: number,
    moveX: number,
    moveZ: number,
    thumbX: number,
    thumbY: number,
    camera: THREE.PerspectiveCamera,
    reducedMotion: boolean,
  ): void;
}

const EYE_HEIGHT = 1.65;
const START_Z = 2.4;

/** Smooth first-person camera controller supporting WASD/Arrows, virtual thumbstick, and drag-to-look. */
export function createCameraRig(): CameraRig {
  const position = new THREE.Vector3(0, EYE_HEIGHT, START_Z);
  const forward = new THREE.Vector3(0, 0, -1);
  let yaw = 0;
  let pitch = -0.04;
  let targetYaw = 0;
  let targetPitch = -0.04;
  let prevYaw = 0;
  let prevPitch = -0.04;
  let moveSpeed = 0;
  let yawVel = 0;
  let pitchVel = 0;

  const euler = new THREE.Euler(0, 0, 0, "YXZ");
  const rightVec = new THREE.Vector3();
  const fwdFlat = new THREE.Vector3();

  return {
    position,
    forward,
    get yaw() {
      return yaw;
    },
    set yaw(v: number) {
      yaw = v;
      targetYaw = v;
    },
    get pitch() {
      return pitch;
    },
    set pitch(v: number) {
      pitch = v;
      targetPitch = v;
    },
    get moveSpeed() {
      return moveSpeed;
    },
    get yawVel() {
      return yawVel;
    },
    get pitchVel() {
      return pitchVel;
    },
    resetForChapter() {
      position.set(0, EYE_HEIGHT, START_Z);
      yaw = 0;
      pitch = -0.05;
      targetYaw = 0;
      targetPitch = -0.05;
      prevYaw = 0;
      prevPitch = -0.05;
      moveSpeed = 0;
    },
    applyLookDelta(dxPx, dyPx) {
      targetYaw = THREE.MathUtils.clamp(targetYaw - dxPx * 0.0048, -Math.PI * 0.68, Math.PI * 0.68);
      targetPitch = THREE.MathUtils.clamp(targetPitch - dyPx * 0.0042, -0.78, 0.72);
    },
    update(dt, moveX, moveZ, thumbX, thumbY, camera, reducedMotion) {
      const smooth = Math.min(1, dt * (reducedMotion ? 18 : 11));
      yaw += (targetYaw - yaw) * smooth;
      pitch += (targetPitch - pitch) * smooth;
      yawVel = (yaw - prevYaw) / Math.max(0.001, dt);
      pitchVel = (pitch - prevPitch) / Math.max(0.001, dt);
      prevYaw = yaw;
      prevPitch = pitch;

      const inX = THREE.MathUtils.clamp(moveX + thumbX, -1, 1);
      const inZ = THREE.MathUtils.clamp(moveZ + thumbY, -1, 1);
      const mag = Math.hypot(inX, inZ);
      moveSpeed = THREE.MathUtils.lerp(moveSpeed, Math.min(1, mag), Math.min(1, dt * 8));

      if (mag > 0.02) {
        fwdFlat.set(-Math.sin(yaw), 0, -Math.cos(yaw)).normalize();
        rightVec.set(Math.cos(yaw), 0, -Math.sin(yaw)).normalize();
        const spd = 4.2 * dt;
        position.addScaledVector(rightVec, inX * spd);
        position.addScaledVector(fwdFlat, -inZ * spd);
        // Keep Mara comfortably within the scenic coastal plaza
        position.x = THREE.MathUtils.clamp(position.x, -7.2, 7.2);
        position.z = THREE.MathUtils.clamp(position.z, -5.8, 5.8);
      }

      euler.set(pitch, yaw, 0, "YXZ");
      camera.position.copy(position);
      camera.quaternion.setFromEuler(euler);
      camera.getWorldDirection(forward);
    },
  };
}
