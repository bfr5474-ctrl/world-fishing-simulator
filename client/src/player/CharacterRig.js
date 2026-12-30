import * as THREE from 'three';
import {
  SKIN_TONES,
  HAIR_COLORS,
  JACKET_COLORS,
  PANTS_COLORS,
  BOOT_COLORS,
  DEFAULT_APPEARANCE,
  getColorHex,
  getBuildScales
} from '@shared/characterOptions.js';

// Full articulated 3D angler humanoid with customizable appearance and procedural animations
export class CharacterRig {
  constructor(appearance = DEFAULT_APPEARANCE) {
    this.root = new THREE.Group();
    this.bodyGroup = new THREE.Group();
    this.root.add(this.bodyGroup);

    this.appearance = { ...DEFAULT_APPEARANCE, ...appearance };
    this._animTime = 0;

    this._buildSkeleton();
    this.applyAppearance(this.appearance);
  }

  _buildSkeleton() {
    this.mats = {
      skin: new THREE.MeshStandardMaterial({ roughness: 0.62 }),
      hair: new THREE.MeshStandardMaterial({ roughness: 0.78 }),
      jacket: new THREE.MeshStandardMaterial({ roughness: 0.76 }),
      vest: new THREE.MeshStandardMaterial({ color: 0x3b4039, roughness: 0.85 }),
      pants: new THREE.MeshStandardMaterial({ roughness: 0.82 }),
      boot: new THREE.MeshStandardMaterial({ roughness: 0.48 }),
      hat: new THREE.MeshStandardMaterial({ roughness: 0.74 }),
      metal: new THREE.MeshStandardMaterial({ color: 0xc2c8cc, metalness: 0.85, roughness: 0.25 }),
      cork: new THREE.MeshStandardMaterial({ color: 0xb89060, roughness: 0.92 }),
      rodBlank: new THREE.MeshStandardMaterial({ color: 0x222930, metalness: 0.4, roughness: 0.35 })
    };

    // Hips / pelvis pivot (at y=0.92 standing)
    this.hips = new THREE.Group();
    this.hips.position.y = 0.92;
    this.bodyGroup.add(this.hips);

    // Solid pelvis + utility belt bridging jacket and waders seamlessly (eliminates any gap)
    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.22, 0.23), this.mats.pants);
    pelvis.position.y = 0.0;
    pelvis.castShadow = true;
    this.hips.add(pelvis);

    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.065, 0.26), this.mats.boot);
    belt.position.y = 0.04;
    this.hips.add(belt);

    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.03), this.mats.metal);
    buckle.position.set(0, 0.04, -0.135);
    this.hips.add(buckle);

    // Torso
    this.torso = new THREE.Group();
    this.hips.add(this.torso);

    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 0.24), this.mats.jacket);
    chest.position.y = 0.29;
    chest.castShadow = true;
    chest.receiveShadow = true;
    this.torso.add(chest);

    // Utility angler vest over jacket
    const vest = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.36, 0.265), this.mats.vest);
    vest.position.y = 0.24;
    vest.castShadow = true;
    this.torso.add(vest);

    // Collar detail
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.08, 10), this.mats.jacket);
    collar.position.y = 0.57;
    this.torso.add(collar);

    // Neck & Head
    this.headGroup = new THREE.Group();
    this.headGroup.position.y = 0.62;
    this.torso.add(this.headGroup);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.1, 10), this.mats.skin);
    neck.position.y = 0.02;
    this.headGroup.add(neck);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 16, 14), this.mats.skin);
    head.scale.set(0.95, 1.08, 0.98);
    head.position.y = 0.18;
    head.castShadow = true;
    this.headGroup.add(head);

    // Subtle eyes facing -Z (forward)
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1a1e22 });
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.017, 6, 6), eyeMat);
    eyeL.position.set(-0.048, 0.20, -0.13);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.048;
    this.headGroup.add(eyeL, eyeR);

    // Nose
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.045, 0.035), this.mats.skin);
    nose.position.set(0, 0.17, -0.142);
    this.headGroup.add(nose);

    // Hair meshes (toggled by hairStyle)
    this.hairGroups = {
      short: this._buildHairShort(),
      swept: this._buildHairSwept(),
      medium: this._buildHairMedium()
    };
    Object.values(this.hairGroups).forEach((g) => this.headGroup.add(g));

    // Hat meshes (toggled by hatStyle)
    this.hatGroups = {
      cap: this._buildCap(),
      bucket: this._buildBucketHat(),
      beanie: this._buildBeanie()
    };
    Object.values(this.hatGroups).forEach((g) => this.headGroup.add(g));

    // Left & Right Arms
    this.leftArm = this._buildArm(-0.27);
    this.rightArm = this._buildArm(0.27);
    this.torso.add(this.leftArm.pivot, this.rightArm.pivot);

    // Left & Right Legs
    this.leftLeg = this._buildLeg(-0.115);
    this.rightLeg = this._buildLeg(0.115);
    this.hips.add(this.leftLeg.pivot, this.rightLeg.pivot);

    // Fishing rod holstered diagonally across angler's back
    this.backRod = new THREE.Group();
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.36, 8), this.mats.cork);
    const blank = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.017, 2.05, 8), this.mats.rodBlank);
    blank.position.y = 1.18;
    const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.06, 10), this.mats.metal);
    reel.rotation.z = Math.PI * 0.5;
    reel.position.set(0.03, 0.22, 0.05);
    this.backRod.add(grip, blank, reel);
    this.backRod.position.set(0.08, 0.16, 0.165);
    this.backRod.rotation.set(0.12, 0, -0.44);
    this.torso.add(this.backRod);
  }

  _buildHairShort() {
    const g = new THREE.Group();
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.149, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), this.mats.hair);
    top.position.y = 0.205;
    g.add(top);
    return g;
  }

  _buildHairSwept() {
    const g = this._buildHairShort();
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.13, 0.12), this.mats.hair);
    back.position.set(0, 0.19, 0.09);
    back.rotation.x = 0.28;
    g.add(back);
    return g;
  }

  _buildHairMedium() {
    const g = this._buildHairShort();
    const side = new THREE.Mesh(new THREE.BoxGeometry(0.295, 0.17, 0.18), this.mats.hair);
    side.position.set(0, 0.16, 0.04);
    g.add(side);
    return g;
  }

  _buildCap() {
    const g = new THREE.Group();
    const crown = new THREE.Mesh(new THREE.SphereGeometry(0.155, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), this.mats.hat);
    crown.position.y = 0.22;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.165, 0.022, 14, 1, false, Math.PI * 0.65, Math.PI * 0.7), this.mats.hat);
    brim.position.set(0, 0.23, -0.055);
    brim.scale.set(1.0, 1.0, 1.45);
    g.add(crown, brim);
    return g;
  }

  _buildBucketHat() {
    const g = new THREE.Group();
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.12, 14), this.mats.hat);
    crown.position.y = 0.285;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.29, 0.028, 16), this.mats.hat);
    brim.position.y = 0.225;
    g.add(crown, brim);
    return g;
  }

  _buildBeanie() {
    const g = new THREE.Group();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.156, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), this.mats.hat);
    dome.scale.set(1, 1.15, 1);
    dome.position.y = 0.22;
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.028, 8, 18), this.mats.hat);
    cuff.rotation.x = Math.PI * 0.5;
    cuff.position.y = 0.225;
    g.add(dome, cuff);
    return g;
  }

  _buildArm(offsetX) {
    const pivot = new THREE.Group();
    pivot.position.set(offsetX, 0.48, 0);

    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.064, 0.34, 4, 8), this.mats.jacket);
    upper.position.y = -0.21;
    upper.castShadow = true;
    pivot.add(upper);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.056, 8, 8), this.mats.skin);
    hand.position.y = -0.45;
    pivot.add(hand);

    return { pivot };
  }

  _buildLeg(offsetX) {
    const pivot = new THREE.Group();
    pivot.position.set(offsetX, 0, 0);

    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.54, 4, 8), this.mats.pants);
    leg.position.y = -0.38;
    leg.castShadow = true;
    pivot.add(leg);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.16, 0.27), this.mats.boot);
    boot.position.set(0, -0.82, -0.045);
    boot.castShadow = true;
    pivot.add(boot);

    return { pivot };
  }

  applyAppearance(app) {
    this.appearance = { ...DEFAULT_APPEARANCE, ...app };
    this.mats.skin.color.set(getColorHex(SKIN_TONES, this.appearance.skinTone));
    this.mats.hair.color.set(getColorHex(HAIR_COLORS, this.appearance.hairColor));
    this.mats.jacket.color.set(getColorHex(JACKET_COLORS, this.appearance.jacketColor));
    this.mats.pants.color.set(getColorHex(PANTS_COLORS, this.appearance.pantsColor));
    this.mats.boot.color.set(getColorHex(BOOT_COLORS, this.appearance.bootColor));
    this.mats.hat.color.set(getColorHex(JACKET_COLORS, this.appearance.jacketColor)).offsetHSL(0, -0.08, -0.08);

    const build = getBuildScales(this.appearance.build);
    this.torso.scale.set(build.shoulderScale, 1.0, build.torsoScale);

    Object.entries(this.hairGroups).forEach(([k, g]) => {
      g.visible = k === this.appearance.hairStyle;
    });
    Object.entries(this.hatGroups).forEach(([k, g]) => {
      g.visible = k === this.appearance.hatStyle;
    });
  }

  updateAnimation(dt, anim = 'idle', speed = 0, pitch = 0) {
    this._animTime += dt;
    const t = this._animTime;

    // Gentle head pitch tracking
    this.headGroup.rotation.x = THREE.MathUtils.clamp(pitch * 0.45, -0.35, 0.35);

    if (anim === 'jump') {
      this.hips.position.y = 0.94;
      this.torso.rotation.x = -0.08;
      this.leftLeg.pivot.rotation.x = -0.45;
      this.rightLeg.pivot.rotation.x = 0.38;
      this.leftArm.pivot.rotation.x = -0.55;
      this.rightArm.pivot.rotation.x = 0.35;
      return;
    }

    const crouchOffset = (anim === 'crouch' || anim === 'crouch_walk') ? -0.26 : 0;
    const lean = (anim === 'crouch' || anim === 'crouch_walk') ? 0.24 : (anim === 'run' ? 0.14 : 0);

    if (anim === 'walk' || anim === 'run' || anim === 'crouch_walk') {
      const freq = anim === 'run' ? 12.2 : (anim === 'crouch_walk' ? 6.2 : 8.2);
      const amp = anim === 'run' ? 0.72 : (anim === 'crouch_walk' ? 0.32 : 0.48);
      const cycle = Math.sin(t * freq);
      const bob = Math.abs(Math.sin(t * freq)) * (anim === 'run' ? 0.085 : 0.042);

      this.hips.position.y = 0.92 + crouchOffset + bob;
      this.torso.rotation.x = lean;
      this.torso.rotation.y = cycle * 0.08;

      this.leftLeg.pivot.rotation.x = cycle * amp;
      this.rightLeg.pivot.rotation.x = -cycle * amp;
      this.leftArm.pivot.rotation.x = -cycle * amp * 0.85;
      this.rightArm.pivot.rotation.x = cycle * amp * 0.85;
    } else {
      // Natural idle breathing
      const breath = Math.sin(t * 2.1);
      this.hips.position.y = 0.92 + crouchOffset + breath * 0.012;
      this.torso.rotation.x = lean + breath * 0.01;
      this.torso.rotation.y = 0;

      this.leftLeg.pivot.rotation.x *= 0.82;
      this.rightLeg.pivot.rotation.x *= 0.82;
      this.leftArm.pivot.rotation.x *= 0.82;
      this.rightArm.pivot.rotation.x *= 0.82;
    }
  }
}
