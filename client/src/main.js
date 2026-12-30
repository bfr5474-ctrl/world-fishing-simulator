import * as THREE from 'three';
import { DEFAULT_WORLD_TIME, WEATHER_META } from '@shared/constants.js';
import { DEFAULT_APPEARANCE, sanitizeAppearance } from '@shared/characterOptions.js';
import { getNearbyBuilding, TOWN_QUAY_HEIGHT } from '@shared/worldData.js';
import { MSG } from '@shared/protocol.js';

import { EngineRenderer } from './engine/Renderer.js';
import { TextureFactory } from './engine/TextureFactory.js';
import { AudioEngine } from './engine/AudioEngine.js';
import { SkySystem } from './world/SkySystem.js';
import { WaterSystem } from './world/WaterSystem.js';
import { TerrainBuilder } from './world/TerrainBuilder.js';
import { TownBuilder } from './world/TownBuilder.js';
import { NatureBuilder } from './world/NatureBuilder.js';
import { WeatherSystem } from './world/WeatherSystem.js';
import { CharacterRig } from './player/CharacterRig.js';
import { FirstPersonRig } from './player/FirstPersonRig.js';
import { CameraRig } from './player/CameraRig.js';
import { LocalPlayer } from './player/LocalPlayer.js';
import { RemotePlayers } from './player/RemotePlayers.js';
import { NetworkClient } from './net/NetworkClient.js';
import { UIManager } from './ui/UIManager.js';

const STORAGE_KEY = 'wfs_profile_v1';

class WorldFishingApp {
  constructor() {
    this.mode = 'menu'; // 'menu' | 'creator' | 'playing'
    this.worldTime = DEFAULT_WORLD_TIME;
    this.weather = 'clear';
    this.timeSec = 0;
    this.lastFrame = performance.now();

    // Load saved local profile metadata (authoritative server still validates & persists!)
    this.profile = this._loadLocalProfile();

    // Turntable drag state for Character Creator
    this._creatorYaw = 0.25;
    this._creatorDist = 3.1;
    this._dragging = false;
    this._lastPtrX = 0;
    this._lastPtrY = 0;

    this._initSystems();
    this._bindInputs();
    this._bindNetworkEvents();
    this._startHealthPolling();

    this.ui.setProfile(this.profile.name, this.profile.appearance);
    this.ui.setScreen('menu');

    // Start frame loop
    requestAnimationFrame((t) => this._loop(t));
  }

  _loadLocalProfile() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          profileId: parsed.profileId || this._genProfileId(),
          name: parsed.name || 'Angler',
          appearance: sanitizeAppearance(parsed.appearance)
        };
      }
    } catch {
      // ignore storage errors
    }
    return {
      profileId: this._genProfileId(),
      name: '',
      appearance: { ...DEFAULT_APPEARANCE }
    };
  }

  _saveLocalProfile() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.profile));
    } catch {
      // ignore
    }
  }

  _genProfileId() {
    return `prof_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
  }

  _initSystems() {
    this.canvas = document.getElementById('game-canvas');
    this.engine = new EngineRenderer(this.canvas);
    this.textures = new TextureFactory();
    this.audio = new AudioEngine();
    this.network = new NetworkClient();

    // Build open world
    this.sky = new SkySystem(this.engine.scene);
    this.terrain = new TerrainBuilder(this.engine.scene, this.textures);
    this.terrain.build();

    this.water = new WaterSystem(this.engine.scene);
    this.town = new TownBuilder(this.engine.scene, this.textures);
    this.town.build();

    this.nature = new NatureBuilder(this.engine.scene, this.textures);
    this.nature.build();

    this.weatherSys = new WeatherSystem(this.engine.scene);

    // Player & remote multiplayer entities
    this.localRig = new CharacterRig(this.profile.appearance);
    this.localRig.root.position.set(0, TOWN_QUAY_HEIGHT, 26);
    this.engine.scene.add(this.localRig.root);

    this.fpRig = new FirstPersonRig(this.engine.camera);
    this.fpRig.applyAppearance(this.profile.appearance);
    this.engine.scene.add(this.engine.camera); // Needed so attached FP viewmodel renders!

    this.cameraRig = new CameraRig(this.engine.camera);
    this.localPlayer = new LocalPlayer(this.network, this.cameraRig, this.localRig, this.fpRig, this.audio);
    this.remotePlayers = new RemotePlayers(this.engine.scene);

    // UI manager
    this.ui = new UIManager({
      onQuickPlay: () => {
        this.audio.unlock();
        if (!this.profile.name) {
          this.profile.name = `Angler ${Math.floor(100 + Math.random() * 899)}`;
        }
        this._joinMultiplayer(this.profile.name, this.profile.appearance);
      },
      onOpenCreator: () => {
        this.audio.unlock();
        this._enterCreator();
      },
      onCreatorBack: () => {
        if (this.network.joined) {
          this.mode = 'playing';
          this.localPlayer.uiBlocked = false;
          this.ui.setScreen('playing');
        } else {
          this.mode = 'menu';
          this.ui.setScreen('menu');
        }
      },
      onAppearanceChange: (app) => {
        this.profile.appearance = sanitizeAppearance(app);
        this.localRig.applyAppearance(this.profile.appearance);
        this.fpRig.applyAppearance(this.profile.appearance);
      },
      onJoinWorld: (name, app) => {
        this.audio.unlock();
        const finalName = name || `Angler ${Math.floor(100 + Math.random() * 899)}`;
        this.profile.name = finalName;
        this.profile.appearance = sanitizeAppearance(app);
        this._saveLocalProfile();

        if (this.network.joined) {
          this.network.send(MSG.C_UPDATE_APPEARANCE, {
            name: finalName,
            appearance: this.profile.appearance
          });
          this.mode = 'playing';
          this.localPlayer.uiBlocked = false;
          this.ui.setScreen('playing');
        } else {
          this._joinMultiplayer(finalName, this.profile.appearance);
        }
      },
      onSendChat: (text) => {
        this.network.send(MSG.C_CHAT, { text });
      },
      onChatFocus: () => {
        this.localPlayer.uiBlocked = true;
        this.localPlayer.clearKeys();
        if (document.pointerLockElement === this.canvas) {
          document.exitPointerLock();
        }
      },
      onChatBlur: () => {
        if (this.mode === 'playing' && !this.ui.isPauseOpen() && !this.ui.isRosterOpen()) {
          this.localPlayer.uiBlocked = false;
        }
      },
      onClosePause: () => this._setPause(false),
      onSetCamera: (camMode) => {
        this.cameraRig.setMode(camMode);
        this.audio.playCameraClick();
        this.network.send(MSG.C_CAMERA_MODE, { mode: camMode });
      },
      onQualityChange: (level) => this.engine.setQuality(level),
      onVolumeChange: (v) => this.audio.setVolume(v),
      onToggleMute: () => {
        this.audio.setMuted(!this.audio.muted);
        return this.audio.muted;
      },
      onSensitivityChange: (mult) => {
        this.cameraRig.sensitivity = 0.0024 * mult;
      },
      onWorldTimeCmd: (hour) => this.network.send(MSG.C_WORLD_CMD, { worldTime: hour }),
      onWeatherCmd: (weather) => this.network.send(MSG.C_WORLD_CMD, { weather }),
      onEditCharacter: () => {
        this._setPause(false);
        this._enterCreator();
      },
      onDisconnect: () => {
        this.network.disconnect();
        this.remotePlayers.clear();
        this.localPlayer.enabled = false;
        this.mode = 'menu';
        this.ui.showDisconnected(false);
        this.ui.setScreen('menu');
        if (document.pointerLockElement === this.canvas) document.exitPointerLock();
      },
      onReconnect: () => {
        this.ui.showDisconnected(false);
        this._joinMultiplayer(this.profile.name, this.profile.appearance);
      }
    });
  }

  _enterCreator() {
    this.mode = 'creator';
    this.localPlayer.uiBlocked = true;
    this.localPlayer.clearKeys();
    this.localRig.root.visible = true;
    this.fpRig.setVisible(false);
    this.ui.setScreen('creator');
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  }

  _joinMultiplayer(name, appearance) {
    this.profile.name = name;
    this.profile.appearance = sanitizeAppearance(appearance);
    this._saveLocalProfile();
    this.localRig.applyAppearance(this.profile.appearance);
    this.fpRig.applyAppearance(this.profile.appearance);

    this.ui.setConnectingState(true);
    clearTimeout(this._connectTimer);
    this._connectTimer = setTimeout(() => {
      if (!this.network.joined) {
        this.ui.setConnectingState(false, 'Connection timed out — ensure the multiplayer server is reachable.');
      }
    }, 6000);

    this.network.connectAndJoin({
      profileId: this.profile.profileId,
      name: this.profile.name,
      appearance: this.profile.appearance,
      cameraMode: this.cameraRig.mode
    });
  }

  _setPause(open) {
    this.ui.togglePause(open);
    this.localPlayer.uiBlocked = open || this.ui.isRosterOpen();
    this.localPlayer.clearKeys();
    if (open && document.pointerLockElement === this.canvas) {
      document.exitPointerLock();
    }
  }

  _bindNetworkEvents() {
    this.network.on(MSG.S_WELCOME, (d) => {
      clearTimeout(this._connectTimer);
      this.ui.setConnectingState(false);
      this.profile.profileId = d.profileId;
      this.profile.name = d.self.name;
      this.profile.appearance = sanitizeAppearance(d.self.appearance);
      this._saveLocalProfile();

      this.worldTime = d.worldTime;
      this.weather = d.weather;

      this.remotePlayers.clear();
      for (const p of d.players) {
        if (p.id !== d.playerId) {
          this.remotePlayers.addOrUpdateMeta(p);
        }
      }

      this.localRig.applyAppearance(this.profile.appearance);
      this.fpRig.applyAppearance(this.profile.appearance);
      this.localPlayer.initFromWelcome(d.self);
      this.localPlayer.uiBlocked = false;
      this.mode = 'playing';
      this.ui.showDisconnected(false);
      this.ui.setScreen('playing');
      this.ui.addChatMessage({
        channel: 'system',
        sender: 'Cape Haven',
        text: `Connected to authoritative server. Press V to toggle FP/TP camera.`
      });
    });

    this.network.on('error', (err) => {
      clearTimeout(this._connectTimer);
      this.ui.setConnectingState(false, err?.message || 'Unable to connect to multiplayer server.');
    });

    this.network.on(MSG.S_STATE, (snap) => {
      if (Number.isFinite(snap.worldTime)) this.worldTime = snap.worldTime;
      if (snap.weather) this.weather = snap.weather;

      for (const p of snap.players) {
        if (p.id === this.network.playerId) {
          this.localPlayer.reconcile(p);
        } else {
          this.remotePlayers.pushSnapshot(snap.ts, p);
        }
      }
    });

    this.network.on(MSG.S_PLAYER_JOIN, (p) => {
      if (p.id !== this.network.playerId) {
        this.remotePlayers.addOrUpdateMeta(p, p.state);
      }
    });

    this.network.on(MSG.S_PLAYER_UPDATED, (p) => {
      if (p.id !== this.network.playerId) {
        this.remotePlayers.addOrUpdateMeta(p);
      }
    });

    this.network.on(MSG.S_PLAYER_LEAVE, (p) => {
      this.remotePlayers.remove(p.id);
    });

    this.network.on(MSG.S_CHAT, (msg) => {
      this.ui.addChatMessage(msg);
      if (msg.channel !== 'system' && msg.senderId !== this.network.playerId) {
        this.audio.playChatChime();
      }
    });

    this.network.on(MSG.S_WORLD_EVENT, (ev) => {
      if (Number.isFinite(ev.worldTime)) this.worldTime = ev.worldTime;
      if (ev.weather) this.weather = ev.weather;
    });

    this.network.on('disconnected', () => {
      if (this.mode === 'playing') {
        this.localPlayer.uiBlocked = true;
        this.localPlayer.clearKeys();
        this.ui.showDisconnected(true);
        if (document.pointerLockElement === this.canvas) document.exitPointerLock();
      }
    });
  }

  _bindInputs() {
    window.addEventListener('keydown', (e) => {
      if (this.mode === 'menu') {
        if (e.code === 'Enter') {
          e.preventDefault();
          document.getElementById('btn-play')?.click();
        }
        return;
      }
      if (this.mode !== 'playing') return;

      if (e.code === 'Enter') {
        if (!this.ui.isChatFocused() && !this.ui.isPauseOpen()) {
          e.preventDefault();
          this.ui.focusChatInput();
        }
        return;
      }

      if (e.code === 'Escape') {
        if (this.ui.isChatFocused()) {
          document.activeElement.blur();
          return;
        }
        if (this.ui.isRosterOpen()) {
          this.ui.toggleRoster(false);
          this.localPlayer.uiBlocked = false;
          return;
        }
        this._setPause(!this.ui.isPauseOpen());
        return;
      }

      if (this.ui.isChatFocused()) return;

      if (e.code === 'Tab') {
        e.preventDefault();
        const open = !this.ui.isRosterOpen();
        this.ui.toggleRoster(open);
        this.localPlayer.uiBlocked = open || this.ui.isPauseOpen();
        if (open) this.localPlayer.clearKeys();
        return;
      }

      if (e.code === 'KeyV' && !this.ui.isPauseOpen()) {
        const nextMode = this.cameraRig.toggleMode();
        this.audio.playCameraClick();
        this.network.send(MSG.C_CAMERA_MODE, { mode: nextMode });
        return;
      }

      this.localPlayer.handleKeyDown(e.code);
    });

    window.addEventListener('keyup', (e) => {
      this.localPlayer.handleKeyUp(e.code);
    });

    window.addEventListener('blur', () => this.localPlayer.clearKeys());

    // Mouse look: Pointer Lock OR graceful fallback drag-to-look
    this.canvas.addEventListener('mousedown', (e) => {
      this.audio.unlock();
      this._dragging = true;
      this._lastPtrX = e.clientX;
      this._lastPtrY = e.clientY;
      if (this.mode === 'playing' && !this.ui.isPauseOpen() && !this.ui.isRosterOpen() && !this.ui.isChatFocused()) {
        if (document.pointerLockElement !== this.canvas && this.canvas.requestPointerLock) {
          try {
            this.canvas.requestPointerLock();
          } catch {
            // fallback drag look still works seamlessly
          }
        }
      }
    });

    window.addEventListener('mouseup', () => {
      this._dragging = false;
    });

    window.addEventListener('mousemove', (e) => {
      if (this.mode === 'creator' && this._dragging) {
        const dx = e.clientX - this._lastPtrX;
        this._lastPtrX = e.clientX;
        this._creatorYaw += dx * 0.008;
        return;
      }

      if (this.mode !== 'playing' || this.localPlayer.uiBlocked) return;

      let dx = 0;
      let dy = 0;
      if (document.pointerLockElement === this.canvas) {
        dx = e.movementX || 0;
        dy = e.movementY || 0;
      } else if (this._dragging) {
        dx = e.clientX - this._lastPtrX;
        dy = e.clientY - this._lastPtrY;
        this._lastPtrX = e.clientX;
        this._lastPtrY = e.clientY;
      } else {
        return;
      }

      this.cameraRig.applyLookDelta(dx, dy);
      this.fpRig.addLookSway(dx, dy);
    });

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        if (this.mode === 'creator') {
          this._creatorDist = THREE.MathUtils.clamp(this._creatorDist + e.deltaY * 0.0025, 2.2, 4.6);
        } else if (this.mode === 'playing') {
          this.cameraRig.adjustZoom(e.deltaY);
        }
      },
      { passive: true }
    );
  }

  _startHealthPolling() {
    const refresh = async () => {
      if (this.mode !== 'menu') return;
      const health = await this.network.fetchHealth();
      this.ui.updateServerHealth(health);
      if (health && !this.network.joined) {
        this.worldTime = health.worldTime;
        this.weather = health.weather;
      }
    };
    refresh();
    setInterval(refresh, 4000);
  }

  _updateMenuCamera() {
    // Sweeping golden-hour harbour vista orbit behind the Main Menu
    const ang = this.timeSec * 0.085;
    const cx = Math.sin(ang) * 58 + 8;
    const cz = Math.cos(ang) * 44 + 78;
    const cy = 22 + Math.sin(ang * 0.7) * 4.5;
    this.engine.camera.position.set(cx, cy, cz);
    this.engine.camera.lookAt(2, 6, 36);
    this.fpRig.setVisible(false);
    this.localRig.root.visible = false;
  }

  _updateCreatorCamera(dt) {
    // Sunlit dockside character preview turntable
    const px = 0;
    const py = TOWN_QUAY_HEIGHT;
    const pz = 28;
    this.localRig.root.visible = true;
    this.localRig.root.position.set(px, py, pz);
    this.localRig.root.rotation.y = this._creatorYaw + Math.PI;
    this.localRig.updateAnimation(dt, 'idle', 0, 0);

    // Offset lookAt right so angler frames beautifully beside the right drawer
    this.engine.camera.position.set(px + 0.9, py + 1.28, pz + this._creatorDist);
    this.engine.camera.lookAt(px + 0.65, py + 1.05, pz);
    this.fpRig.setVisible(false);
  }

  _loop(now) {
    requestAnimationFrame((t) => this._loop(t));
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrame) / 1000));
    this.lastFrame = now;
    this.timeSec += dt;

    const weatherMeta = WEATHER_META[this.weather] || WEATHER_META.clear;

    if (this.mode === 'menu') {
      this._updateMenuCamera();
    } else if (this.mode === 'creator') {
      this._updateCreatorCamera(dt);
    } else if (this.mode === 'playing') {
      this.localPlayer.update(dt);
      this.remotePlayers.update(dt);

      // Update HUD
      this.ui.updateHUD({
        zone: this.localPlayer.state.zone,
        x: this.localPlayer.state.x,
        z: this.localPlayer.state.z,
        yaw: this.cameraRig.yaw,
        worldTime: this.worldTime,
        weather: this.weather,
        onlineCount: 1 + this.remotePlayers.entities.size,
        ping: this.network.ping,
        cameraMode: this.cameraRig.mode,
        pointerLocked: document.pointerLockElement === this.canvas
      });

      const nearby = getNearbyBuilding(this.localPlayer.state.x, this.localPlayer.state.z);
      this.ui.updateBuildingPrompt(nearby);

      if (this.ui.isRosterOpen()) {
        this.ui.updateRoster(
          {
            name: this.profile.name,
            appearance: this.profile.appearance,
            zone: this.localPlayer.state.zone,
            ping: this.network.ping
          },
          this.localPlayer.state,
          this.remotePlayers.getRosterArray()
        );
      }
    }

    // Update sky, water, town lights, lighthouse beam, bobbing boats, wildlife, weather & audio
    const focus = this.engine.camera.position;
    this.sky.update(this.timeSec, this.worldTime, weatherMeta, focus);
    this.water.update(this.timeSec, this.sky, weatherMeta);
    this.town.update(this.timeSec, this.sky.getDuskLightFactor(), weatherMeta.waveScale);
    this.nature.update(this.timeSec);
    this.weatherSys.update(dt, focus, weatherMeta);

    const distToWater = Math.max(0, 48 - focus.z);
    this.audio.updateAmbience(dt, weatherMeta, distToWater, this.sky.getIsDay());

    this.engine.render();
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__wfsApp = new WorldFishingApp();
});
