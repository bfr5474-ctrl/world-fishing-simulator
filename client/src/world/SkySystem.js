import * as THREE from 'three';

const SKY_VERT = /* glsl */ `
varying vec3 vWorldDir;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldDir = normalize(position);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const SKY_FRAG = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uZenithColor;
uniform vec3 uHorizonColor;
uniform vec3 uGroundColor;
uniform vec3 uSunColor;
uniform float uTime;
uniform float uCloudCover;
uniform float uNightFactor;

varying vec3 vWorldDir;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p *= 2.05;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec3 d = normalize(vWorldDir);
  float elev = clamp(d.y, 0.0, 1.0);

  vec3 col = mix(uHorizonColor, uZenithColor, pow(elev, 0.52));
  if (d.y < 0.0) {
    col = mix(uHorizonColor, uGroundColor, clamp(-d.y * 4.0, 0.0, 1.0));
  }

  // Sun halo & disc (Mie scattering feel)
  float sunCos = max(dot(d, normalize(uSunDir)), 0.0);
  float sunHalo = pow(sunCos, 10.0) * 0.42 + pow(sunCos, 96.0) * 0.65;
  float sunDisc = smoothstep(0.9988, 0.9996, sunCos) * 2.2;
  col += uSunColor * (sunHalo + sunDisc) * (1.0 - uCloudCover * 0.62);

  // Subtle stars at night
  if (uNightFactor > 0.02 && d.y > 0.05) {
    vec2 starUV = floor(d.xz / (d.y + 0.12) * 140.0);
    float s = hash(starUV);
    if (s > 0.9965) {
      float twinkle = 0.65 + 0.35 * sin(uTime * 2.4 + s * 220.0);
      col += vec3(0.85, 0.92, 1.0) * twinkle * uNightFactor * smoothstep(0.05, 0.35, d.y) * (1.0 - uCloudCover * 0.85);
    }
  }

  // Soft drifting clouds
  if (d.y > 0.02) {
    vec2 uv = d.xz / (d.y + 0.22) * 1.15;
    uv += vec2(uTime * 0.0085, uTime * 0.003);
    float c = fbm(uv);
    float threshold = mix(0.68, 0.30, uCloudCover);
    float alpha = smoothstep(threshold, threshold + 0.24, c) * smoothstep(0.02, 0.18, d.y);
    vec3 cloudLit = mix(vec3(0.96, 0.97, 0.99), uSunColor * 1.05, 0.28 + 0.42 * pow(sunCos, 3.0));
    vec3 cloudDark = mix(uZenithColor * 0.62, vec3(0.26, 0.31, 0.37), uCloudCover * 0.72);
    vec3 cloudColor = mix(cloudDark, cloudLit, smoothstep(0.25, 0.78, c + pow(sunCos, 4.0) * 0.25));
    cloudColor = mix(cloudColor, vec3(0.14, 0.17, 0.24), uNightFactor * 0.78);
    col = mix(col, cloudColor, alpha * mix(0.65, 0.92, uCloudCover));
  }

  gl_FragColor = vec4(col, 1.0);
}
`;

export class SkySystem {
  constructor(scene) {
    this.scene = scene;
    this.sunDir = new THREE.Vector3(0.5, 0.55, -0.6).normalize();
    this.horizonColor = new THREE.Color('#c6dce6');
    this.zenithColor = new THREE.Color('#4778a8');
    this.sunColor = new THREE.Color('#fff2d4');
    this.nightFactor = 0;

    this.uniforms = {
      uSunDir: { value: this.sunDir.clone() },
      uZenithColor: { value: this.zenithColor.clone() },
      uHorizonColor: { value: this.horizonColor.clone() },
      uGroundColor: { value: new THREE.Color('#5a6b73') },
      uSunColor: { value: this.sunColor.clone() },
      uTime: { value: 0 },
      uCloudCover: { value: 0.22 },
      uNightFactor: { value: 0 }
    };

    const geo = new THREE.SphereGeometry(560, 32, 20);
    const mat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      uniforms: this.uniforms,
      side: THREE.BackSide,
      depthWrite: false
    });
    this.dome = new THREE.Mesh(geo, mat);
    this.dome.frustumCulled = false;
    scene.add(this.dome);

    // Primary Sun / Moon directional light with crisp coastal shadows
    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.2);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 280;
    const s = 92;
    this.sunLight.shadow.camera.left = -s;
    this.sunLight.shadow.camera.right = s;
    this.sunLight.shadow.camera.top = s;
    this.sunLight.shadow.camera.bottom = -s;
    this.sunLight.shadow.bias = -0.0005;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    // Soft sky-ground fill light
    this.hemiLight = new THREE.HemisphereLight(0xaad0ee, 0x5c5b4f, 0.92);
    scene.add(this.hemiLight);

    // Subtle cool night rim light
    this.moonLight = new THREE.DirectionalLight(0x7ca2d6, 0.0);
    this.moonLight.position.set(-40, 50, 30);
    scene.add(this.moonLight);
  }

  update(timeSec, worldTimeHours, weatherMeta, focusPos) {
    this.uniforms.uTime.value = timeSec;
    this.uniforms.uCloudCover.value += (weatherMeta.cloudCover - this.uniforms.uCloudCover.value) * 0.04;

    // Follow camera horizontally so sky dome never clips
    this.dome.position.set(focusPos.x, 0, focusPos.z);

    // Map 0..24h to solar elevation angle (sunrise ~6:00, noon 12:00, sunset ~18:00)
    const angle = ((worldTimeHours - 6) / 24) * Math.PI * 2;
    const elev = Math.sin(angle);
    const horiz = Math.cos(angle);

    this.sunDir.set(horiz * 0.82, Math.max(-0.35, elev), -0.52).normalize();
    this.uniforms.uSunDir.value.copy(this.sunDir);

    const day = THREE.MathUtils.clamp((elev + 0.08) / 0.42, 0, 1);
    const golden = Math.max(0, 1 - Math.abs(elev - 0.08) / 0.24);
    this.nightFactor = 1 - THREE.MathUtils.clamp((elev + 0.14) / 0.26, 0, 1);
    this.uniforms.uNightFactor.value = this.nightFactor;

    const overcastMix = THREE.MathUtils.clamp(weatherMeta.cloudCover * 0.85, 0, 0.9);

    // Blend sky colors smoothly
    const dayZenith = new THREE.Color('#3b73a8');
    const dayHorizon = new THREE.Color('#bed6e4');
    const goldZenith = new THREE.Color('#4a5b7c');
    const goldHorizon = new THREE.Color('#e3a273');
    const nightZenith = new THREE.Color('#0c1726');
    const nightHorizon = new THREE.Color('#1d2c3f');
    const stormColor = new THREE.Color('#5a6773');

    this.zenithColor.copy(nightZenith).lerp(dayZenith, day).lerp(goldZenith, golden * 0.72);
    this.horizonColor.copy(nightHorizon).lerp(dayHorizon, day).lerp(goldHorizon, golden * 0.85);
    if (day > 0.05) {
      this.zenithColor.lerp(stormColor, overcastMix * 0.65);
      this.horizonColor.lerp(new THREE.Color('#8c98a3'), overcastMix * 0.72);
    }

    const sunWarm = new THREE.Color('#ffbe82');
    const sunDay = new THREE.Color('#fff4dd');
    this.sunColor.copy(sunDay).lerp(sunWarm, golden * 0.85);

    this.uniforms.uZenithColor.value.copy(this.zenithColor);
    this.uniforms.uHorizonColor.value.copy(this.horizonColor);
    this.uniforms.uSunColor.value.copy(this.sunColor);

    // Update Three.js lighting rig
    this.sunLight.position.set(
      focusPos.x + this.sunDir.x * 110,
      Math.max(12, this.sunDir.y * 120),
      focusPos.z + this.sunDir.z * 110
    );
    this.sunLight.target.position.set(focusPos.x, 0, focusPos.z);
    this.sunLight.color.copy(this.sunColor);
    this.sunLight.intensity = day * THREE.MathUtils.lerp(2.45, 0.85, overcastMix);

    this.moonLight.intensity = this.nightFactor * 0.58;

    this.hemiLight.color.copy(this.horizonColor).lerp(new THREE.Color('#d2e6f5'), 0.25);
    this.hemiLight.groundColor.set(this.nightFactor > 0.5 ? '#1c242e' : '#585c4f');
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.32, 0.98, day) * THREE.MathUtils.lerp(1.0, 0.75, overcastMix);

    // Match fog closely to horizon for seamless coastal atmosphere
    if (this.scene.fog) {
      this.scene.fog.color.copy(this.horizonColor);
      this.scene.fog.density += (weatherMeta.fogDensity - this.scene.fog.density) * 0.04;
    }
  }

  getIsDay() {
    return this.nightFactor < 0.6;
  }

  getDuskLightFactor() {
    // 0 = full midday, 1 = lamps & windows fully lit
    return THREE.MathUtils.clamp((this.nightFactor - 0.15) / 0.55, 0, 1);
  }
}
