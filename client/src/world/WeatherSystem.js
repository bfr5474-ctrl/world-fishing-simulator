import * as THREE from 'three';

export class WeatherSystem {
  constructor(scene) {
    this.scene = scene;
    this.rainCount = 1800;
    this.intensity = 0;

    // Rain streak line segments following player camera
    const positions = new Float32Array(this.rainCount * 6);
    this.offsets = new Float32Array(this.rainCount * 3);
    for (let i = 0; i < this.rainCount; i++) {
      const rx = (Math.random() - 0.5) * 64;
      const ry = Math.random() * 28;
      const rz = (Math.random() - 0.5) * 64;
      this.offsets[i * 3] = rx;
      this.offsets[i * 3 + 1] = ry;
      this.offsets[i * 3 + 2] = rz;
      const idx = i * 6;
      positions[idx] = rx;
      positions[idx + 1] = ry;
      positions[idx + 2] = rz;
      positions[idx + 3] = rx;
      positions[idx + 4] = ry - 0.9;
      positions[idx + 5] = rz;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.material = new THREE.LineBasicMaterial({
      color: 0xc8dce8,
      transparent: true,
      opacity: 0.0,
      depthWrite: false
    });

    this.rainLines = new THREE.LineSegments(geo, this.material);
    this.rainLines.frustumCulled = false;
    scene.add(this.rainLines);
  }

  update(dt, focusPos, weatherMeta) {
    this.intensity += (weatherMeta.rainIntensity - this.intensity) * 0.06;
    this.material.opacity = this.intensity * 0.42;
    this.rainLines.visible = this.intensity > 0.02;
    if (!this.rainLines.visible) return;

    const attr = this.rainLines.geometry.attributes.position;
    const arr = attr.array;
    const fallSpeed = 24.0 + weatherMeta.wind * 6;
    const slantX = weatherMeta.wind * 0.35;

    for (let i = 0; i < this.rainCount; i++) {
      const o = i * 3;
      this.offsets[o + 1] -= fallSpeed * dt;
      this.offsets[o] += slantX * 14 * dt;
      if (this.offsets[o + 1] < -2) {
        this.offsets[o + 1] = 24 + Math.random() * 6;
        this.offsets[o] = (Math.random() - 0.5) * 64;
        this.offsets[o + 2] = (Math.random() - 0.5) * 64;
      }
      const x = focusPos.x + this.offsets[o];
      const y = focusPos.y + this.offsets[o + 1];
      const z = focusPos.z + this.offsets[o + 2];
      const idx = i * 6;
      arr[idx] = x;
      arr[idx + 1] = y;
      arr[idx + 2] = z;
      arr[idx + 3] = x + slantX * 0.85;
      arr[idx + 4] = y - 1.1;
      arr[idx + 5] = z;
    }
    attr.needsUpdate = true;
  }
}
