import { LANDMARKS } from '@shared/worldData.js';

const CARDINALS = [
  { deg: 0, label: 'N', cardinal: true },
  { deg: 45, label: 'NE', cardinal: false },
  { deg: 90, label: 'E', cardinal: true },
  { deg: 135, label: 'SE', cardinal: false },
  { deg: 180, label: 'S', cardinal: true },
  { deg: 225, label: 'SW', cardinal: false },
  { deg: 270, label: 'W', cardinal: true },
  { deg: 315, label: 'NW', cardinal: false }
];

export class CompassBar {
  constructor(tapeEl) {
    this.el = tapeEl;
    this.fovDeg = 120;
  }

  update(yawRad, playerX, playerZ) {
    if (!this.el) return;
    // In Three.js, forward at yaw=0 is -Z (North = 0°), yaw=-PI/2 is +X (East = 90°)
    const headingDeg = (((-yawRad * 180) / Math.PI) % 360 + 360) % 360;
    const width = this.el.clientWidth || 280;
    const parts = [];

    for (const c of CARDINALS) {
      const diff = ((c.deg - headingDeg + 540) % 360) - 180;
      if (Math.abs(diff) <= this.fovDeg * 0.56) {
        const px = width * 0.5 + (diff / this.fovDeg) * width;
        parts.push(
          `<span class="compass-mark ${c.cardinal ? 'cardinal' : ''}" style="left:${px.toFixed(1)}px">${c.label}</span>`
        );
      }
    }

    // Place nearby landmarks on a separate lower row and skip any that would crowd each other
    const placedLandmarkXs = [];
    const sorted = LANDMARKS
      .map((lm) => ({ ...lm, dist: Math.hypot(lm.x - playerX, lm.z - playerZ) }))
      .filter((lm) => lm.dist >= 12 && lm.dist <= 160)
      .sort((a, b) => a.dist - b.dist);

    for (const lm of sorted) {
      const bearingDeg = ((Math.atan2(lm.x - playerX, -(lm.z - playerZ)) * 180) / Math.PI + 360) % 360;
      const diff = ((bearingDeg - headingDeg + 540) % 360) - 180;
      if (Math.abs(diff) > this.fovDeg * 0.42) continue;
      const px = width * 0.5 + (diff / this.fovDeg) * width;
      if (placedLandmarkXs.some((ox) => Math.abs(ox - px) < 62)) continue;
      placedLandmarkXs.push(px);
      parts.push(
        `<span class="compass-mark landmark" style="left:${px.toFixed(1)}px">${lm.label}</span>`
      );
    }

    this.el.innerHTML = parts.join('');
  }
}
