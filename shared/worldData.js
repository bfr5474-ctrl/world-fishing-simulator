// Deterministic shared world data: terrain heightfield, water basins, town buildings,
// wooden piers, village huts, lighthouse, river bridge, colliders & movement kinematics.

import {
  SEA_LEVEL,
  TOWN_QUAY_HEIGHT,
  PIER_HEIGHT,
  LAKE_LEVEL,
  WORLD_SIZE,
  PLAYABLE_BOUND,
  PLAYER_RADIUS,
  WALK_SPEED,
  SPRINT_SPEED,
  CROUCH_SPEED,
  WADE_SPEED_FACTOR,
  GRAVITY,
  JUMP_VELOCITY,
  MAX_DT,
  MAX_STEP_HEIGHT,
  MAX_WALKABLE_DEPTH
} from './constants.js';

export { SEA_LEVEL, TOWN_QUAY_HEIGHT, PIER_HEIGHT, LAKE_LEVEL, WORLD_SIZE };

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Fast deterministic value noise for organic terrain shaping
function hash2(ix, iz) {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function valueNoise(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);

  return lerp(lerp(a, b, ux), lerp(c, d, ux), uz);
}

export function fbm(x, z, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  for (let i = 0; i < octaves; i++) {
    sum += (valueNoise(x * freq, z * freq) - 0.5) * 2 * amp;
    freq *= 2.04;
    amp *= 0.48;
  }
  return sum;
}

// Winding river centerline from Pine Lake (-2, -74) to Harbour Cove (-62, 46)
const RIVER_POINTS = [
  { x: -2, z: -74 },
  { x: -18, z: -56 },
  { x: -42, z: -40 },
  { x: -58, z: -18 },
  { x: -64, z: 6 },
  { x: -64, z: 26 },
  { x: -62, z: 48 },
  { x: -62, z: 64 }
];

function distToSegment(px, pz, ax, az, bx, bz) {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const lenSq = vx * vx + vz * vz;
  const t = lenSq > 0 ? clamp((wx * vx + wz * vz) / lenSq, 0, 1) : 0;
  const cx = ax + vx * t;
  const cz = az + vz * t;
  const dx = px - cx;
  const dz = pz - cz;
  return { dist: Math.hypot(dx, dz), t, cx, cz };
}

export function getRiverInfo(x, z) {
  let bestDist = Infinity;
  let bestProgress = 0;
  const segCount = RIVER_POINTS.length - 1;
  for (let i = 0; i < segCount; i++) {
    const a = RIVER_POINTS[i];
    const b = RIVER_POINTS[i + 1];
    const res = distToSegment(x, z, a.x, a.z, b.x, b.z);
    if (res.dist < bestDist) {
      bestDist = res.dist;
      bestProgress = (i + res.t) / segCount;
    }
  }
  const width = lerp(5.2, 10.5, smoothstep(0.15, 0.95, bestProgress));
  return { dist: bestDist, progress: bestProgress, width };
}

// Spawn points (players spawn on Harbour Square overlooking the piers & ocean)
export const SPAWN_POINTS = [
  { x: 0, z: 26, yaw: Math.PI },
  { x: -6, z: 28, yaw: Math.PI },
  { x: 6, z: 28, yaw: Math.PI },
  { x: -10, z: 22, yaw: Math.PI * 0.92 },
  { x: 10, z: 22, yaw: -Math.PI * 0.92 },
  { x: 0, z: 34, yaw: Math.PI }
];

// All 8 iconic Fishing Town Buildings (single source of truth for visuals, signage, prompts & collision)
export const TOWN_BUILDINGS = [
  {
    id: 'fish_market',
    name: 'Coastal Fish Market',
    category: 'Fish Market',
    description: 'Fresh-catch auctions, ice grading tables, and live harbour prices.',
    phase: 2,
    x: 0,
    z: 40,
    w: 15,
    d: 9,
    h: 5.6,
    rot: 0, // Faces north (+Z/-Z checked: south faces harbour piers, north faces plaza)
    roofStyle: 'gable',
    wallColor: '#e4ddd0',
    trimColor: '#2d4c5e',
    roofColor: '#4c5a63',
    awningColor: '#2b5876',
    hasDeck: true
  },
  {
    id: 'equipment_shop',
    name: 'Tackle & Gear Co.',
    category: 'Fishing Equipment Shop',
    description: 'Complete selection of rods, reels, braided lines, floats, sinkers, and nets.',
    phase: 2,
    x: -24,
    z: 20,
    w: 11,
    d: 8.5,
    h: 5.2,
    rot: Math.PI * 0.5,
    roofStyle: 'gable',
    wallColor: '#c9bba3',
    trimColor: '#5c3c28',
    roofColor: '#594235',
    awningColor: '#3f5f4f'
  },
  {
    id: 'bait_shop',
    name: 'Live Bait & Lure Shack',
    category: 'Bait & Tackle Shop',
    description: 'Aerated livewells, coastal worms, shiners, squid strips, and artisan lures.',
    phase: 2,
    x: -31,
    z: 40,
    w: 9.5,
    d: 7.5,
    h: 4.5,
    rot: 0,
    roofStyle: 'shed',
    wallColor: '#6d848e',
    trimColor: '#e6dfd1',
    roofColor: '#3a464c',
    awningColor: '#b5563b',
    hasDeck: true
  },
  {
    id: 'boat_dealership',
    name: 'Harbour Marine Dealership',
    category: 'Boat Dealership',
    description: 'Skiffs, coastal cruisers, deep-sea trawlers, and custom hull finishes.',
    phase: 4,
    x: 31,
    z: 38,
    w: 14,
    d: 10,
    h: 6.4,
    rot: 0,
    roofStyle: 'gable',
    wallColor: '#d7dde0',
    trimColor: '#1f425a',
    roofColor: '#2c3d4a',
    awningColor: '#1f4e6d',
    hasDeck: true
  },
  {
    id: 'boat_workshop',
    name: 'Drydock Upgrade Workshop',
    category: 'Boat Upgrade Workshop',
    description: 'Outboard engine tuning, expanded fish holds, sonar mounts, and rigging.',
    phase: 4,
    x: 42,
    z: 18,
    w: 12,
    d: 9,
    h: 5.8,
    rot: -Math.PI * 0.5,
    roofStyle: 'shed',
    wallColor: '#8d969c',
    trimColor: '#333b42',
    roofColor: '#3d4045',
    awningColor: '#c4832b'
  },
  {
    id: 'rod_upgrade_shop',
    name: 'Master Rod & Reel Smith',
    category: 'Rod & Reel Upgrade Shop',
    description: 'Custom carbon blanks, titanium guides, drag servicing, and precision tuning.',
    phase: 2,
    x: -16,
    z: 1,
    w: 10.5,
    d: 8,
    h: 5.4,
    rot: 0,
    roofStyle: 'gable',
    wallColor: '#9f4f3c',
    trimColor: '#ede6d9',
    roofColor: '#3b3c40',
    awningColor: '#2b3e4f'
  },
  {
    id: 'warehouse',
    name: "Angler's Warehouse",
    category: 'Fishing Equipment Warehouse',
    description: 'Secure dockside storage for spare rods, bulk bait crates, and trophy mounts.',
    phase: 2,
    x: 18,
    z: 0,
    w: 13.5,
    d: 9.5,
    h: 6.2,
    rot: 0,
    roofStyle: 'gable',
    wallColor: '#b7afa1',
    trimColor: '#485258',
    roofColor: '#524943',
    awningColor: '#5d6e68'
  },
  {
    id: 'player_cabin',
    name: 'Driftwood Cabin',
    category: 'Player Fishing Cabin',
    description: 'Your coastal retreat overlooking the cove — rest, display trophies, and store gear.',
    phase: 2,
    x: -44,
    z: -4,
    w: 9.5,
    d: 8,
    h: 4.8,
    rot: 0.35,
    roofStyle: 'gable',
    wallColor: '#7b5c43',
    trimColor: '#d9ceb8',
    roofColor: '#3f3833',
    awningColor: '#4c6652',
    hasDeck: true
  }
];

// Fishing Village huts overlooking the western sandy cove
export const VILLAGE_HUTS = [
  { id: 'vh1', x: -104, z: 6, w: 6.2, d: 5.2, h: 3.6, rot: 0.15, wallColor: '#8f775d', roofColor: '#4a433d' },
  { id: 'vh2', x: -118, z: 2, w: 5.8, d: 4.8, h: 3.4, rot: -0.1, wallColor: '#7d8a87', roofColor: '#3f4547' },
  { id: 'vh3', x: -130, z: 10, w: 6.0, d: 5.0, h: 3.5, rot: 0.38, wallColor: '#a6967c', roofColor: '#54463d' },
  { id: 'vh4', x: -94, z: 14, w: 5.2, d: 4.6, h: 3.2, rot: -0.25, wallColor: '#8c6954', roofColor: '#3d3935' }
];

// Elevated wooden piers & jetties (walkable decks above water!)
export const PIERS = [
  // Main Central Harbour Pier
  { id: 'main_pier', x: 0, z: 72, w: 8.5, d: 48, y: PIER_HEIGHT, type: 'wood' },
  { id: 'main_pier_cross', x: 0, z: 92, w: 22, d: 5.5, y: PIER_HEIGHT, type: 'wood' },
  // West Marina Pier
  { id: 'west_pier', x: -31, z: 66, w: 6.5, d: 38, y: PIER_HEIGHT, type: 'wood' },
  { id: 'west_finger_1', x: -23.5, z: 62, w: 9, d: 2.6, y: PIER_HEIGHT, type: 'wood' },
  { id: 'west_finger_2', x: -23.5, z: 76, w: 9, d: 2.6, y: PIER_HEIGHT, type: 'wood' },
  // East Dealership Pier
  { id: 'east_pier', x: 31, z: 68, w: 6.8, d: 42, y: PIER_HEIGHT, type: 'wood' },
  { id: 'east_finger_1', x: 22.5, z: 64, w: 11, d: 2.8, y: PIER_HEIGHT, type: 'wood' },
  { id: 'east_finger_2', x: 22.5, z: 80, w: 11, d: 2.8, y: PIER_HEIGHT, type: 'wood' },
  // Village Cove Jetty
  { id: 'village_jetty', x: -109, z: 32, w: 4.8, d: 32, y: 1.35, type: 'wood' },
  // Freshwater Pine Lake Jetty
  { id: 'lake_jetty', x: 14, z: -85, w: 4.6, d: 18, y: LAKE_LEVEL + 0.85, type: 'wood' },
  // River Footbridge connecting Fishing Town & Village
  { id: 'river_bridge', x: -64, z: 8, w: 22, d: 5.4, y: 2.35, type: 'bridge' }
];

// Lighthouse on rocky eastern headland
export const LIGHTHOUSE = {
  id: 'lighthouse',
  name: 'Cape Haven Lighthouse',
  x: 90,
  z: 68,
  radius: 3.6,
  height: 22
};

// Named world landmarks for compass & zone detection
export const LANDMARKS = [
  { id: 'harbour', label: 'Harbour', x: 0, z: 72 },
  { id: 'market', label: 'Market', x: 0, z: 40 },
  { id: 'dealership', label: 'Marina', x: 31, z: 38 },
  { id: 'lighthouse', label: 'Lighthouse', x: 90, z: 68 },
  { id: 'village', label: 'Village', x: -112, z: 10 },
  { id: 'lake', label: 'Pine Lake', x: 14, z: -104 },
  { id: 'beach', label: 'Sandy Cove', x: -125, z: 42 },
  { id: 'cabin', label: 'Cabin', x: -44, z: -4 }
];

// Static solid cylinder/AABB colliders shared identically by server & client
export const WORLD_COLLIDERS = buildColliders();

function buildColliders() {
  const list = [];

  for (const b of TOWN_BUILDINGS) {
    // Axis-aligned bounding boxes (rotated slightly for angled buildings via OB-approx or rotated check)
    list.push({
      id: b.id,
      kind: 'obb',
      x: b.x,
      z: b.z,
      hw: b.w * 0.5,
      hd: b.d * 0.5,
      rot: b.rot || 0
    });
  }

  for (const h of VILLAGE_HUTS) {
    list.push({
      id: h.id,
      kind: 'obb',
      x: h.x,
      z: h.z,
      hw: h.w * 0.5,
      hd: h.d * 0.5,
      rot: h.rot || 0
    });
  }

  list.push({
    id: LIGHTHOUSE.id,
    kind: 'circle',
    x: LIGHTHOUSE.x,
    z: LIGHTHOUSE.z,
    r: LIGHTHOUSE.radius + 0.5
  });

  // Town square fountain centerpiece
  list.push({
    id: 'plaza_fountain',
    kind: 'circle',
    x: 0,
    z: 18,
    r: 2.35
  });

  return list;
}

// Smooth harbour coastline z(x) where land meets the sea
function getCoastZ(x) {
  // Harbour quay straight wall across central town
  if (x > -52 && x < 54) {
    return 48.0;
  }
  const base = 44 + Math.sin(x * 0.022) * 14 + Math.cos(x * 0.048) * 7;
  // Eastern rocky headland jutting out for the lighthouse
  const cape = 36 * Math.exp(-((x - 90) * (x - 90)) / (2 * 24 * 24));
  // Western sandy cove curving smoothly inward
  const cove = -14 * Math.exp(-((x + 115) * (x + 115)) / (2 * 36 * 36));
  return base + cape + cove;
}

// Core terrain height (excludes wooden piers/bridge decks)
export function getTerrainHeight(x, z) {
  const coastZ = getCoastZ(x);
  const inland = coastZ - z; // Positive inland (north), negative out to sea (south)

  // Base gently sloping seabed → beach → rolling coastal hills
  let h;
  if (inland < 0) {
    // Sea bed dropping away naturally
    h = -Math.pow(-inland * 0.24, 1.15) - 0.8;
    h = Math.max(h, -18.5);
  } else {
    h = Math.pow(inland * 0.145, 1.12) * 2.1;
  }

  // Soft natural topography variation
  const nLarge = fbm(x * 0.0085, z * 0.0085, 4);
  const nMed = fbm(x * 0.025 + 11.3, z * 0.025 - 7.1, 3);
  h += nLarge * 5.2 + nMed * 1.1;

  // Dramatic northern & eastern mountain backdrop framing the valley
  const northRidge = smoothstep(-75, -215, z) * (18 + Math.max(0, nLarge + 0.35) * 32);
  const eastPeak = smoothstep(78, 200, x) * smoothstep(35, -140, z) * (14 + Math.max(0, nMed + 0.5) * 20);
  const westPeak = smoothstep(-145, -225, x) * smoothstep(55, -120, z) * (12 + Math.max(0, nLarge + 0.4) * 18);
  h += northRidge + eastPeak + westPeak;

  // Lighthouse rocky headland mound
  const lhDist = Math.hypot(x - LIGHTHOUSE.x, z - LIGHTHOUSE.z);
  const lhMask = 1 - smoothstep(7, 29, lhDist);
  if (lhMask > 0) {
    const lhHeight = 7.4 + nMed * 0.8;
    h = lerp(h, lhHeight, lhMask);
  }

  // Smooth flat elevated stone quay for Fishing Town
  const townX = 1 - smoothstep(42, 56, Math.abs(x));
  const townZNorth = 1 - smoothstep(-16, -28, z);
  const townZSouth = 1 - smoothstep(46.2, 48.2, z);
  const townMask = townX * townZNorth * townZSouth;
  if (townMask > 0) {
    h = lerp(h, TOWN_QUAY_HEIGHT, smoothstep(0.05, 0.95, townMask));
  }

  // Flat harbour basin under the piers (deep enough for clear turquoise water + swimming fish)
  const basinX = 1 - smoothstep(38, 62, Math.abs(x));
  const basinZ = smoothstep(47.2, 52.5, z) * (1 - smoothstep(105, 165, z));
  const basinMask = basinX * basinZ;
  if (basinMask > 0) {
    h = lerp(h, Math.min(h, -3.4 - smoothstep(52, 110, z) * 4.5), basinMask);
  }

  // Sandy beach cove gentle slope on the west
  const beachMask = (1 - smoothstep(12, 46, Math.abs(x + 112))) * (1 - smoothstep(16, 44, Math.abs(z - 28)));
  if (beachMask > 0) {
    const beachSlope = clamp((42 - z) * 0.12, -2.5, 3.2);
    h = lerp(h, beachSlope, beachMask * 0.82);
  }

  // Flat shelf for Fishing Village huts
  const villageMask = (1 - smoothstep(14, 30, Math.abs(x + 112))) * (1 - smoothstep(10, 22, Math.abs(z - 6)));
  if (villageMask > 0) {
    h = lerp(h, 2.35, villageMask * 0.88);
  }

  // Elevated freshwater Pine Lake basin (center x=14, z=-108)
  const lakeDx = (x - 14) / 38;
  const lakeDz = (z + 108) / 26;
  const lakeDist = Math.hypot(lakeDx, lakeDz);
  if (lakeDist < 1.65) {
    const rimBlend = 1 - smoothstep(0.95, 1.55, lakeDist);
    const basinBlend = 1 - smoothstep(0.32, 0.96, lakeDist);
    // Gentle shoreline shelf at LAKE_LEVEL + 0.8
    h = lerp(h, LAKE_LEVEL + 0.9, rimBlend);
    // Carve lake bed underneath LAKE_LEVEL
    h = lerp(h, LAKE_LEVEL - 4.2, basinBlend);
  }

  // Carve winding river channel connecting Pine Lake to the sea
  const river = getRiverInfo(x, z);
  if (river.dist < river.width * 1.9) {
    const bankBlend = 1 - smoothstep(river.width * 0.45, river.width * 1.65, river.dist);
    const riverWaterY = lerp(LAKE_LEVEL - 0.15, SEA_LEVEL, smoothstep(0.0, 0.88, river.progress));
    const riverBedY = riverWaterY - 1.55;
    h = lerp(h, Math.min(h, riverBedY), bankBlend * 0.92);
  }

  // Smooth walkable ramp leading down from town quay onto the main sandy beach / bridge
  const rampMask = (1 - smoothstep(4, 14, Math.abs(x + 48))) * (1 - smoothstep(4, 12, Math.abs(z - 8)));
  if (rampMask > 0) {
    h = lerp(h, 2.25, rampMask * 0.85);
  }

  // Smooth walkable path leading from north plaza up to Pine Lake jetty
  const pathDist = distToSegment(x, z, 6, -12, 14, -76).dist;
  if (pathDist < 9.5) {
    const pBlend = 1 - smoothstep(2.2, 8.5, pathDist);
    const t = clamp((-12 - z) / 64, 0, 1);
    const pathTargetY = lerp(TOWN_QUAY_HEIGHT, LAKE_LEVEL + 0.85, smoothstep(0, 1, t));
    h = lerp(h, pathTargetY, pBlend * 0.9);
  }

  // Smooth coastal walkway out to Lighthouse headland
  const lhPathDist = distToSegment(x, z, 42, 34, 82, 62).dist;
  if (lhPathDist < 7.5) {
    const pBlend = 1 - smoothstep(1.8, 7.0, lhPathDist);
    const t = clamp((x - 42) / 40, 0, 1);
    const targetY = lerp(TOWN_QUAY_HEIGHT, 6.8, smoothstep(0, 1, t));
    h = lerp(h, targetY, pBlend * 0.86);
  }

  return h;
}

// Check if (x,z) sits on top of a wooden pier or river bridge
export function getDeckAt(x, z) {
  let highest = null;
  for (const pier of PIERS) {
    if (
      Math.abs(x - pier.x) <= pier.w * 0.5 &&
      Math.abs(z - pier.z) <= pier.d * 0.5
    ) {
      if (!highest || pier.y > highest.y) {
        highest = pier;
      }
    }
  }
  return highest;
}

// Check local water surface elevation (sea or elevated alpine lake/river)
export function getWaterHeightAt(x, z) {
  const lakeDx = (x - 14) / 40;
  const lakeDz = (z + 108) / 28;
  if (Math.hypot(lakeDx, lakeDz) < 1.08) {
    return LAKE_LEVEL;
  }
  return SEA_LEVEL;
}

export function getZoneName(x, z) {
  if (z > 50 && Math.abs(x) < 52) return 'Harbour Piers';
  if (z > 94) return 'Open Sea';
  if (Math.hypot(x - LIGHTHOUSE.x, z - LIGHTHOUSE.z) < 28) return 'Lighthouse Cape';
  if (Math.hypot((x - 14) / 42, (z + 108) / 30) < 1.15) return 'Pine Lake';
  if (Math.abs(x) < 46 && z >= -18 && z <= 48) {
    if (Math.abs(x) < 18 && z >= 8 && z <= 32) return 'Harbour Square';
    return 'Fishing Town';
  }
  if (x < -78 && x > -145 && z >= -12 && z <= 28) return 'Fishing Village';
  if (x < -72 && z > 24 && z < 66) return 'Sandy Cove';
  if (getRiverInfo(x, z).dist < 14) return 'Silver River';
  if (z < -130) return 'Northern Highlands';
  if (x > 85 && z < 35) return 'Coastal Forest';
  return 'Harbour Coast';
}

export function getSurfaceInfo(x, z) {
  const terrainY = getTerrainHeight(x, z);
  const deck = getDeckAt(x, z);
  const waterY = getWaterHeightAt(x, z);
  const onDeck = deck && deck.y >= terrainY - 0.15;
  const groundY = onDeck ? deck.y : terrainY;

  let surfaceType = 'grass';
  if (onDeck) {
    surfaceType = 'wood';
  } else if (Math.abs(x) < 46 && z >= -16 && z <= 48) {
    surfaceType = 'stone';
  } else if (terrainY < 1.55 && z > 12) {
    surfaceType = 'sand';
  } else if (terrainY > 14) {
    surfaceType = 'rock';
  }

  return {
    groundY,
    terrainY,
    waterY,
    isOnDeck: Boolean(onDeck),
    surfaceType,
    zoneName: getZoneName(x, z)
  };
}

// Resolve horizontal collision against all shared solid colliders
export function resolveWorldCollisions(x, z, radius = PLAYER_RADIUS) {
  let rx = clamp(x, -PLAYABLE_BOUND, PLAYABLE_BOUND);
  let rz = clamp(z, -PLAYABLE_BOUND, PLAYABLE_BOUND);

  for (const col of WORLD_COLLIDERS) {
    if (col.kind === 'circle') {
      const dx = rx - col.x;
      const dz = rz - col.z;
      const minDist = col.r + radius;
      const dSq = dx * dx + dz * dz;
      if (dSq < minDist * minDist) {
        const d = Math.sqrt(dSq) || 0.001;
        rx = col.x + (dx / d) * minDist;
        rz = col.z + (dz / d) * minDist;
      }
    } else if (col.kind === 'obb') {
      // Transform point into OBB local space
      const c = Math.cos(-col.rot);
      const s = Math.sin(-col.rot);
      const dx = rx - col.x;
      const dz = rz - col.z;
      const lx = dx * c - dz * s;
      const lz = dx * s + dz * c;

      const cx = clamp(lx, -col.hw, col.hw);
      const cz = clamp(lz, -col.hd, col.hd);
      let pdx = lx - cx;
      let pdz = lz - cz;
      const pDistSq = pdx * pdx + pdz * pdz;

      if (pDistSq < radius * radius) {
        let nlx = lx;
        let nlz = lz;
        if (pDistSq > 1e-6) {
          const pDist = Math.sqrt(pDistSq);
          nlx = cx + (pdx / pDist) * radius;
          nlz = cz + (pdz / pDist) * radius;
        } else {
          // Inside box: eject along shallowest axis
          const penX = col.hw - Math.abs(lx);
          const penZ = col.hd - Math.abs(lz);
          if (penX < penZ) {
            nlx = (lx >= 0 ? col.hw + radius : -col.hw - radius);
          } else {
            nlz = (lz >= 0 ? col.hd + radius : -col.hd - radius);
          }
        }
        // Transform back to world space
        const cw = Math.cos(col.rot);
        const sw = Math.sin(col.rot);
        rx = col.x + nlx * cw - nlz * sw;
        rz = col.z + nlx * sw + nlz * cw;
      }
    }
  }

  return { x: rx, z: rz };
}

// Single authoritative kinematic step used identically by Server and Client prediction
export function stepPlayerKinematics(state, input, rawDt) {
  const dt = clamp(Number(rawDt) || 0.016, 0.001, MAX_DT);
  const moveX = clamp(Number(input.moveX) || 0, -1, 1);
  const moveZ = clamp(Number(input.moveZ) || 0, -1, 1);
  const yaw = Number.isFinite(input.yaw) ? input.yaw : state.yaw;
  const pitch = clamp(Number.isFinite(input.pitch) ? input.pitch : state.pitch, -1.42, 1.42);
  const crouch = Boolean(input.crouch);
  const sprint = Boolean(input.sprint) && !crouch;
  const jump = Boolean(input.jump);

  state.yaw = yaw;
  state.pitch = pitch;
  state.crouch = crouch;

  // Normalize movement vector to prevent diagonal speed boost
  const mag = Math.hypot(moveX, moveZ);
  const nx = mag > 1 ? moveX / mag : moveX;
  const nz = mag > 1 ? moveZ / mag : moveZ;

  // Forward (-sin(yaw), -cos(yaw)) and Right (cos(yaw), -sin(yaw)) in Three.js Y-up coords
  const sinY = Math.sin(yaw);
  const cosY = Math.cos(yaw);
  const wishX = (-sinY * nz + cosY * nx);
  const wishZ = (-cosY * nz - sinY * nx);

  const curSurf = getSurfaceInfo(state.x, state.z);
  const wading = !curSurf.isOnDeck && curSurf.groundY < curSurf.waterY - 0.12;
  const baseSpeed = crouch ? CROUCH_SPEED : sprint ? SPRINT_SPEED : WALK_SPEED;
  const speed = wading ? baseSpeed * WADE_SPEED_FACTOR : baseSpeed;

  const targetVx = wishX * speed;
  const targetVz = wishZ * speed;
  const accel = state.grounded ? 16.0 : 5.5;
  state.vx = lerp(state.vx, targetVx, clamp(accel * dt, 0, 1));
  state.vz = lerp(state.vz, targetVz, clamp(accel * dt, 0, 1));

  if (jump && state.grounded && !wading) {
    state.vy = JUMP_VELOCITY;
    state.grounded = false;
  }

  state.vy -= GRAVITY * dt;

  // Proposed position
  let nextX = state.x + state.vx * dt;
  let nextZ = state.z + state.vz * dt;
  const resolved = resolveWorldCollisions(nextX, nextZ, PLAYER_RADIUS);
  nextX = resolved.x;
  nextZ = resolved.z;

  // Prevent walking into deep abyss off shore (or smoothly stop at waist-deep water)
  const nextSurf = getSurfaceInfo(nextX, nextZ);
  const waterDepth = nextSurf.waterY - nextSurf.groundY;
  if (!nextSurf.isOnDeck && waterDepth > MAX_WALKABLE_DEPTH) {
    // Allow stepping back toward shallower ground/pier, block moving deeper
    const curDepth = curSurf.waterY - curSurf.groundY;
    if (waterDepth > curDepth) {
      nextX = state.x;
      nextZ = state.z;
      state.vx *= 0.2;
      state.vz *= 0.2;
    }
  }

  // Prevent walking up sheer vertical quay walls without stairs/ramps/piers
  const finalSurf = getSurfaceInfo(nextX, nextZ);
  if (state.grounded && finalSurf.groundY - state.y > MAX_STEP_HEIGHT + 0.35) {
    nextX = state.x;
    nextZ = state.z;
    state.vx = 0;
    state.vz = 0;
  }

  state.x = nextX;
  state.z = nextZ;
  state.y += state.vy * dt;

  const landedSurf = getSurfaceInfo(state.x, state.z);
  if (state.y <= landedSurf.groundY) {
    state.y = landedSurf.groundY;
    state.vy = 0;
    state.grounded = true;
  } else {
    state.grounded = false;
  }

  // Compute replicated animation state
  const hSpeed = Math.hypot(state.vx, state.vz);
  if (!state.grounded) {
    state.anim = 'jump';
  } else if (crouch) {
    state.anim = hSpeed > 0.25 ? 'crouch_walk' : 'crouch';
  } else if (hSpeed > WALK_SPEED + 1.0) {
    state.anim = 'run';
  } else if (hSpeed > 0.25) {
    state.anim = 'walk';
  } else {
    state.anim = 'idle';
  }

  state.speed = hSpeed;
  state.surface = landedSurf.surfaceType;
  state.zone = landedSurf.zoneName;
  return state;
}

// Find nearest town building within interaction radius (for signage/context prompt)
export function getNearbyBuilding(x, z, maxDist = 11.5) {
  let best = null;
  let bestD = maxDist;
  for (const b of TOWN_BUILDINGS) {
    // Distance from building edge approx
    const d = Math.hypot(x - b.x, z - b.z) - Math.max(b.w, b.d) * 0.4;
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}
