import * as THREE from 'three';
import {
  getTerrainHeight,
  getRiverInfo,
  TOWN_BUILDINGS,
  LIGHTHOUSE,
  SEA_LEVEL,
  LAKE_LEVEL
} from '@shared/worldData.js';

function seeded(seed) {
  let s = seed % 2147483647;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export class NatureBuilder {
  constructor(scene, textures) {
    this.scene = scene;
    this.textures = textures;
    this.fishSchools = [];
    this.gulls = [];
  }

  build() {
    this._buildForests();
    this._buildBoulders();
    this._buildFishSilhouettes();
    this._buildSeagulls();
  }

  _isClearForTree(x, z) {
    // Keep out of fishing town square & plaza
    if (Math.abs(x) < 56 && z > -24 && z < 54) return false;
    // Keep out of village clearing
    if (x < -82 && x > -140 && z > -14 && z < 26) return false;
    // Keep out of lake & river path
    if (Math.hypot((x - 14) / 42, (z + 108) / 30) < 1.08) return false;
    if (getRiverInfo(x, z).dist < 10.5) return false;
    // Keep clear of town trail to Pine Lake
    if (Math.abs(x - 10) < 7 && z < -10 && z > -80) return false;
    // Keep clear of lighthouse cape peak
    if (Math.hypot(x - LIGHTHOUSE.x, z - LIGHTHOUSE.z) < 14) return false;
    // Keep clear of buildings
    for (const b of TOWN_BUILDINGS) {
      if (Math.hypot(x - b.x, z - b.z) < 12) return false;
    }
    return true;
  }

  _buildForests() {
    const rnd = seeded(777);
    const placements = [];

    for (let i = 0; i < 1600 && placements.length < 440; i++) {
      const x = (rnd() - 0.5) * 420;
      const z = -215 + rnd() * 278;
      if (!this._isClearForTree(x, z)) continue;
      const y = getTerrainHeight(x, z);
      if (y < 2.2 || y > 36) continue;
      placements.push({ x, y, z, s: 0.78 + rnd() * 0.72, rot: rnd() * Math.PI * 2 });
    }

    const trunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 3.2, 6);
    trunkGeo.translate(0, 1.6, 0);
    const trunkMat = new THREE.MeshStandardMaterial({
      map: this.textures.getBark(),
      roughness: 0.92
    });

    const crown1Geo = new THREE.ConeGeometry(2.35, 4.8, 7);
    crown1Geo.translate(0, 4.4, 0);
    const crown2Geo = new THREE.ConeGeometry(1.85, 4.2, 7);
    crown2Geo.translate(0, 6.8, 0);
    const crown3Geo = new THREE.ConeGeometry(1.25, 3.2, 7);
    crown3Geo.translate(0, 8.8, 0);

    const pineMat1 = new THREE.MeshStandardMaterial({ color: 0x2a4531, roughness: 0.88 });
    const pineMat2 = new THREE.MeshStandardMaterial({ color: 0x355438, roughness: 0.86 });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, placements.length);
    const crowns1 = new THREE.InstancedMesh(crown1Geo, pineMat1, placements.length);
    const crowns2 = new THREE.InstancedMesh(crown2Geo, pineMat2, placements.length);
    const crowns3 = new THREE.InstancedMesh(crown3Geo, pineMat1, placements.length);

    trunks.castShadow = true;
    crowns1.castShadow = true;
    crowns1.receiveShadow = true;
    crowns2.castShadow = true;

    const dummy = new THREE.Object3D();
    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      dummy.position.set(p.x, p.y - 0.15, p.z);
      dummy.rotation.set(0, p.rot, 0);
      dummy.scale.setScalar(p.s);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      crowns1.setMatrixAt(i, dummy.matrix);
      crowns2.setMatrixAt(i, dummy.matrix);
      crowns3.setMatrixAt(i, dummy.matrix);
    }

    this.scene.add(trunks, crowns1, crowns2, crowns3);
  }

  _buildBoulders() {
    const rnd = seeded(909);
    const rocks = [];
    for (let i = 0; i < 420 && rocks.length < 110; i++) {
      const x = (rnd() - 0.5) * 360;
      const z = -190 + rnd() * 290;
      if (Math.abs(x) < 48 && z > -18 && z < 50) continue;
      const y = getTerrainHeight(x, z);
      if (y < -0.6 || y > 26) continue;
      // Favor coastlines, headlands, and lake/river edges
      const isShore = Math.abs(y - SEA_LEVEL) < 3.2 || Math.abs(y - LAKE_LEVEL) < 2.2;
      if (!isShore && rnd() > 0.3) continue;
      rocks.push({
        x, y, z,
        sx: 0.9 + rnd() * 2.4,
        sy: 0.6 + rnd() * 1.4,
        sz: 0.9 + rnd() * 2.2,
        ry: rnd() * Math.PI
      });
    }

    const geo = new THREE.DodecahedronGeometry(1.0, 1);
    const mat = new THREE.MeshStandardMaterial({ color: 0x6f726f, roughness: 0.92, flatShading: true });
    const inst = new THREE.InstancedMesh(geo, mat, rocks.length);
    inst.castShadow = true;
    inst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    for (let i = 0; i < rocks.length; i++) {
      const r = rocks[i];
      dummy.position.set(r.x, r.y + r.sy * 0.15, r.z);
      dummy.rotation.set(r.ry * 0.3, r.ry, 0);
      dummy.scale.set(r.sx, r.sy, r.sz);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    this.scene.add(inst);
  }

  _buildFishSilhouettes() {
    // Visible ambient underwater fish schooling around harbour piers & Pine Lake
    const fishGeo = new THREE.ConeGeometry(0.16, 0.72, 6);
    fishGeo.rotateX(Math.PI * 0.5);
    const fishMat = new THREE.MeshStandardMaterial({
      color: 0x19313d,
      roughness: 0.35,
      metalness: 0.45,
      transparent: true,
      opacity: 0.75
    });

    const centers = [
      { cx: -12, cy: -0.75, cz: 70, radius: 7.5, count: 8 },
      { cx: 12, cy: -0.68, cz: 76, radius: 8.5, count: 9 },
      { cx: 0, cy: -0.82, cz: 102, radius: 10, count: 8 },
      { cx: 12, cy: LAKE_LEVEL - 0.55, cz: -102, radius: 10, count: 10 }
    ];

    for (const c of centers) {
      for (let i = 0; i < c.count; i++) {
        const mesh = new THREE.Mesh(fishGeo, fishMat);
        mesh.scale.set(0.65, 1.0, 0.9 + Math.random() * 0.5);
        this.scene.add(mesh);
        this.fishSchools.push({
          mesh,
          cx: c.cx,
          cy: c.cy - Math.random() * 0.4,
          cz: c.cz,
          r: c.radius * (0.45 + Math.random() * 0.65),
          speed: 0.25 + Math.random() * 0.3,
          angle: Math.random() * Math.PI * 2
        });
      }
    }
  }

  _buildSeagulls() {
    const wingMat = new THREE.MeshBasicMaterial({ color: 0xf0f2f4, side: THREE.DoubleSide });
    for (let i = 0; i < 8; i++) {
      const g = new THREE.Group();
      const leftWing = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.28), wingMat);
      leftWing.rotation.x = Math.PI * 0.5;
      leftWing.position.x = -0.46;
      const rightWing = leftWing.clone();
      rightWing.position.x = 0.46;
      g.add(leftWing, rightWing);
      this.scene.add(g);
      this.gulls.push({
        group: g,
        leftWing,
        rightWing,
        cx: (i % 2 === 0 ? 12 : -22),
        cz: 66 + (i % 3) * 14,
        y: 22 + (i % 4) * 5,
        r: 22 + i * 3.5,
        speed: 0.22 + (i % 3) * 0.06,
        phase: i * 1.15
      });
    }
  }

  update(timeSec) {
    for (const f of this.fishSchools) {
      const a = f.angle + timeSec * f.speed;
      const nx = f.cx + Math.cos(a) * f.r;
      const nz = f.cz + Math.sin(a) * f.r * 0.72;
      const dx = -Math.sin(a) * f.r;
      const dz = Math.cos(a) * f.r * 0.72;
      f.mesh.position.set(nx, f.cy + Math.sin(timeSec * 2 + f.angle) * 0.08, nz);
      f.mesh.rotation.y = Math.atan2(dx, dz) + Math.sin(timeSec * 7 + f.angle) * 0.08;
    }

    for (const g of this.gulls) {
      const a = g.phase + timeSec * g.speed;
      g.group.position.set(
        g.cx + Math.cos(a) * g.r,
        g.y + Math.sin(timeSec * 0.7 + g.phase) * 1.8,
        g.cz + Math.sin(a) * g.r
      );
      g.group.rotation.y = -a;
      const flap = Math.sin(timeSec * 4.8 + g.phase) * 0.42;
      g.leftWing.rotation.z = flap;
      g.rightWing.rotation.z = -flap;
    }
  }
}
