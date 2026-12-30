import * as THREE from 'three';
import {
  TOWN_BUILDINGS,
  VILLAGE_HUTS,
  PIERS,
  LIGHTHOUSE,
  getTerrainHeight,
  TOWN_QUAY_HEIGHT
} from '@shared/worldData.js';
import { getWaveHeight } from './WaterSystem.js';

export class TownBuilder {
  constructor(scene, textures) {
    this.scene = scene;
    this.textures = textures;
    this.emissiveWindows = [];
    this.lampBulbs = [];
    this.lampLights = [];
    this.boats = [];
    this.lighthouseBeam = null;
    this.fountainJets = [];
  }

  build() {
    this._buildBuildings();
    this._buildVillageHuts();
    this._buildPiersAndBridge();
    this._buildLighthouse();
    this._buildTownSquareFountain();
    this._buildStreetLamps();
    this._buildMooredBoats();
    this._buildHarbourProps();
  }

  _createWindowMaterial() {
    const mat = new THREE.MeshStandardMaterial({
      color: 0x263847,
      roughness: 0.18,
      metalness: 0.65,
      emissive: new THREE.Color(0xffb85c),
      emissiveIntensity: 0.0
    });
    this.emissiveWindows.push(mat);
    return mat;
  }

  _buildBuildings() {
    const winMat = this._createWindowMaterial();
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x6c6e6a, roughness: 0.9 });
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x3b2c22, roughness: 0.7 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xc9a863, roughness: 0.35, metalness: 0.85 });

    for (const b of TOWN_BUILDINGS) {
      const group = new THREE.Group();
      const baseY = Math.max(TOWN_QUAY_HEIGHT, getTerrainHeight(b.x, b.z));
      group.position.set(b.x, baseY, b.z);
      group.rotation.y = b.rot || 0;

      // Foundation plinth
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.5, 1.0, b.d + 0.5), stoneMat);
      plinth.position.y = -0.35;
      plinth.receiveShadow = true;
      group.add(plinth);

      // Textured siding walls
      const siding = this.textures.getSiding(b.wallColor);
      const wallMat = new THREE.MeshStandardMaterial({
        map: siding.map,
        bumpMap: siding.bumpMap,
        bumpScale: 0.05,
        roughness: 0.82
      });
      const body = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), wallMat);
      body.position.y = b.h * 0.5 + 0.12;
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(body);

      // Corner trim pilasters
      const trimMat = new THREE.MeshStandardMaterial({ color: b.trimColor, roughness: 0.65 });
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const trim = new THREE.Mesh(new THREE.BoxGeometry(0.32, b.h + 0.1, 0.32), trimMat);
          trim.position.set(sx * (b.w * 0.5 - 0.06), b.h * 0.5 + 0.12, sz * (b.d * 0.5 - 0.06));
          group.add(trim);
        }
      }

      // Roof (gable or coastal shed)
      const roofTex = this.textures.getShingles(b.roofColor);
      const roofMat = new THREE.MeshStandardMaterial({ map: roofTex, roughness: 0.85 });

      if (b.roofStyle === 'gable') {
        const overhang = 0.7;
        const rW = b.w + overhang * 2;
        const rD = b.d + overhang * 2;
        const rH = Math.min(3.2, b.d * 0.32);

        const shape = new THREE.Shape();
        shape.moveTo(-rD * 0.5, 0);
        shape.lineTo(0, rH);
        shape.lineTo(rD * 0.5, 0);
        shape.closePath();

        const roofGeo = new THREE.ExtrudeGeometry(shape, { depth: rW, bevelEnabled: false });
        roofGeo.center();
        roofGeo.rotateY(Math.PI * 0.5);
        const roof = new THREE.Mesh(roofGeo, roofMat);
        roof.position.y = b.h + rH * 0.5 + 0.08;
        roof.castShadow = true;
        roof.receiveShadow = true;
        group.add(roof);

        // Ridge beam cap
        const ridge = new THREE.Mesh(new THREE.BoxGeometry(rW + 0.12, 0.18, 0.24), trimMat);
        ridge.position.y = b.h + rH + 0.08;
        group.add(ridge);
      } else {
        const roof = new THREE.Mesh(new THREE.BoxGeometry(b.w + 1.2, 0.28, b.d + 1.2), roofMat);
        roof.position.y = b.h + 0.45;
        roof.rotation.x = 0.11;
        roof.castShadow = true;
        roof.receiveShadow = true;
        group.add(roof);
      }

      // Front Door (facing -Z local towards plaza by default — wait: let's put doors & signs on both front/harbour faces for Fish Market/Bait/Dealership!)
      const faces = b.hasDeck ? [-1, 1] : [-1];
      for (const faceDir of faces) {
        const fz = faceDir * (b.d * 0.5 + 0.06);

        // Door frame + panel
        const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.55, 0.16), trimMat);
        doorFrame.position.set(0, 1.38, fz);
        group.add(doorFrame);
        const door = new THREE.Mesh(new THREE.BoxGeometry(1.36, 2.35, 0.2), doorMat);
        door.position.set(0, 1.32, fz);
        group.add(door);
        const knob = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), brassMat);
        knob.position.set(0.46, 1.22, fz + faceDir * 0.13);
        group.add(knob);

        // Flanking glowing windows
        for (const wx of [-b.w * 0.3, b.w * 0.3]) {
          const wFrame = new THREE.Mesh(new THREE.BoxGeometry(1.85, 1.45, 0.14), trimMat);
          wFrame.position.set(wx, 2.15, fz);
          group.add(wFrame);
          const pane = new THREE.Mesh(new THREE.BoxGeometry(1.56, 1.18, 0.18), winMat);
          pane.position.set(wx, 2.15, fz);
          group.add(pane);
        }

        // Awning over entrance
        const awningMat = new THREE.MeshStandardMaterial({ color: b.awningColor || '#2b5876', roughness: 0.78 });
        const awning = new THREE.Mesh(new THREE.BoxGeometry(b.w * 0.68, 0.14, 1.7), awningMat);
        awning.position.set(0, 3.05, fz + faceDir * 0.78);
        awning.rotation.x = faceDir * 0.28;
        awning.castShadow = true;
        group.add(awning);

        // Custom crisp fascia signage above doorway
        const signTex = this.textures.getSignTexture(b.name, b.category, b.awningColor);
        const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45 });
        const sign = new THREE.Mesh(new THREE.BoxGeometry(Math.min(b.w - 0.8, 5.4), 1.35, 0.16), signMat);
        sign.position.set(0, 4.18, fz + faceDir * 0.14);
        if (faceDir < 0) sign.rotation.y = Math.PI;
        group.add(sign);
      }

      // Upper side windows for depth
      for (const sx of [-1, 1]) {
        const sFrame = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.35, 1.65), trimMat);
        sFrame.position.set(sx * (b.w * 0.5 + 0.04), 2.35, 0);
        group.add(sFrame);
        const sPane = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.08, 1.38), winMat);
        sPane.position.set(sx * (b.w * 0.5 + 0.04), 2.35, 0);
        group.add(sPane);
      }

      // Small entrance deck porch
      if (b.hasDeck) {
        const deckTex = this.textures.getPierWood();
        const deckMat = new THREE.MeshStandardMaterial({ map: deckTex.map, roughness: 0.86 });
        const deck = new THREE.Mesh(new THREE.BoxGeometry(b.w + 1.2, 0.28, 2.2), deckMat);
        deck.position.set(0, 0.24, b.d * 0.5 + 1.1);
        deck.receiveShadow = true;
        group.add(deck);
      }

      this.scene.add(group);
    }
  }

  _buildVillageHuts() {
    const winMat = this._createWindowMaterial();
    const pilingMat = new THREE.MeshStandardMaterial({ color: 0x453528, roughness: 0.92 });
    const deckTex = this.textures.getPierWood();
    const deckMat = new THREE.MeshStandardMaterial({ map: deckTex.map, roughness: 0.88 });

    for (const h of VILLAGE_HUTS) {
      const group = new THREE.Group();
      const baseY = getTerrainHeight(h.x, h.z);
      group.position.set(h.x, baseY, h.z);
      group.rotation.y = h.rot || 0;

      // Wooden stilts
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 2.2, 8), pilingMat);
          post.position.set(sx * (h.w * 0.44), -0.3, sz * (h.d * 0.44));
          group.add(post);
        }
      }

      const deck = new THREE.Mesh(new THREE.BoxGeometry(h.w + 1.2, 0.24, h.d + 1.8), deckMat);
      deck.position.set(0, 0.55, 0.4);
      deck.castShadow = true;
      deck.receiveShadow = true;
      group.add(deck);

      const siding = this.textures.getSiding(h.wallColor);
      const wall = new THREE.Mesh(
        new THREE.BoxGeometry(h.w, h.h, h.d),
        new THREE.MeshStandardMaterial({ map: siding.map, roughness: 0.85 })
      );
      wall.position.y = 0.65 + h.h * 0.5;
      wall.castShadow = true;
      wall.receiveShadow = true;
      group.add(wall);

      const roofTex = this.textures.getShingles(h.roofColor);
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(Math.max(h.w, h.d) * 0.72, 2.2, 4),
        new THREE.MeshStandardMaterial({ map: roofTex, roughness: 0.88 })
      );
      roof.position.y = 0.65 + h.h + 1.05;
      roof.rotation.y = Math.PI * 0.25;
      roof.castShadow = true;
      group.add(roof);

      const pane = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, 0.14), winMat);
      pane.position.set(1.2, 2.1, h.d * 0.5 + 0.05);
      group.add(pane);

      this.scene.add(group);
    }
  }

  _buildPiersAndBridge() {
    const wood = this.textures.getPierWood();
    const pilingMat = new THREE.MeshStandardMaterial({ color: 0x3b2f26, roughness: 0.94 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x5c4b3b, roughness: 0.85 });
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0xa68d65, roughness: 0.95 });

    for (const p of PIERS) {
      const deckTex = wood.map.clone();
      deckTex.needsUpdate = true;
      deckTex.repeat.set(Math.max(1, p.w / 3.5), Math.max(1, p.d / 3.5));

      const deckBump = wood.bumpMap.clone();
      deckBump.needsUpdate = true;
      deckBump.repeat.copy(deckTex.repeat);

      const deckMat = new THREE.MeshStandardMaterial({
        map: deckTex,
        bumpMap: deckBump,
        bumpScale: 0.06,
        roughness: 0.86
      });

      const deck = new THREE.Mesh(new THREE.BoxGeometry(p.w, 0.34, p.d), deckMat);
      deck.position.set(p.x, p.y - 0.17, p.z);
      deck.castShadow = true;
      deck.receiveShadow = true;
      this.scene.add(deck);

      // Submerged support pilings
      const cols = Math.max(2, Math.floor(p.w / 5) + 1);
      const rows = Math.max(2, Math.floor(p.d / 8) + 1);
      for (let ix = 0; ix < cols; ix++) {
        for (let iz = 0; iz < rows; iz++) {
          const px = p.x - p.w * 0.44 + (cols === 1 ? 0 : (ix / (cols - 1)) * p.w * 0.88);
          const pz = p.z - p.d * 0.46 + (rows === 1 ? 0 : (iz / (rows - 1)) * p.d * 0.92);
          const pilingH = 9.5;
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, pilingH, 8), pilingMat);
          post.position.set(px, p.y + 0.3 - pilingH * 0.5, pz);
          post.castShadow = true;
          this.scene.add(post);

          // Decorative corner bollards on main piers
          if ((ix === 0 || ix === cols - 1) && p.type === 'wood' && iz % 2 === 0 && p.d >= 18) {
            const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.26, 0.95, 8), pilingMat);
            cap.position.set(px, p.y + 0.45, pz);
            this.scene.add(cap);
            const rope = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.055, 6, 12), ropeMat);
            rope.rotation.x = Math.PI * 0.5;
            rope.position.set(px, p.y + 0.38, pz);
            this.scene.add(rope);
          }
        }
      }

      // Bridge timber side railings
      if (p.type === 'bridge') {
        for (const sz of [-1, 1]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(p.w, 0.14, 0.16), railMat);
          rail.position.set(p.x, p.y + 1.05, p.z + sz * (p.d * 0.46));
          this.scene.add(rail);
          const midRail = new THREE.Mesh(new THREE.BoxGeometry(p.w, 0.1, 0.12), railMat);
          midRail.position.set(p.x, p.y + 0.58, p.z + sz * (p.d * 0.46));
          this.scene.add(midRail);
        }
      }
    }

    // Pier end lanterns on main central pier
    for (const lx of [-9, 9]) {
      this._addLampPost(lx, 1.65, 93.2, 3.2);
    }
    this._addLampPost(-2.8, 1.65, 68, 3.2);
    this._addLampPost(2.8, 1.65, 68, 3.2);
  }

  _buildLighthouse() {
    const base = new THREE.Group();
    const by = getTerrainHeight(LIGHTHOUSE.x, LIGHTHOUSE.z);
    base.position.set(LIGHTHOUSE.x, by, LIGHTHOUSE.z);

    // Stone plinth
    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(4.1, 4.6, 2.2, 16),
      new THREE.MeshStandardMaterial({ color: 0x626563, roughness: 0.9 })
    );
    plinth.position.y = 0.2;
    plinth.receiveShadow = true;
    base.add(plinth);

    // Striped coastal tower bands
    const bands = [
      { y: 3.4, rB: 3.4, rT: 3.05, h: 4.5, col: 0xede9e1 },
      { y: 7.9, rB: 3.05, rT: 2.7, h: 4.5, col: 0xa63a2e },
      { y: 12.4, rB: 2.7, rT: 2.38, h: 4.5, col: 0xede9e1 },
      { y: 16.9, rB: 2.38, rT: 2.1, h: 4.5, col: 0xa63a2e }
    ];
    for (const b of bands) {
      const seg = new THREE.Mesh(
        new THREE.CylinderGeometry(b.rT, b.rB, b.h, 20),
        new THREE.MeshStandardMaterial({ color: b.col, roughness: 0.65 })
      );
      seg.position.y = b.y;
      seg.castShadow = true;
      seg.receiveShadow = true;
      base.add(seg);
    }

    // Gallery catwalk & rail
    const deck = new THREE.Mesh(
      new THREE.CylinderGeometry(2.9, 2.4, 0.5, 20),
      new THREE.MeshStandardMaterial({ color: 0x262c30, roughness: 0.5, metalness: 0.6 })
    );
    deck.position.y = 19.3;
    base.add(deck);

    // Glass lantern room
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xfff0c4,
      emissive: new THREE.Color(0xffd27a),
      emissiveIntensity: 1.4,
      roughness: 0.15,
      transparent: true,
      opacity: 0.85
    });
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.65, 2.6, 16), glassMat);
    lantern.position.y = 20.8;
    base.add(lantern);

    // Copper dome cap
    const cap = new THREE.Mesh(
      new THREE.ConeGeometry(2.1, 2.2, 16),
      new THREE.MeshStandardMaterial({ color: 0x293338, roughness: 0.4, metalness: 0.7 })
    );
    cap.position.y = 23.2;
    base.add(cap);

    // Rotating volumetric lighthouse beam
    const beamPivot = new THREE.Group();
    beamPivot.position.y = 20.8;
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xffe49e,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const coneGeo = new THREE.ConeGeometry(7.5, 62, 16, 1, true);
    coneGeo.translate(0, -31, 0);
    coneGeo.rotateZ(Math.PI * 0.5);
    const beamA = new THREE.Mesh(coneGeo, beamMat);
    const beamB = beamA.clone();
    beamB.rotation.y = Math.PI;
    beamPivot.add(beamA, beamB);
    base.add(beamPivot);
    this.lighthouseBeam = beamPivot;

    this.scene.add(base);
  }

  _buildTownSquareFountain() {
    const group = new THREE.Group();
    group.position.set(0, TOWN_QUAY_HEIGHT, 18);

    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x9c988e, roughness: 0.78 });
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x2a7e94,
      roughness: 0.12,
      metalness: 0.2,
      transparent: true,
      opacity: 0.86
    });

    const basin = new THREE.Mesh(new THREE.CylinderGeometry(2.25, 2.45, 0.85, 24), stoneMat);
    basin.position.y = 0.42;
    basin.castShadow = true;
    basin.receiveShadow = true;
    group.add(basin);

    const innerWater = new THREE.Mesh(new THREE.CylinderGeometry(1.92, 1.92, 0.78, 24), waterMat);
    innerWater.position.y = 0.45;
    group.add(innerWater);

    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.48, 2.1, 14), stoneMat);
    pillar.position.y = 1.25;
    pillar.castShadow = true;
    group.add(pillar);

    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.35, 0.38, 18), stoneMat);
    bowl.position.y = 1.85;
    group.add(bowl);

    // Subtle animated jet rings
    const jetMat = new THREE.MeshBasicMaterial({ color: 0xcbe8f2, transparent: true, opacity: 0.65 });
    for (let i = 0; i < 4; i++) {
      const jet = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.18, 0.9, 8), jetMat);
      jet.position.set(Math.cos((i * Math.PI) / 2) * 0.22, 2.25, Math.sin((i * Math.PI) / 2) * 0.22);
      jet.rotation.z = Math.cos((i * Math.PI) / 2) * 0.32;
      group.add(jet);
      this.fountainJets.push(jet);
    }

    this.scene.add(group);
  }

  _addLampPost(x, y, z, height = 4.2) {
    const postMat = new THREE.MeshStandardMaterial({ color: 0x222a30, roughness: 0.45, metalness: 0.75 });
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, height, 8), postMat);
    post.position.set(x, y + height * 0.5, z);
    post.castShadow = true;
    this.scene.add(post);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.1, 0.1), postMat);
    arm.position.set(x + 0.28, y + height, z);
    this.scene.add(arm);

    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xffefc9,
      emissive: new THREE.Color(0xffb347),
      emissiveIntensity: 0.15,
      roughness: 0.2
    });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), bulbMat);
    bulb.position.set(x + 0.58, y + height - 0.16, z);
    this.scene.add(bulb);
    this.lampBulbs.push(bulbMat);

    // Real dynamic warm light pools on key harbour lamps (kept lean for smooth FPS)
    if (this.lampLights.length < 6) {
      const pt = new THREE.PointLight(0xffb85e, 0.0, 18, 1.5);
      pt.position.set(x + 0.58, y + height - 0.4, z);
      this.scene.add(pt);
      this.lampLights.push(pt);
    }
  }

  _buildStreetLamps() {
    const coords = [
      [-14, 24], [14, 24], [-14, 10], [14, 10],
      [-22, 46], [-8, 46], [8, 46], [22, 46]
    ];
    for (const [x, z] of coords) {
      this._addLampPost(x, TOWN_QUAY_HEIGHT, z, 4.4);
    }
  }

  _buildMooredBoats() {
    const specs = [
      { x: -16, z: 66, yaw: 0.12, scale: 1.0, hull: 0x1e405a, stripe: 0xeee9dd, cabin: true },
      { x: -16, z: 81, yaw: -0.08, scale: 0.85, hull: 0x8d3b2f, stripe: 0xf2e9dc, cabin: false },
      { x: 14, z: 69, yaw: Math.PI + 0.1, scale: 1.18, hull: 0xe6e8ea, stripe: 0x1e4f73, cabin: true },
      { x: 14, z: 86, yaw: Math.PI - 0.06, scale: 0.96, hull: 0x2f5a4a, stripe: 0xdfd8c6, cabin: true },
      { x: -102, z: 38, yaw: 0.65, scale: 0.72, hull: 0x704c33, stripe: 0xd8cbb4, cabin: false }
    ];

    for (let i = 0; i < specs.length; i++) {
      const s = specs[i];
      const boat = this._createBoatMesh(s);
      boat.position.set(s.x, 0, s.z);
      boat.rotation.y = s.yaw;
      boat.scale.setScalar(s.scale);
      this.scene.add(boat);
      this.boats.push({ mesh: boat, baseX: s.x, baseZ: s.z, baseYaw: s.yaw, phase: i * 1.7 });
    }
  }

  _createBoatMesh(spec) {
    const g = new THREE.Group();
    const hullMat = new THREE.MeshStandardMaterial({ color: spec.hull, roughness: 0.42, metalness: 0.15 });
    const deckMat = new THREE.MeshStandardMaterial({ color: 0xbda98d, roughness: 0.78 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: spec.stripe, roughness: 0.35 });

    // Hull body + tapered bow
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.05, 6.2), hullMat);
    hull.position.y = 0.28;
    hull.castShadow = true;
    hull.receiveShadow = true;
    g.add(hull);

    const bow = new THREE.Mesh(new THREE.ConeGeometry(1.85, 2.8, 4), hullMat);
    bow.rotation.x = Math.PI * 0.5;
    bow.rotation.y = Math.PI * 0.25;
    bow.scale.set(1.0, 1.0, 0.56);
    bow.position.set(0, 0.32, 4.1);
    bow.castShadow = true;
    g.add(bow);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.2, 6.24), stripeMat);
    stripe.position.y = 0.62;
    g.add(stripe);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.14, 5.8), deckMat);
    deck.position.y = 0.8;
    g.add(deck);

    if (spec.cabin) {
      const cabMat = new THREE.MeshStandardMaterial({ color: 0xf2f0eb, roughness: 0.38 });
      const glassMat = new THREE.MeshStandardMaterial({ color: 0x203547, roughness: 0.1, metalness: 0.8 });
      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.85, 1.45, 2.2), cabMat);
      cab.position.set(0, 1.56, 0.4);
      cab.castShadow = true;
      g.add(cab);
      const wind = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.6, 0.1), glassMat);
      wind.position.set(0, 1.75, 1.5);
      g.add(wind);

      // Mast & antenna
      const mast = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.08, 2.6, 6),
        new THREE.MeshStandardMaterial({ color: 0xd0d4d6, metalness: 0.7, roughness: 0.3 })
      );
      mast.position.set(0, 3.2, 0.2);
      g.add(mast);
    }

    return g;
  }

  _buildHarbourProps() {
    const crateMat = new THREE.MeshStandardMaterial({ color: 0x8a6d4b, roughness: 0.88 });
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0x5c422c, roughness: 0.82 });
    const buoyMat = new THREE.MeshStandardMaterial({ color: 0xc24938, roughness: 0.45 });

    const crateSpots = [
      [-6.5, 44.5], [-7.4, 44.8], [6.5, 44.5], [3.2, 62], [-3.2, 74],
      [-28.5, 46], [28.5, 46], [19.5, 6.2]
    ];
    for (const [x, z] of crateSpots) {
      const y = z > 48.5 ? 1.65 : TOWN_QUAY_HEIGHT;
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.72, 0.85), crateMat);
      box.position.set(x, y + 0.36, z);
      box.rotation.y = (x * 1.3 + z) % Math.PI;
      box.castShadow = true;
      this.scene.add(box);
    }

    const barrelSpots = [
      [-10.5, 45.2], [11.2, 44.8], [2.8, 86], [-29.2, 58], [32.8, 56]
    ];
    for (const [x, z] of barrelSpots) {
      const y = z > 48.5 ? 1.65 : TOWN_QUAY_HEIGHT;
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.34, 0.96, 10), barrelMat);
      bar.position.set(x, y + 0.48, z);
      bar.castShadow = true;
      this.scene.add(bar);
    }

    // Channel mooring buoy out in the bay
    const buoy = new THREE.Mesh(new THREE.SphereGeometry(0.65, 12, 12), buoyMat);
    buoy.position.set(-48, 0.3, 102);
    this.scene.add(buoy);
    this.boats.push({ mesh: buoy, baseX: -48, baseZ: 102, baseYaw: 0, phase: 4.2 });
  }

  update(timeSec, duskFactor, waveScale) {
    // Smooth window glow & streetlamp ignition at dusk/night
    for (const w of this.emissiveWindows) {
      w.emissiveIntensity = duskFactor * 1.35;
    }
    for (const b of this.lampBulbs) {
      b.emissiveIntensity = 0.25 + duskFactor * 2.4;
    }
    for (const l of this.lampLights) {
      l.intensity = duskFactor * 14.0;
    }

    // Rotating Cape Haven Lighthouse beam
    if (this.lighthouseBeam) {
      this.lighthouseBeam.rotation.y = timeSec * 0.52;
      this.lighthouseBeam.visible = duskFactor > 0.12;
    }

    // Gentle boat buoyancy bobbing synced with GLSL water waves
    for (const b of this.boats) {
      const wy = getWaveHeight(b.baseX, b.baseZ, timeSec, waveScale);
      const wyF = getWaveHeight(b.baseX, b.baseZ + 2.0, timeSec, waveScale);
      const wyS = getWaveHeight(b.baseX + 1.5, b.baseZ, timeSec, waveScale);
      b.mesh.position.y = wy - 0.08;
      b.mesh.rotation.x = (wy - wyF) * 0.12;
      b.mesh.rotation.z = (wyS - wy) * 0.14;
      b.mesh.rotation.y = b.baseYaw + Math.sin(timeSec * 0.35 + b.phase) * 0.025;
    }

    // Fountain shimmer pulse
    for (let i = 0; i < this.fountainJets.length; i++) {
      this.fountainJets[i].scale.y = 0.88 + Math.sin(timeSec * 7.5 + i * 1.6) * 0.16;
    }
  }
}
