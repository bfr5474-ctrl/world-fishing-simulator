import * as THREE from 'three';
import {
  SKIN_TONES,
  JACKET_COLORS,
  DEFAULT_APPEARANCE,
  getColorHex
} from '@shared/characterOptions.js';

// First-person viewmodel: visible forearms, hands, wristwatch & fishing rod held naturally
export class FirstPersonRig {
  constructor(camera) {
    this.camera = camera;
    this.root = new THREE.Group();
    this.camera.add(this.root);
    this.root.visible = false;

    this._time = 0;
    this._bobPhase = 0;
    this._swayX = 0;
    this._swayY = 0;

    this._build();
  }

  _build() {
    this.mats = {
      skin: new THREE.MeshStandardMaterial({ roughness: 0.58 }),
      sleeve: new THREE.MeshStandardMaterial({ roughness: 0.78 }),
      cork: new THREE.MeshStandardMaterial({ color: 0xbd9462, roughness: 0.92 }),
      blank: new THREE.MeshStandardMaterial({ color: 0x1e252c, metalness: 0.45, roughness: 0.3 }),
      metal: new THREE.MeshStandardMaterial({ color: 0xc5ccd1, metalness: 0.85, roughness: 0.25 }),
      strap: new THREE.MeshStandardMaterial({ color: 0x26292c, roughness: 0.5 })
    };

    // Right hand & forearm gripping the fishing rod handle
    this.rodAssembly = new THREE.Group();
    this.rodAssembly.position.set(0.28, -0.24, -0.44);
    this.rodAssembly.rotation.set(-0.14, 0.12, 0.06);
    this.root.add(this.rodAssembly);

    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 0.36, 10), this.mats.cork);
    grip.rotation.x = Math.PI * 0.5;
    grip.position.z = -0.02;
    this.rodAssembly.add(grip);

    const reelSeat = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.12, 10), this.mats.metal);
    reelSeat.rotation.x = Math.PI * 0.5;
    reelSeat.position.z = -0.20;
    this.rodAssembly.add(reelSeat);

    // Spinning reel body + bail arm under rod
    const reelStem = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.065, 0.024), this.mats.metal);
    reelStem.position.set(0, -0.045, -0.19);
    const spool = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.055, 14), this.mats.metal);
    spool.rotation.x = Math.PI * 0.5;
    spool.position.set(0, -0.08, -0.22);
    const crank = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.012, 0.014), this.mats.metal);
    crank.position.set(-0.045, -0.08, -0.19);
    this.rodAssembly.add(reelStem, spool, crank);

    // Tapered carbon fishing rod blank extending straight out of the reel seat (zero gap!)
    const rodPivot = new THREE.Group();
    rodPivot.position.set(0, 0.0, -0.24);
    rodPivot.rotation.x = 0.18;
    const blank = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.017, 1.95, 10), this.mats.blank);
    blank.rotation.x = Math.PI * 0.5;
    blank.position.set(0, 0, -0.975);
    rodPivot.add(blank);

    // Line guides along rod blank in exact local blank space
    for (const t of [0.22, 0.48, 0.74, 0.96]) {
      const guide = new THREE.Mesh(new THREE.TorusGeometry(0.016 * (1 - t * 0.45), 0.0024, 6, 10), this.mats.metal);
      guide.position.set(0, -0.02, -t * 1.95);
      rodPivot.add(guide);
    }
    this.rodAssembly.add(rodPivot);

    // Right forearm + sleeve + hand
    const rightSleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.32, 6, 10), this.mats.sleeve);
    rightSleeve.rotation.x = Math.PI * 0.42;
    rightSleeve.position.set(0.06, -0.1, 0.25);
    const rightHand = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 10), this.mats.skin);
    rightHand.scale.set(0.95, 0.85, 1.15);
    rightHand.position.set(0.01, -0.01, -0.04);
    this.rodAssembly.add(rightSleeve, rightHand);

    // Left hand steadying near the reel crank + wristwatch
    const leftArm = new THREE.Group();
    leftArm.position.set(-0.31, -0.28, -0.40);
    leftArm.rotation.set(-0.16, -0.45, -0.22);
    const lSleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.34, 6, 10), this.mats.sleeve);
    lSleeve.rotation.x = Math.PI * 0.46;
    lSleeve.position.set(0, -0.05, 0.22);
    const watch = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.025, 12), this.mats.strap);
    watch.rotation.x = Math.PI * 0.46;
    watch.position.set(0, -0.025, 0.05);
    const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 10), this.mats.skin);
    lHand.scale.set(0.95, 0.82, 1.15);
    lHand.position.set(0, -0.01, -0.04);
    leftArm.add(lSleeve, watch, lHand);
    this.root.add(leftArm);
    this.leftArm = leftArm;
  }

  applyAppearance(app = DEFAULT_APPEARANCE) {
    this.mats.skin.color.set(getColorHex(SKIN_TONES, app.skinTone));
    this.mats.sleeve.color.set(getColorHex(JACKET_COLORS, app.jacketColor));
  }

  setVisible(flag) {
    this.root.visible = flag;
  }

  addLookSway(dx, dy) {
    this._swayX = THREE.MathUtils.clamp(this._swayX - dx * 0.00055, -0.06, 0.06);
    this._swayY = THREE.MathUtils.clamp(this._swayY + dy * 0.00045, -0.045, 0.045);
  }

  update(dt, speed, anim, grounded) {
    if (!this.root.visible) return;
    this._time += dt;

    // Spring sway back to center
    this._swayX *= Math.pow(0.001, dt);
    this._swayY *= Math.pow(0.001, dt);

    const moving = speed > 0.3 && grounded;
    const freq = anim === 'run' ? 11.0 : 7.2;
    if (moving) this._bobPhase += dt * freq;

    const bobAmp = moving ? (anim === 'run' ? 0.024 : 0.012) : 0.004;
    const bobX = moving ? Math.cos(this._bobPhase * 0.5) * bobAmp : 0;
    const bobY = moving ? Math.abs(Math.sin(this._bobPhase)) * bobAmp : Math.sin(this._time * 1.9) * 0.005;
    const sprintTilt = anim === 'run' ? -0.18 : 0;
    const jumpDip = grounded ? 0 : -0.045;

    this.rodAssembly.position.set(0.28 + this._swayX + bobX, -0.24 + this._swayY - bobY + jumpDip, -0.44);
    this.rodAssembly.rotation.set(-0.14 + sprintTilt, 0.12 + this._swayX * 1.4, 0.06 - bobX * 1.5);

    this.leftArm.position.set(-0.31 + this._swayX * 0.8 - bobX * 0.6, -0.28 + this._swayY * 0.8 - bobY * 0.8 + jumpDip, -0.40);
  }
}
