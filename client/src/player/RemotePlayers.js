import * as THREE from 'three';
import { INTERP_DELAY_MS } from '@shared/constants.js';
import { CharacterRig } from './CharacterRig.js';

function createNameplateSprite(name) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');

  ctx.fillStyle = 'rgba(18, 28, 36, 0.72)';
  ctx.beginPath();
  ctx.roundRect(12, 10, 232, 44, 22);
  ctx.fill();
  ctx.strokeStyle = 'rgba(218, 200, 165, 0.5)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#f2ead9';
  ctx.font = '600 22px "Inter", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, 128, 33);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.75, 0.44, 1);
  sprite.position.y = 2.15;
  sprite.renderOrder = 10;
  return sprite;
}

export class RemotePlayers {
  constructor(scene) {
    this.scene = scene;
    this.entities = new Map(); // id -> { meta, rig, nameplate, buffer[] }
  }

  addOrUpdateMeta(meta, initialState = null) {
    let ent = this.entities.get(meta.id);
    if (!ent) {
      const rig = new CharacterRig(meta.appearance);
      const nameplate = createNameplateSprite(meta.name);
      rig.root.add(nameplate);
      this.scene.add(rig.root);

      ent = {
        meta: { ...meta },
        rig,
        nameplate,
        buffer: []
      };
      if (initialState) {
        rig.root.position.set(initialState.x, initialState.y, initialState.z);
        rig.root.rotation.y = initialState.yaw || 0;
        ent.buffer.push({ ts: Date.now(), ...initialState });
      }
      this.entities.set(meta.id, ent);
    } else {
      ent.meta = { ...ent.meta, ...meta };
      ent.rig.applyAppearance(ent.meta.appearance);
      ent.rig.root.remove(ent.nameplate);
      ent.nameplate.material.map.dispose();
      ent.nameplate.material.dispose();
      ent.nameplate = createNameplateSprite(ent.meta.name);
      ent.rig.root.add(ent.nameplate);
    }
  }

  pushSnapshot(serverTs, snap) {
    const ent = this.entities.get(snap.id);
    if (!ent) return;
    ent.meta.zone = snap.zName;
    ent.meta.ping = snap.p;
    ent.buffer.push({
      ts: serverTs,
      x: snap.x,
      y: snap.y,
      z: snap.z,
      yaw: snap.yaw,
      pitch: snap.pitch,
      anim: snap.a,
      speed: Math.hypot(snap.vx || 0, snap.vz || 0)
    });
    if (ent.buffer.length > 20) ent.buffer.shift();
  }

  remove(id) {
    const ent = this.entities.get(id);
    if (!ent) return;
    this.scene.remove(ent.rig.root);
    ent.nameplate.material.map.dispose();
    ent.nameplate.material.dispose();
    this.entities.delete(id);
  }

  clear() {
    for (const id of [...this.entities.keys()]) {
      this.remove(id);
    }
  }

  update(dt) {
    const renderTime = Date.now() - INTERP_DELAY_MS;
    for (const ent of this.entities.values()) {
      const buf = ent.buffer;
      if (buf.length === 0) continue;

      let s0 = buf[0];
      let s1 = buf[buf.length - 1];
      for (let i = 0; i < buf.length - 1; i++) {
        if (buf[i].ts <= renderTime && buf[i + 1].ts >= renderTime) {
          s0 = buf[i];
          s1 = buf[i + 1];
          break;
        }
      }

      const span = Math.max(1, s1.ts - s0.ts);
      const t = Math.max(0, Math.min(1, (renderTime - s0.ts) / span));

      const x = THREE.MathUtils.lerp(s0.x, s1.x, t);
      const y = THREE.MathUtils.lerp(s0.y, s1.y, t);
      const z = THREE.MathUtils.lerp(s0.z, s1.z, t);

      // Shortest angle lerp for yaw
      let dyaw = ((s1.yaw - s0.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      const yaw = s0.yaw + dyaw * t;

      ent.rig.root.position.set(x, y, z);
      ent.rig.root.rotation.y = yaw;
      ent.rig.updateAnimation(dt, s1.anim, s1.speed, s1.pitch || 0);
    }
  }

  getRosterArray() {
    return [...this.entities.values()].map((e) => ({
      ...e.meta,
      pos: e.rig.root.position
    }));
  }
}
