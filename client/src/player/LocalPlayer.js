import { stepPlayerKinematics } from '@shared/worldData.js';
import { TICK_DT } from '@shared/constants.js';
import { MSG } from '@shared/protocol.js';

export class LocalPlayer {
  constructor(network, cameraRig, characterRig, fpRig, audio) {
    this.network = network;
    this.cameraRig = cameraRig;
    this.characterRig = characterRig;
    this.fpRig = fpRig;
    this.audio = audio;

    this.state = {
      x: 0,
      y: 2.25,
      z: 26,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: Math.PI,
      pitch: -0.1,
      grounded: true,
      crouch: false,
      anim: 'idle',
      speed: 0,
      surface: 'stone',
      zone: 'Harbour Square'
    };

    this.keys = new Set();
    this.seq = 0;
    this._sendAccum = 0;
    this._footstepTimer = 0;
    this._bobTime = 0;
    this.enabled = false;
    this.uiBlocked = false;
  }

  initFromWelcome(self) {
    if (self?.state) {
      Object.assign(this.state, self.state);
      this.cameraRig.yaw = this.state.yaw;
      this.cameraRig.pitch = this.state.pitch;
    }
    this.enabled = true;
  }

  handleKeyDown(code) {
    this.keys.add(code);
  }

  handleKeyUp(code) {
    this.keys.delete(code);
  }

  clearKeys() {
    this.keys.clear();
  }

  reconcile(snapshotPlayer) {
    if (!snapshotPlayer) return;
    // Soft reconciliation keeps zero jitter while honoring authoritative server position
    const dx = snapshotPlayer.x - this.state.x;
    const dy = snapshotPlayer.y - this.state.y;
    const dz = snapshotPlayer.z - this.state.z;
    const dist = Math.hypot(dx, dy, dz);

    if (dist > 3.2) {
      // Snap on major correction (e.g. anti-cheat / teleport / respawn)
      this.state.x = snapshotPlayer.x;
      this.state.y = snapshotPlayer.y;
      this.state.z = snapshotPlayer.z;
      this.state.vy = snapshotPlayer.vy;
    } else if (dist > 0.08) {
      this.state.x += dx * 0.22;
      this.state.y += dy * 0.25;
      this.state.z += dz * 0.22;
    }
    this.state.zone = snapshotPlayer.zName || this.state.zone;
  }

  update(dt) {
    if (!this.enabled) return;

    let moveX = 0;
    let moveZ = 0;
    let sprint = false;
    let crouch = false;
    let jump = false;

    if (!this.uiBlocked) {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveZ += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveZ -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
      sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
      crouch = this.keys.has('KeyC') || this.keys.has('ControlLeft');
      jump = this.keys.has('Space');
    }

    const input = {
      moveX,
      moveZ,
      yaw: this.cameraRig.yaw,
      pitch: this.cameraRig.pitch,
      sprint,
      crouch,
      jump
    };

    // Immediate client prediction using exact shared kinematics
    stepPlayerKinematics(this.state, input, dt);

    // Stream inputs to authoritative server at 20Hz
    this._sendAccum += dt;
    if (this._sendAccum >= TICK_DT) {
      const sendDt = Math.min(0.1, this._sendAccum);
      this._sendAccum = 0;
      this.seq++;
      this.network.send(MSG.C_INPUT, {
        seq: this.seq,
        moveX: input.moveX,
        moveZ: input.moveZ,
        yaw: Number(input.yaw.toFixed(4)),
        pitch: Number(input.pitch.toFixed(4)),
        sprint: input.sprint,
        crouch: input.crouch,
        jump: input.jump,
        dt: Number(sendDt.toFixed(4))
      });
    }

    // Update 3D character mesh & FP viewmodel visibility
    const isFP = this.cameraRig.mode === 'first';
    this.characterRig.root.visible = !isFP;
    this.fpRig.setVisible(isFP);

    this.characterRig.root.position.set(this.state.x, this.state.y, this.state.z);
    this.characterRig.root.rotation.y = this.state.yaw;
    this.characterRig.updateAnimation(dt, this.state.anim, this.state.speed, this.state.pitch);

    this.fpRig.update(dt, this.state.speed, this.state.anim, this.state.grounded);

    // Subtle head bob & surface-aware footsteps audio
    let bobOffset = 0;
    if (this.state.grounded && this.state.speed > 0.45) {
      const freq = this.state.anim === 'run' ? 11.2 : 7.6;
      this._bobTime += dt * freq;
      bobOffset = isFP ? Math.sin(this._bobTime) * (this.state.anim === 'run' ? 0.048 : 0.025) : 0;

      this._footstepTimer -= dt;
      if (this._footstepTimer <= 0) {
        this._footstepTimer = this.state.anim === 'run' ? 0.30 : (this.state.anim === 'crouch_walk' ? 0.56 : 0.44);
        this.audio.playFootstep(this.state.surface, this.state.anim === 'run');
      }
    } else {
      this._footstepTimer = 0.08;
    }

    this.cameraRig.update(dt, this.state, this.state.crouch, bobOffset);
  }
}
