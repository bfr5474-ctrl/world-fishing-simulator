import * as THREE from 'three';
import {
  CAMERA_MODES,
  PLAYER_EYE_HEIGHT,
  PLAYER_CROUCH_EYE
} from '@shared/constants.js';
import { getSurfaceInfo, resolveWorldCollisions } from '@shared/worldData.js';

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.mode = CAMERA_MODES.THIRD_PERSON;
    this.tpDistance = 5.4;
    this.targetTpDistance = 5.4;
    this.yaw = Math.PI;
    this.pitch = -0.12;
    this.sensitivity = 0.0024;
    this._currentEye = PLAYER_EYE_HEIGHT;
    this._pos = new THREE.Vector3();
    this._lookAt = new THREE.Vector3();
  }

  toggleMode() {
    this.mode = this.mode === CAMERA_MODES.FIRST_PERSON
      ? CAMERA_MODES.THIRD_PERSON
      : CAMERA_MODES.FIRST_PERSON;
    return this.mode;
  }

  setMode(mode) {
    this.mode = mode === CAMERA_MODES.FIRST_PERSON ? CAMERA_MODES.FIRST_PERSON : CAMERA_MODES.THIRD_PERSON;
  }

  adjustZoom(deltaY) {
    if (this.mode !== CAMERA_MODES.THIRD_PERSON) return;
    this.targetTpDistance = THREE.MathUtils.clamp(this.targetTpDistance + deltaY * 0.004, 2.8, 10.0);
  }

  applyLookDelta(dx, dy) {
    this.yaw -= dx * this.sensitivity;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * this.sensitivity, -1.28, 1.15);
  }

  update(dt, playerPos, crouch, headBobOffset = 0) {
    const targetEye = crouch ? PLAYER_CROUCH_EYE : PLAYER_EYE_HEIGHT;
    this._currentEye += (targetEye - this._currentEye) * Math.min(1, dt * 12);
    this.tpDistance += (this.targetTpDistance - this.tpDistance) * Math.min(1, dt * 10);

    const anchorX = playerPos.x;
    const anchorY = playerPos.y + this._currentEye + headBobOffset;
    const anchorZ = playerPos.z;

    if (this.mode === CAMERA_MODES.FIRST_PERSON) {
      this.camera.position.set(anchorX, anchorY, anchorZ);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.y = this.yaw;
      this.camera.rotation.x = this.pitch;
      this.camera.rotation.z = 0;
      return;
    }

    // Third-person spring-arm orbiting behind angler shoulder
    const cosP = Math.cos(this.pitch);
    const sinP = Math.sin(this.pitch);
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);

    const dist = this.tpDistance;
    let camX = anchorX + sinY * cosP * dist;
    let camY = anchorY - sinP * dist + 0.55;
    let camZ = anchorZ + cosY * cosP * dist;

    // Gentle wall avoidance check against solid buildings
    const colSafe = resolveWorldCollisions(camX, camZ, 0.35);
    camX = colSafe.x;
    camZ = colSafe.z;

    // Prevent camera from dipping below terrain or pier
    const surf = getSurfaceInfo(camX, camZ);
    camY = Math.max(camY, surf.groundY + 0.45);

    this._pos.set(camX, camY, camZ);
    this.camera.position.lerp(this._pos, Math.min(1, dt * 18));

    // Look slightly ahead of the angler's shoulders
    this._lookAt.set(
      anchorX - sinY * 1.4,
      anchorY + sinP * 0.6,
      anchorZ - cosY * 1.4
    );
    this.camera.lookAt(this._lookAt);
  }
}
