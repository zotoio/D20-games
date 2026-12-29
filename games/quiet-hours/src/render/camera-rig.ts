import * as THREE from "three";

export interface CameraTargetState {
  pos: readonly [number, number, number];
  yaw: number;
  pitch: number;
  fov: number;
}

export interface CameraRig {
  readonly position: THREE.Vector3;
  readonly forward: THREE.Vector3;
  yaw: number;
  pitch: number;
  moveSpeed: number;
  yawVel: number;
  pitchVel: number;
  setTarget(target: CameraTargetState, snap?: boolean): void;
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

/**
 * Adaptive 3D camera controller managing the 5-Act perspective arc:
 * smoothly interpolates anchor position, pitch, yaw, and FOV between close first-person,
 * terrace-stage pullback, elevated diorama, open harbour vista, seated table, and dawn orbit
 * while preserving WASD/thumbstick exploration and drag-to-look offsets.
 */
export function createCameraRig(): CameraRig {
  const position = new THREE.Vector3(0, 2.4, 4.0);
  const anchorPos = new THREE.Vector3(0, 2.4, 4.0);
  const userOffset = new THREE.Vector3(0, 0, 0);
  const forward = new THREE.Vector3(0, 0, -1);

  let baseYaw = 0;
  let basePitch = -0.08;
  let lookYawOffset = 0;
  let lookPitchOffset = 0;
  let yaw = 0;
  let pitch = -0.08;
  let targetFov = 58;
  let currentFov = 58;
  let prevYaw = 0;
  let prevPitch = -0.08;
  let moveSpeed = 0;
  let yawVel = 0;
  let pitchVel = 0;

  const euler = new THREE.Euler(0, 0, 0, "YXZ");
  const rightVec = new THREE.Vector3();
  const fwdFlat = new THREE.Vector3();
  const desiredPos = new THREE.Vector3();

  return {
    position,
    forward,
    get yaw() {
      return yaw;
    },
    set yaw(v: number) {
      yaw = v;
      lookYawOffset = v - baseYaw;
    },
    get pitch() {
      return pitch;
    },
    set pitch(v: number) {
      pitch = v;
      lookPitchOffset = v - basePitch;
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
    setTarget(target, snap = false) {
      anchorPos.set(target.pos[0], target.pos[1], target.pos[2]);
      baseYaw = target.yaw;
      basePitch = target.pitch;
      targetFov = target.fov;
      if (snap) {
        userOffset.set(0, 0, 0);
        lookYawOffset = 0;
        lookPitchOffset = 0;
        position.copy(anchorPos);
        yaw = baseYaw;
        pitch = basePitch;
        prevYaw = yaw;
        prevPitch = pitch;
        currentFov = targetFov;
      }
    },
    resetForChapter() {
      userOffset.set(0, 0, 0);
      lookYawOffset = 0;
      lookPitchOffset = 0;
      moveSpeed = 0;
    },
    applyLookDelta(dxPx, dyPx) {
      lookYawOffset = THREE.MathUtils.clamp(lookYawOffset - dxPx * 0.0046, -Math.PI * 0.58, Math.PI * 0.58);
      lookPitchOffset = THREE.MathUtils.clamp(lookPitchOffset - dyPx * 0.004, -0.58, 0.58);
    },
    update(dt, moveX, moveZ, thumbX, thumbY, camera, reducedMotion) {
      const glide = Math.min(1, dt * (reducedMotion ? 18 : 5.2));
      const lookSmooth = Math.min(1, dt * (reducedMotion ? 18 : 11));

      const targetYaw = baseYaw + lookYawOffset;
      const targetPitch = THREE.MathUtils.clamp(basePitch + lookPitchOffset, -0.82, 0.65);
      yaw += (targetYaw - yaw) * lookSmooth;
      pitch += (targetPitch - pitch) * lookSmooth;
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
        const spd = 4.0 * dt;
        userOffset.addScaledVector(rightVec, inX * spd);
        userOffset.addScaledVector(fwdFlat, -inZ * spd);
        userOffset.x = THREE.MathUtils.clamp(userOffset.x, -5.2, 5.2);
        userOffset.z = THREE.MathUtils.clamp(userOffset.z, -4.6, 4.2);
      }

      desiredPos.copy(anchorPos).add(userOffset);
      position.lerp(desiredPos, glide);

      if (Math.abs(targetFov - currentFov) > 0.05) {
        currentFov += (targetFov - currentFov) * glide;
        camera.fov = currentFov;
        camera.updateProjectionMatrix();
      }

      euler.set(pitch, yaw, 0, "YXZ");
      camera.position.copy(position);
      camera.quaternion.setFromEuler(euler);
      camera.getWorldDirection(forward);
    },
  };
}
