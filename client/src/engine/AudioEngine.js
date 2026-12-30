// Procedural Web Audio API soundscape & surface-aware Foley engine

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.volume = 0.55;
    this.muted = false;
    this.initialized = false;

    this.oceanGain = null;
    this.windGain = null;
    this.rainGain = null;
    this._noiseBuffer = null;
    this._gullTimer = 0;
  }

  unlock() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.volume;
    this.masterGain.connect(this.ctx.destination);

    this._noiseBuffer = this._createNoiseBuffer(3.0);
    this._startAmbience();
    this.initialized = true;
  }

  _createNoiseBuffer(seconds) {
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * seconds);
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // Soft pink-brown noise for natural ocean/wind timbre
      data[i] = (lastOut + 0.045 * white) / 1.045;
      lastOut = data[i];
      data[i] *= 2.8;
    }
    return buffer;
  }

  _createLoopNoise(filterType, freq, q = 0.7) {
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freq;
    filter.Q.value = q;

    const gain = this.ctx.createGain();
    gain.gain.value = 0;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start();
    return { src, filter, gain };
  }

  _startAmbience() {
    // Ocean waves swell with gentle LFO
    const ocean = this._createLoopNoise('lowpass', 320, 0.8);
    this.oceanGain = ocean.gain;
    this.oceanGain.gain.value = 0.14;

    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.13;
    lfoGain.gain.value = 0.06;
    lfo.connect(lfoGain);
    lfoGain.connect(this.oceanGain.gain);
    lfo.start();

    // Coastal breeze / wind
    const wind = this._createLoopNoise('bandpass', 580, 0.9);
    this.windGain = wind.gain;
    this.windGain.gain.value = 0.04;

    // Rain patter
    const rain = this._createLoopNoise('highpass', 1800, 0.5);
    this.rainGain = rain.gain;
    this.rainGain.gain.value = 0.0;
  }

  setVolume(val) {
    this.volume = Math.max(0, Math.min(1, val));
    if (this.masterGain && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
    }
  }

  setMuted(flag) {
    this.muted = Boolean(flag);
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.05);
    }
  }

  updateAmbience(dt, weatherMeta, distToWater, isDay) {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    const waterProx = Math.max(0.25, Math.min(1.0, 1.0 - distToWater / 110));

    const oceanTarget = (0.09 + weatherMeta.waveScale * 0.07) * waterProx;
    this.oceanGain.gain.setTargetAtTime(oceanTarget, now, 0.35);

    const windTarget = 0.02 + weatherMeta.wind * 0.095;
    this.windGain.gain.setTargetAtTime(windTarget, now, 0.45);

    const rainTarget = weatherMeta.rainIntensity * 0.22;
    this.rainGain.gain.setTargetAtTime(rainTarget, now, 0.35);

    // Occasional distant seagull call during daytime coastal weather
    this._gullTimer -= dt;
    if (this._gullTimer <= 0 && isDay && weatherMeta.rainIntensity < 0.3 && waterProx > 0.35) {
      this._gullTimer = 11 + Math.random() * 19;
      this._playSeagull();
    }
  }

  _playSeagull() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    const base = 1850 + Math.random() * 350;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.24, now + 0.09);
    osc.frequency.exponentialRampToValueAtTime(base * 0.72, now + 0.36);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.018, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.42);
  }

  playFootstep(surface = 'stone', sprint = false) {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const vol = sprint ? 0.14 : 0.085;

    if (surface === 'wood') {
      // Hollow wooden plank knock
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(115 + Math.random() * 28, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.075);
      g.gain.setValueAtTime(vol * 1.2, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.09);
      return;
    }

    // Filtered noise burst tuned to surface
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();

    if (surface === 'stone' || surface === 'rock') {
      filter.type = 'bandpass';
      filter.frequency.value = 1100 + Math.random() * 320;
      filter.Q.value = 2.0;
    } else if (surface === 'sand') {
      filter.type = 'bandpass';
      filter.frequency.value = 620 + Math.random() * 140;
      filter.Q.value = 0.7;
    } else {
      // grass
      filter.type = 'highpass';
      filter.frequency.value = 950 + Math.random() * 260;
      filter.Q.value = 0.6;
    }

    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (surface === 'sand' ? 0.11 : 0.065));

    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now, Math.random() * 1.5, 0.13);
  }

  playCameraClick() {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.055);
    g.gain.setValueAtTime(0.06, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  playChatChime() {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.08);
    g.gain.setValueAtTime(0.04, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }
}
