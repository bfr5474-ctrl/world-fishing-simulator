import * as THREE from 'three';
import { SEA_LEVEL, LAKE_LEVEL, getTerrainHeight } from '@shared/worldData.js';

const WATER_VERT = /* glsl */ `
uniform float uTime;
uniform float uWaveScale;
varying vec3 vWorldPos;
varying float vDepth;
varying float vWave;
attribute float aDepth;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  float w1 = sin(wp.x * 0.18 + uTime * 1.15) * cos(wp.z * 0.14 + uTime * 0.9) * 0.16;
  float w2 = sin(wp.x * 0.42 - wp.z * 0.31 + uTime * 1.85) * 0.075;
  float w3 = cos(wp.x * 0.85 + wp.z * 0.65 - uTime * 2.4) * 0.032;
  float disp = (w1 + w2 + w3) * uWaveScale;
  // Dampen wave height near shallow shoreline
  disp *= smoothstep(0.0, 2.2, aDepth);
  wp.y += disp;

  vWorldPos = wp.xyz;
  vDepth = aDepth;
  vWave = disp;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const WATER_FRAG = /* glsl */ `
uniform float uTime;
uniform float uWaveScale;
uniform float uRain;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyHorizon;
uniform vec3 uSkyZenith;
uniform vec3 uFogColor;
uniform float uFogDensity;

varying vec3 vWorldPos;
varying float vDepth;
varying float vWave;

// Analytical multi-directional capillary wave normal
vec3 computeNormal(vec2 p, float t) {
  float s = uWaveScale;
  float dx = (
    cos(p.x * 0.24 + t * 1.25) * 0.22 +
    cos(p.x * 0.72 - p.y * 0.44 + t * 2.1) * 0.12 +
    sin(p.x * 1.8 + p.y * 1.4 - t * 2.9) * 0.065
  ) * s;
  float dz = (
    sin(p.y * 0.28 + t * 1.1) * 0.20 +
    sin(p.x * 0.55 + p.y * 0.82 - t * 1.9) * 0.13 +
    cos(p.x * 1.3 - p.y * 2.1 + t * 3.1) * 0.06
  ) * s;

  if (uRain > 0.05) {
    float r = sin(length(fract(p * 0.65) - 0.5) * 28.0 - t * 9.0) * 0.08 * uRain;
    dx += r;
    dz += r;
  }

  return normalize(vec3(-dx, 1.0, -dz));
}

void main() {
  vec3 N = computeNormal(vWorldPos.xz, uTime);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uSunDir);

  // Fresnel reflectance for realistic sky reflection angle
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.4);
  fresnel = clamp(fresnel * 0.88 + 0.06, 0.0, 0.92);

  // Depth-based water tint (crystal turquoise shallows -> rich maritime deep blue)
  vec3 shallowCol = vec3(0.11, 0.43, 0.45);
  vec3 midCol = vec3(0.05, 0.24, 0.34);
  vec3 deepCol = vec3(0.025, 0.11, 0.20);
  vec3 waterBody = mix(shallowCol, midCol, smoothstep(0.4, 3.8, vDepth));
  waterBody = mix(waterBody, deepCol, smoothstep(3.8, 12.0, vDepth));

  // Sky reflection blended by Fresnel
  vec3 reflDir = reflect(-V, N);
  vec3 reflCol = mix(uSkyHorizon, uSkyZenith, clamp(reflDir.y * 1.5, 0.0, 1.0));

  vec3 col = mix(waterBody, reflCol, fresnel);

  // Crisp shimmering specular sun glint path
  vec3 H = normalize(L + V);
  float specTight = pow(max(dot(N, H), 0.0), 220.0) * 2.1;
  float specBroad = pow(max(dot(N, H), 0.0), 28.0) * 0.28;
  col += uSunColor * (specTight + specBroad) * smoothstep(-0.08, 0.22, uSunDir.y);

  // Animated shoreline foam bands where water meets shore / piers
  float shoreZone = 1.0 - smoothstep(0.02, 1.15, vDepth);
  float foamNoise = sin(vWorldPos.x * 1.9 + uTime * 2.2) * cos(vWorldPos.z * 2.1 - uTime * 1.7) * 0.5 + 0.5;
  float foamWave = smoothstep(0.32, 0.72, shoreZone + (foamNoise - 0.5) * 0.38);
  vec3 foamColor = mix(vec3(0.84, 0.90, 0.92), uSunColor * 0.95, 0.25);
  col = mix(col, foamColor, foamWave * 0.72);

  // Subtle whitecap glint on high wave crests
  float crestFoam = smoothstep(0.14 * uWaveScale, 0.26 * uWaveScale, vWave) * smoothstep(2.0, 6.0, vDepth);
  col = mix(col, foamColor * 0.92, crestFoam * 0.32);

  // Semi-transparent near shore so seabed & swimming fish read naturally
  float alpha = mix(0.68, 0.94, smoothstep(0.1, 3.2, vDepth));

  // Match exponential scene fog
  float dist = length(cameraPosition - vWorldPos);
  float fogAmt = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
  col = mix(col, uFogColor, clamp(fogAmt, 0.0, 1.0));

  gl_FragColor = vec4(col, alpha);
}
`;

export function getWaveHeight(x, z, timeSec, waveScale = 1.0) {
  const w1 = Math.sin(x * 0.18 + timeSec * 1.15) * Math.cos(z * 0.14 + timeSec * 0.9) * 0.16;
  const w2 = Math.sin(x * 0.42 - z * 0.31 + timeSec * 1.85) * 0.075;
  return (w1 + w2) * waveScale;
}

export class WaterSystem {
  constructor(scene) {
    this.scene = scene;
    this.uniforms = {
      uTime: { value: 0 },
      uWaveScale: { value: 0.9 },
      uRain: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.5, 0.5, -0.5).normalize() },
      uSunColor: { value: new THREE.Color('#fff2d6') },
      uSkyHorizon: { value: new THREE.Color('#bfd6e3') },
      uSkyZenith: { value: new THREE.Color('#3b73a8') },
      uFogColor: { value: new THREE.Color('#bfd6e3') },
      uFogDensity: { value: 0.0024 }
    };

    this.material = new THREE.ShaderMaterial({
      vertexShader: WATER_VERT,
      fragmentShader: WATER_FRAG,
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: true
    });

    this._buildOceanPlane();
    this._buildPineLake();
  }

  _buildOceanPlane() {
    const size = 960;
    const segs = 128;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const depths = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const inBounds = Math.abs(x) <= 238 && Math.abs(z) <= 238;
      const th = inBounds ? getTerrainHeight(x, z) : -18;
      depths[i] = Math.max(0, SEA_LEVEL - th);
    }
    geo.setAttribute('aDepth', new THREE.BufferAttribute(depths, 1));

    this.ocean = new THREE.Mesh(geo, this.material);
    this.ocean.position.y = SEA_LEVEL;
    this.ocean.receiveShadow = false;
    this.scene.add(this.ocean);
  }

  _buildPineLake() {
    // Elevated alpine freshwater lake matching shared/worldData.js basin (center 14, -108)
    const geo = new THREE.PlaneGeometry(96, 72, 48, 40);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const depths = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + 14;
      const wz = pos.getZ(i) - 108;
      const th = getTerrainHeight(wx, wz);
      depths[i] = Math.max(0, LAKE_LEVEL - th);
    }
    geo.setAttribute('aDepth', new THREE.BufferAttribute(depths, 1));

    this.lake = new THREE.Mesh(geo, this.material);
    this.lake.position.set(14, LAKE_LEVEL, -108);
    this.scene.add(this.lake);
  }

  update(timeSec, skySystem, weatherMeta) {
    this.uniforms.uTime.value = timeSec;
    this.uniforms.uWaveScale.value += (weatherMeta.waveScale - this.uniforms.uWaveScale.value) * 0.04;
    this.uniforms.uRain.value += (weatherMeta.rainIntensity - this.uniforms.uRain.value) * 0.05;
    this.uniforms.uSunDir.value.copy(skySystem.sunDir);
    this.uniforms.uSunColor.value.copy(skySystem.sunColor);
    this.uniforms.uSkyHorizon.value.copy(skySystem.horizonColor);
    this.uniforms.uSkyZenith.value.copy(skySystem.zenithColor);
    if (this.scene.fog) {
      this.uniforms.uFogColor.value.copy(this.scene.fog.color);
      this.uniforms.uFogDensity.value = this.scene.fog.density;
    }
  }
}
