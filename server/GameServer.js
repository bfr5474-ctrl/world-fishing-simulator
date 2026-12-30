import crypto from 'crypto';
import {
  TICK_RATE,
  TICK_DT,
  DEFAULT_WORLD_TIME,
  GAME_HOURS_PER_REAL_SECOND,
  WEATHER_TYPES,
  WEATHER_META,
  CAMERA_MODES,
  MAX_DT
} from '../shared/constants.js';
import { SPAWN_POINTS, getSurfaceInfo, stepPlayerKinematics, resolveWorldCollisions } from '../shared/worldData.js';
import { sanitizeAppearance, sanitizeDisplayName } from '../shared/characterOptions.js';
import { MSG } from '../shared/protocol.js';
import { PersistenceStore } from './PersistenceStore.js';
import { ChatService } from './ChatService.js';

export class GameServer {
  constructor() {
    this.players = new Map(); // playerId -> PlayerSession
    this.store = new PersistenceStore();
    this.chat = new ChatService(this);

    this.worldTime = DEFAULT_WORLD_TIME;
    this.weather = 'clear';
    this.weatherChangeAt = Date.now() + 240_000; // Rotate weather every ~4 minutes
    this.timeFrozen = false;

    this.tickCount = 0;
    this.startedAt = Date.now();
    this._loop = null;
    this._lastTickMs = Date.now();
  }

  start() {
    if (this._loop) return;
    this._lastTickMs = Date.now();
    this._loop = setInterval(() => this._tick(), Math.round(1000 / TICK_RATE));
    console.log(`[GameServer] Authoritative loop running at ${TICK_RATE} Hz`);
  }

  stop() {
    if (this._loop) {
      clearInterval(this._loop);
      this._loop = null;
    }
    this.store.flushNow();
  }

  getHealth() {
    return {
      status: 'online',
      phase: 1,
      onlinePlayers: this.players.size,
      tickRate: TICK_RATE,
      worldTime: Number(this.worldTime.toFixed(3)),
      weather: this.weather,
      weatherLabel: WEATHER_META[this.weather].label,
      uptimeSec: Math.floor((Date.now() - this.startedAt) / 1000)
    };
  }

  send(ws, type, payload = {}) {
    if (ws && ws.readyState === 1) {
      ws.send(JSON.stringify({ t: type, d: payload }));
    }
  }

  broadcast(type, payload = {}, excludeId = null) {
    const raw = JSON.stringify({ t: type, d: payload });
    for (const player of this.players.values()) {
      if (excludeId && player.id === excludeId) continue;
      if (player.ws.readyState === 1) {
        player.ws.send(raw);
      }
    }
  }

  setWorldTime(hour, actor = 'Server') {
    this.worldTime = ((hour % 24) + 24) % 24;
    this.broadcast(MSG.S_WORLD_EVENT, {
      worldTime: this.worldTime,
      weather: this.weather,
      reason: `${actor} set time to ${this._formatHour(this.worldTime)}`
    });
    this.broadcast(MSG.S_CHAT, {
      channel: 'system',
      sender: 'World',
      text: `${actor} shifted the sky to ${this._formatHour(this.worldTime)}.`,
      ts: Date.now()
    });
  }

  setWeather(weather, actor = 'Server') {
    if (!WEATHER_TYPES.includes(weather)) return;
    this.weather = weather;
    this.weatherChangeAt = Date.now() + 240_000;
    this.broadcast(MSG.S_WORLD_EVENT, {
      worldTime: this.worldTime,
      weather: this.weather,
      reason: `${actor} changed weather to ${WEATHER_META[weather].label}`
    });
    this.broadcast(MSG.S_CHAT, {
      channel: 'system',
      sender: 'Weather',
      text: `Forecast update: ${WEATHER_META[weather].label}.`,
      ts: Date.now()
    });
  }

  _formatHour(h) {
    const hh = Math.floor(h) % 24;
    const mm = Math.floor((h - Math.floor(h)) * 60);
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }

  handleConnection(ws) {
    let playerId = null;

    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        this.send(ws, MSG.S_ERROR, { message: 'Malformed packet.' });
        return;
      }

      const type = msg?.t;
      const data = msg?.d || {};

      if (type === MSG.C_PING) {
        this.send(ws, MSG.S_PONG, { clientTs: data.clientTs, serverTs: Date.now() });
        if (playerId && this.players.has(playerId) && Number.isFinite(data.rtt)) {
          this.players.get(playerId).ping = Math.max(0, Math.min(999, Math.round(data.rtt)));
        }
        return;
      }

      if (type === MSG.C_JOIN) {
        if (playerId) return;
        playerId = this._joinPlayer(ws, data);
        return;
      }

      if (!playerId || !this.players.has(playerId)) {
        this.send(ws, MSG.S_ERROR, { message: 'Not joined to session.' });
        return;
      }

      const player = this.players.get(playerId);

      switch (type) {
        case MSG.C_INPUT:
          this._queueInput(player, data);
          break;
        case MSG.C_UPDATE_APPEARANCE:
          this._updateAppearance(player, data);
          break;
        case MSG.C_CAMERA_MODE:
          player.cameraMode = data.mode === CAMERA_MODES.FIRST_PERSON ? CAMERA_MODES.FIRST_PERSON : CAMERA_MODES.THIRD_PERSON;
          break;
        case MSG.C_CHAT:
          this.chat.handleMessage(player, data.text);
          break;
        case MSG.C_WORLD_CMD:
          if (Number.isFinite(data.worldTime)) this.setWorldTime(data.worldTime, player.name);
          if (data.weather && WEATHER_TYPES.includes(data.weather)) this.setWeather(data.weather, player.name);
          break;
        default:
          break;
      }
    });

    ws.on('close', () => {
      if (playerId) {
        this._removePlayer(playerId);
      }
    });

    ws.on('error', () => {
      if (playerId) {
        this._removePlayer(playerId);
      }
    });
  }

  _joinPlayer(ws, data) {
    const id = `p_${crypto.randomBytes(5).toString('hex')}`;
    const rawProfileId = typeof data.profileId === 'string' && /^[a-zA-Z0-9_\-]{6,48}$/.test(data.profileId)
      ? data.profileId
      : `prof_${crypto.randomBytes(8).toString('hex')}`;

    const existing = this.store.getProfile(rawProfileId);
    const cleanedName = sanitizeDisplayName(data.name) || existing?.name || `Angler ${Math.floor(100 + Math.random() * 900)}`;
    const appearance = sanitizeAppearance(data.appearance || existing?.appearance);

    // Pick a spawn point (or safe persisted spot within harbour/world)
    const spawnIdx = this.players.size % SPAWN_POINTS.length;
    const sp = SPAWN_POINTS[spawnIdx];
    let sx = sp.x;
    let sz = sp.z;
    let syaw = sp.yaw;

    if (
      existing?.lastPos &&
      Number.isFinite(existing.lastPos.x) &&
      Number.isFinite(existing.lastPos.z) &&
      !data.forceSpawn
    ) {
      const safe = resolveWorldCollisions(existing.lastPos.x, existing.lastPos.z);
      const surf = getSurfaceInfo(safe.x, safe.z);
      if (surf.isOnDeck || surf.groundY >= surf.waterY - 0.5) {
        sx = safe.x;
        sz = safe.z;
        syaw = Number.isFinite(existing.lastPos.yaw) ? existing.lastPos.yaw : sp.yaw;
      }
    }

    const startSurf = getSurfaceInfo(sx, sz);

    const player = {
      id,
      profileId: rawProfileId,
      ws,
      name: cleanedName,
      appearance,
      cameraMode: data.cameraMode === CAMERA_MODES.FIRST_PERSON ? CAMERA_MODES.FIRST_PERSON : CAMERA_MODES.THIRD_PERSON,
      ping: 12,
      lastAckSeq: 0,
      inputQueue: [],
      inputBudgetSec: 0, // Anti-cheat time-budget token bucket prevents speed-hack packet flooding
      state: {
        x: sx,
        y: startSurf.groundY,
        z: sz,
        vx: 0,
        vy: 0,
        vz: 0,
        yaw: syaw,
        pitch: -0.06,
        grounded: true,
        crouch: false,
        anim: 'idle',
        speed: 0,
        surface: startSurf.surfaceType,
        zone: startSurf.zoneName
      },
      joinedAt: Date.now()
    };

    this.players.set(id, player);

    this.store.saveProfile(rawProfileId, {
      name: player.name,
      appearance: player.appearance,
      lastPos: { x: player.state.x, z: player.state.z, yaw: player.state.yaw }
    });

    const roster = [...this.players.values()].map((p) => this._serializePlayerMeta(p));

    this.send(ws, MSG.S_WELCOME, {
      playerId: id,
      profileId: rawProfileId,
      worldTime: this.worldTime,
      weather: this.weather,
      tickRate: TICK_RATE,
      self: this._serializePlayerFull(player),
      players: roster
    });

    this.broadcast(MSG.S_PLAYER_JOIN, this._serializePlayerFull(player), id);
    this.broadcast(MSG.S_CHAT, {
      channel: 'system',
      sender: 'Harbour',
      text: `${player.name} arrived at ${player.state.zone}.`,
      ts: Date.now()
    });

    console.log(`[GameServer] + ${player.name} (${id}) joined [${this.players.size} online]`);
    return id;
  }

  _updateAppearance(player, data) {
    const cleanedName = sanitizeDisplayName(data.name);
    if (cleanedName) player.name = cleanedName;
    if (data.appearance) {
      player.appearance = sanitizeAppearance(data.appearance);
    }
    this.store.saveProfile(player.profileId, {
      name: player.name,
      appearance: player.appearance
    });
    this.broadcast(MSG.S_PLAYER_UPDATED, this._serializePlayerMeta(player));
  }

  _removePlayer(playerId) {
    const player = this.players.get(playerId);
    if (!player) return;
    this.store.saveProfile(player.profileId, {
      name: player.name,
      appearance: player.appearance,
      lastPos: { x: player.state.x, z: player.state.z, yaw: player.state.yaw }
    });
    this.chat.clearPlayer(playerId);
    this.players.delete(playerId);
    this.broadcast(MSG.S_PLAYER_LEAVE, { id: playerId, name: player.name });
    this.broadcast(MSG.S_CHAT, {
      channel: 'system',
      sender: 'Harbour',
      text: `${player.name} departed.`,
      ts: Date.now()
    });
    console.log(`[GameServer] - ${player.name} (${playerId}) left [${this.players.size} online]`);
  }

  _queueInput(player, data) {
    if (player.inputQueue.length > 24) {
      // Anti-flood protection: drop excess queued inputs
      return;
    }
    const seq = Number.isInteger(data.seq) ? data.seq : player.lastAckSeq + 1;
    const dt = Math.min(MAX_DT, Math.max(0.005, Number(data.dt) || TICK_DT));
    player.inputQueue.push({
      seq,
      moveX: Number(data.moveX) || 0,
      moveZ: Number(data.moveZ) || 0,
      yaw: Number.isFinite(data.yaw) ? data.yaw : player.state.yaw,
      pitch: Number.isFinite(data.pitch) ? data.pitch : player.state.pitch,
      sprint: Boolean(data.sprint),
      crouch: Boolean(data.crouch),
      jump: Boolean(data.jump),
      dt
    });
  }

  _tick() {
    const now = Date.now();
    const realDt = Math.min(0.15, Math.max(0.001, (now - this._lastTickMs) / 1000));
    this._lastTickMs = now;
    this.tickCount++;

    // Advance authoritative world time
    if (!this.timeFrozen) {
      this.worldTime = (this.worldTime + realDt * GAME_HOURS_PER_REAL_SECOND) % 24;
    }

    // Dynamic weather rotation
    if (now >= this.weatherChangeAt) {
      const candidates = WEATHER_TYPES.filter((w) => w !== this.weather);
      const next = candidates[Math.floor(Math.random() * candidates.length)];
      this.setWeather(next, 'Forecast');
    }

    // Process every player's validated input queue with anti-cheat simulation time budget
    for (const player of this.players.values()) {
      player.inputBudgetSec = Math.min(0.25, player.inputBudgetSec + realDt * 1.15);

      if (player.inputQueue.length > 0) {
        while (player.inputQueue.length > 0) {
          const inp = player.inputQueue[0];
          if (player.inputBudgetSec < inp.dt * 0.6) {
            // Client sent inputs faster than real wall-clock time (speedhack guard)
            break;
          }
          player.inputQueue.shift();
          player.inputBudgetSec = Math.max(0, player.inputBudgetSec - inp.dt);
          stepPlayerKinematics(player.state, inp, inp.dt);
          if (inp.seq > player.lastAckSeq) {
            player.lastAckSeq = inp.seq;
          }
        }
      } else {
        // Keep gravity / velocity settling when idle between packets
        stepPlayerKinematics(
          player.state,
          {
            moveX: 0,
            moveZ: 0,
            yaw: player.state.yaw,
            pitch: player.state.pitch,
            sprint: false,
            crouch: player.state.crouch,
            jump: false
          },
          realDt
        );
      }

      // Periodically persist position every ~10s
      if (this.tickCount % 200 === 0) {
        this.store.saveProfile(player.profileId, {
          name: player.name,
          appearance: player.appearance,
          lastPos: { x: player.state.x, z: player.state.z, yaw: player.state.yaw }
        });
      }
    }

    // Broadcast authoritative snapshot
    if (this.players.size > 0) {
      const snapshot = {
        tick: this.tickCount,
        ts: now,
        worldTime: Number(this.worldTime.toFixed(4)),
        weather: this.weather,
        players: [...this.players.values()].map((p) => ({
          id: p.id,
          x: Number(p.state.x.toFixed(3)),
          y: Number(p.state.y.toFixed(3)),
          z: Number(p.state.z.toFixed(3)),
          vx: Number(p.state.vx.toFixed(2)),
          vy: Number(p.state.vy.toFixed(2)),
          vz: Number(p.state.vz.toFixed(2)),
          yaw: Number(p.state.yaw.toFixed(4)),
          pitch: Number(p.state.pitch.toFixed(4)),
          g: p.state.grounded ? 1 : 0,
          c: p.state.crouch ? 1 : 0,
          a: p.state.anim,
          zName: p.state.zone,
          p: p.ping,
          ack: p.lastAckSeq,
          cm: p.cameraMode
        }))
      };
      this.broadcast(MSG.S_STATE, snapshot);
    }
  }

  _serializePlayerMeta(player) {
    return {
      id: player.id,
      name: player.name,
      appearance: player.appearance,
      cameraMode: player.cameraMode,
      zone: player.state.zone,
      ping: player.ping
    };
  }

  _serializePlayerFull(player) {
    return {
      ...this._serializePlayerMeta(player),
      state: { ...player.state },
      lastAckSeq: player.lastAckSeq
    };
  }
}
