import {
  SKIN_TONES,
  HAIR_COLORS,
  HAIR_STYLES,
  JACKET_COLORS,
  PANTS_COLORS,
  BOOT_COLORS,
  HAT_STYLES,
  BODY_BUILDS,
  DEFAULT_APPEARANCE,
  getColorHex
} from '@shared/characterOptions.js';
import { WEATHER_META } from '@shared/constants.js';
import { CompassBar } from './CompassBar.js';

function el(id) {
  return document.getElementById(id);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export class UIManager {
  constructor(callbacks) {
    this.cb = callbacks;
    this.appearance = { ...DEFAULT_APPEARANCE };
    this.displayName = '';
    this.compass = new CompassBar(el('compass-tape'));

    this._initCharacterControls();
    this._bindEvents();
  }

  _initCharacterControls() {
    this._buildSwatches('opt-skin', SKIN_TONES, 'skinTone');
    this._buildSwatches('opt-hair-color', HAIR_COLORS, 'hairColor');
    this._buildSwatches('opt-jacket', JACKET_COLORS, 'jacketColor');
    this._buildSwatches('opt-pants', PANTS_COLORS, 'pantsColor');
    this._buildSwatches('opt-boots', BOOT_COLORS, 'bootColor');

    this._buildSegmented('opt-build', BODY_BUILDS, 'build');
    this._buildSegmented('opt-hair-style', HAIR_STYLES, 'hairStyle');
    this._buildSegmented('opt-hat', HAT_STYLES, 'hatStyle');
  }

  _buildSwatches(containerId, items, key) {
    const box = el(containerId);
    if (!box) return;
    box.innerHTML = '';
    for (const item of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'swatch-btn';
      btn.title = item.label;
      btn.style.backgroundColor = item.hex;
      btn.dataset.val = item.id;
      btn.addEventListener('click', () => {
        this.appearance[key] = item.id;
        this._syncCreatorUI();
        this.cb.onAppearanceChange({ ...this.appearance });
      });
      box.appendChild(btn);
    }
  }

  _buildSegmented(containerId, items, key) {
    const box = el(containerId);
    if (!box) return;
    box.innerHTML = '';
    for (const item of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'seg-btn';
      btn.textContent = item.label;
      btn.dataset.val = item.id;
      btn.addEventListener('click', () => {
        this.appearance[key] = item.id;
        this._syncCreatorUI();
        this.cb.onAppearanceChange({ ...this.appearance });
      });
      box.appendChild(btn);
    }
  }

  _syncCreatorUI() {
    el('input-display-name').value = this.displayName;
    const map = {
      'opt-skin': 'skinTone',
      'opt-hair-color': 'hairColor',
      'opt-jacket': 'jacketColor',
      'opt-pants': 'pantsColor',
      'opt-boots': 'bootColor',
      'opt-build': 'build',
      'opt-hair-style': 'hairStyle',
      'opt-hat': 'hatStyle'
    };
    for (const [id, key] of Object.entries(map)) {
      const nodes = el(id)?.querySelectorAll('button');
      nodes?.forEach((b) => b.classList.toggle('active', b.dataset.val === this.appearance[key]));
    }
  }

  setProfile(name, appearance) {
    this.displayName = name || '';
    this.appearance = { ...DEFAULT_APPEARANCE, ...(appearance || {}) };
    this._syncCreatorUI();
  }

  _bindEvents() {
    // Menu buttons
    el('btn-play').addEventListener('click', () => this.cb.onQuickPlay());
    el('btn-open-creator').addEventListener('click', () => this.cb.onOpenCreator());

    // Creator buttons
    el('btn-creator-back').addEventListener('click', () => this.cb.onCreatorBack());
    el('input-display-name').addEventListener('input', (e) => {
      this.displayName = e.target.value;
    });
    el('input-display-name').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        el('btn-creator-join').click();
      }
    });
    el('btn-creator-random').addEventListener('click', () => {
      const pick = (arr) => arr[Math.floor(Math.random() * arr.length)].id;
      this.appearance = {
        skinTone: pick(SKIN_TONES),
        hairColor: pick(HAIR_COLORS),
        hairStyle: pick(HAIR_STYLES),
        jacketColor: pick(JACKET_COLORS),
        pantsColor: pick(PANTS_COLORS),
        bootColor: pick(BOOT_COLORS),
        hatStyle: pick(HAT_STYLES),
        build: pick(BODY_BUILDS)
      };
      this._syncCreatorUI();
      this.cb.onAppearanceChange({ ...this.appearance });
    });
    el('btn-creator-join').addEventListener('click', () => {
      const name = el('input-display-name').value.trim();
      this.displayName = name;
      this.cb.onJoinWorld(name, { ...this.appearance });
    });

    // Chat submission
    el('chat-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = el('chat-input');
      const text = input.value.trim();
      if (text) {
        this.cb.onSendChat(text);
        input.value = '';
      }
      input.blur();
      this.cb.onChatBlur();
    });

    el('chat-input').addEventListener('focus', () => this.cb.onChatFocus());
    el('chat-input').addEventListener('blur', () => this.cb.onChatBlur());

    // Roster
    el('btn-roster-close').addEventListener('click', () => this.toggleRoster(false));

    // Pause / Settings
    el('btn-resume').addEventListener('click', () => this.cb.onClosePause());
    el('btn-resume-primary').addEventListener('click', () => this.cb.onClosePause());
    el('btn-cam-fp').addEventListener('click', () => this.cb.onSetCamera('first'));
    el('btn-cam-tp').addEventListener('click', () => this.cb.onSetCamera('third'));
    el('btn-edit-char').addEventListener('click', () => this.cb.onEditCharacter());
    el('btn-disconnect').addEventListener('click', () => this.cb.onDisconnect());
    el('btn-reconnect').addEventListener('click', () => this.cb.onReconnect());

    // Quality buttons
    document.querySelectorAll('[data-quality]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-quality]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.cb.onQualityChange(btn.dataset.quality);
      });
    });

    // Volume & Sensitivity
    el('slider-volume').addEventListener('input', (e) => {
      this.cb.onVolumeChange(Number(e.target.value) / 100);
    });
    el('btn-mute').addEventListener('click', (e) => {
      const muted = this.cb.onToggleMute();
      e.target.textContent = muted ? 'Unmute' : 'Mute';
    });
    el('slider-sens').addEventListener('input', (e) => {
      this.cb.onSensitivityChange(Number(e.target.value) / 100);
    });

    // World preview server-synced buttons
    document.querySelectorAll('[data-time]').forEach((btn) => {
      btn.addEventListener('click', () => this.cb.onWorldTimeCmd(Number(btn.dataset.time)));
    });
    document.querySelectorAll('[data-weather]').forEach((btn) => {
      btn.addEventListener('click', () => this.cb.onWeatherCmd(btn.dataset.weather));
    });
  }

  setScreen(screen) {
    el('screen-menu').classList.toggle('hidden', screen !== 'menu');
    el('screen-creator').classList.toggle('hidden', screen !== 'creator');
    el('hud').classList.toggle('hidden', screen !== 'playing');
    if (screen !== 'playing') {
      this.togglePause(false);
      this.toggleRoster(false);
    }
    if (screen === 'creator') {
      this._syncCreatorUI();
    }
  }

  updateServerHealth(health) {
    const dot = el('menu-status-dot');
    const txt = el('menu-status-text');
    if (!health) {
      dot.className = 'status-dot offline';
      txt.textContent = 'Server offline — unable to connect';
      return;
    }
    dot.className = 'status-dot online';
    const label = health.onlinePlayers === 1 ? 'angler' : 'anglers';
    txt.textContent = `Server Online · ${health.onlinePlayers} ${label} · ${health.tickRate} Hz · ${health.weatherLabel}`;
  }

  setConnectingState(connecting, errorMessage = '') {
    const playBtn = el('btn-play');
    const joinBtn = el('btn-creator-join');
    if (playBtn) {
      playBtn.disabled = connecting;
      playBtn.textContent = connecting ? 'Connecting…' : 'Enter Harbour';
    }
    if (joinBtn) {
      joinBtn.disabled = connecting;
      joinBtn.textContent = connecting ? 'Connecting…' : 'Join Online World';
    }
    if (errorMessage) {
      const dot = el('menu-status-dot');
      const txt = el('menu-status-text');
      if (dot) dot.className = 'status-dot offline';
      if (txt) txt.textContent = errorMessage;
    }
  }

  updateHUD({ zone, x, z, yaw, worldTime, weather, onlineCount, ping, cameraMode, pointerLocked }) {
    el('hud-zone').textContent = zone;
    el('hud-coords').textContent = `${Math.round(x)}, ${Math.round(z)}`;

    const hh = Math.floor(worldTime) % 24;
    const mm = Math.floor((worldTime - Math.floor(worldTime)) * 60);
    el('hud-clock').textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    el('hud-weather').textContent = WEATHER_META[weather]?.label || 'Clear';
    el('hud-online').textContent = String(onlineCount);
    el('hud-ping').textContent = `${ping} ms`;
    el('hud-cam-label').textContent = cameraMode === 'first' ? 'FP' : 'TP';

    el('crosshair').classList.toggle('hidden', cameraMode !== 'first');
    el('lock-hint').classList.toggle('hidden', pointerLocked);
    el('btn-cam-fp').classList.toggle('active', cameraMode === 'first');
    el('btn-cam-tp').classList.toggle('active', cameraMode === 'third');

    this.compass.update(yaw, x, z);
  }

  updateBuildingPrompt(building) {
    const box = el('building-prompt');
    if (!building) {
      box.classList.add('hidden');
      return;
    }
    el('bp-category').textContent = building.category;
    el('bp-phase').textContent = `Opens Phase ${building.phase}`;
    el('bp-name').textContent = building.name;
    el('bp-desc').textContent = building.description;
    box.classList.remove('hidden');
  }

  addChatMessage(msg) {
    const list = el('chat-messages');
    const div = document.createElement('div');
    div.className = `chat-msg ${msg.channel === 'system' ? 'system' : ''}`;
    if (msg.channel === 'system') {
      div.textContent = `[${msg.sender}] ${msg.text}`;
    } else {
      div.innerHTML = `<span class="sender">${escapeHtml(msg.sender)}:</span>${escapeHtml(msg.text)}`;
    }
    list.appendChild(div);
    while (list.children.length > 48) {
      list.removeChild(list.firstChild);
    }
    list.scrollTop = list.scrollHeight;
  }

  focusChatInput() {
    el('chat-input').focus();
  }

  isChatFocused() {
    return document.activeElement === el('chat-input');
  }

  toggleRoster(show) {
    el('modal-roster').classList.toggle('hidden', !show);
  }

  isRosterOpen() {
    return !el('modal-roster').classList.contains('hidden');
  }

  updateRoster(selfMeta, selfPos, remoteArray) {
    const total = 1 + remoteArray.length;
    el('roster-count').textContent = String(total);
    const list = el('roster-list');
    const rows = [
      {
        name: `${selfMeta.name} (You)`,
        zone: selfMeta.zone,
        color: getColorHex(JACKET_COLORS, selfMeta.appearance?.jacketColor),
        ping: selfMeta.ping,
        dist: '—'
      },
      ...remoteArray.map((r) => ({
        name: r.name,
        zone: r.zone,
        color: getColorHex(JACKET_COLORS, r.appearance?.jacketColor),
        ping: r.ping,
        dist: `${Math.round(Math.hypot(r.pos.x - selfPos.x, r.pos.z - selfPos.z))} m`
      }))
    ];

    list.innerHTML = rows
      .map(
        (r) => `
      <div class="roster-item">
        <div class="roster-left">
          <span class="roster-swatch" style="background:${r.color}"></span>
          <div>
            <div><strong>${escapeHtml(r.name)}</strong></div>
            <div class="roster-zone">${escapeHtml(r.zone || 'Harbour')}</div>
          </div>
        </div>
        <div class="roster-right">${r.dist} · ${r.ping} ms</div>
      </div>`
      )
      .join('');
  }

  togglePause(show) {
    el('modal-pause').classList.toggle('hidden', !show);
  }

  isPauseOpen() {
    return !el('modal-pause').classList.contains('hidden');
  }

  showDisconnected(show) {
    el('modal-disconnected').classList.toggle('hidden', !show);
  }
}
