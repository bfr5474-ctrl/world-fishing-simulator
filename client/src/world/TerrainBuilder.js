import * as THREE from 'three';
import { WORLD_SIZE, getTerrainHeight, valueNoise, getRiverInfo, LAKE_LEVEL } from '@shared/worldData.js';

export class TerrainBuilder {
  constructor(scene, textures) {
    this.scene = scene;
    this.textures = textures;
  }

  build() {
    const segs = 160;
    const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    // Pre-calculate heights matching shared/worldData.js vertex-for-vertex
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, getTerrainHeight(x, z));
    }
    geo.computeVertexNormals();
    const norm = geo.attributes.normal;

    const cDeepBed = new THREE.Color('#23323a');
    const cWetSand = new THREE.Color('#9c8c70');
    const cDrySand = new THREE.Color('#cfbf9a');
    const cGrass = new THREE.Color('#4d6b43');
    const cGrassDry = new THREE.Color('#687849');
    const cForestFloor = new THREE.Color('#395136');
    const cRock = new THREE.Color('#6e706c');
    const cAlpine = new THREE.Color('#898c8a');
    const cTownBase = new THREE.Color('#969185');
    const cTmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const ny = norm.getY(i); // Slope flatness (1 = flat, <0.78 = steep cliff)
      const n = valueNoise(x * 0.08, z * 0.08);
      const river = getRiverInfo(x, z);

      if (y < -1.8) {
        cTmp.copy(cDeepBed).lerp(cWetSand, THREE.MathUtils.clamp((y + 6) / 4.2, 0, 1));
      } else if (y < 0.7) {
        cTmp.copy(cWetSand).lerp(cDrySand, THREE.MathUtils.clamp((y + 0.3) / 1.1, 0, 1));
      } else if (y < 1.95 && z > 10 && x < -45) {
        cTmp.copy(cDrySand).lerp(cGrassDry, THREE.MathUtils.clamp((y - 1.2) / 0.8, 0, 1));
      } else {
        cTmp.copy(cGrass).lerp(cGrassDry, n * 0.65);
        if (y > 9 || z < -60) {
          cTmp.lerp(cForestFloor, THREE.MathUtils.clamp((y - 8) / 12, 0, 0.75));
        }
      }

      // Riverbank gravel/sand edge
      if (river.dist < river.width * 1.15 && y < LAKE_LEVEL + 1.5) {
        cTmp.lerp(cWetSand, THREE.MathUtils.clamp(1 - river.dist / (river.width * 1.15), 0, 0.8));
      }

      // Steep slopes become rugged coastal granite rock
      const rockMask = 1 - THREE.MathUtils.smoothstep(ny, 0.68, 0.88);
      cTmp.lerp(cRock, rockMask);

      // High alpine mountain shoulders
      if (y > 24) {
        cTmp.lerp(cAlpine, THREE.MathUtils.clamp((y - 24) / 14, 0, 0.72));
      }

      // Neutral base underneath town cobble apron
      if (Math.abs(x) < 47 && z >= -18 && z <= 48.2) {
        cTmp.lerp(cTownBase, 0.72);
      }

      // Subtle micro-variation to keep terrain organic and tactile
      const micro = 0.92 + n * 0.16;
      colors[i * 3] = Math.min(1, cTmp.r * micro);
      colors[i * 3 + 1] = Math.min(1, cTmp.g * micro);
      colors[i * 3 + 2] = Math.min(1, cTmp.b * micro);
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.02
    });

    const terrain = new THREE.Mesh(geo, mat);
    terrain.receiveShadow = true;
    terrain.castShadow = false;
    this.scene.add(terrain);

    // Crisp cobblestone harbour plaza overlay flush on the town quay
    this._buildTownPlaza();
  }

  _buildTownPlaza() {
    const cobble = this.textures.getCobblestone();
    const plazaMat = new THREE.MeshStandardMaterial({
      map: cobble.map,
      bumpMap: cobble.bumpMap,
      bumpScale: 0.08,
      roughness: 0.86,
      metalness: 0.04
    });

    const plaza = new THREE.Mesh(new THREE.BoxGeometry(92, 0.35, 64), plazaMat);
    plaza.position.set(0, 2.08, 16.2);
    plaza.receiveShadow = true;
    this.scene.add(plaza);

    // Granite harbour seawall facing the water
    const wallTex = this.textures.getStoneWall();
    const wallMat = new THREE.MeshStandardMaterial({
      map: wallTex.map,
      bumpMap: wallTex.bumpMap,
      bumpScale: 0.12,
      roughness: 0.88,
      metalness: 0.05
    });
    const seawall = new THREE.Mesh(new THREE.BoxGeometry(94, 4.6, 1.4), wallMat);
    seawall.position.set(0, 0.08, 48.0);
    seawall.castShadow = true;
    seawall.receiveShadow = true;
    this.scene.add(seawall);

    // Concrete coping curb along top edge of seawall
    const curb = new THREE.Mesh(
      new THREE.BoxGeometry(94.4, 0.28, 1.75),
      new THREE.MeshStandardMaterial({ color: 0xbcb6aa, roughness: 0.8 })
    );
    curb.position.set(0, 2.34, 48.0);
    curb.receiveShadow = true;
    this.scene.add(curb);

    // Central Town Square Compass Rose mosaic
    const compassMat = new THREE.MeshStandardMaterial({
      map: this.textures.getCompassRose(),
      roughness: 0.65,
      metalness: 0.1
    });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(6.8, 40), compassMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(0, 2.275, 18);
    disc.receiveShadow = true;
    this.scene.add(disc);
  }
}
