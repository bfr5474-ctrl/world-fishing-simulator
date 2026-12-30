import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../data');
const PROFILES_FILE = path.join(DATA_DIR, 'players.json');

export class PersistenceStore {
  constructor() {
    this.profiles = {};
    this._dirty = false;
    this._saveTimer = null;
    this._load();
  }

  _ensureDir() {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
  }

  _load() {
    try {
      this._ensureDir();
      if (fs.existsSync(PROFILES_FILE)) {
        const raw = fs.readFileSync(PROFILES_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          this.profiles = parsed;
        }
      }
    } catch (err) {
      console.warn('[Persistence] Failed to load profiles, starting fresh:', err.message);
      this.profiles = {};
    }
  }

  getProfile(profileId) {
    return this.profiles[profileId] || null;
  }

  saveProfile(profileId, data) {
    this.profiles[profileId] = {
      ...this.profiles[profileId],
      ...data,
      updatedAt: Date.now()
    };
    this._scheduleFlush();
  }

  _scheduleFlush() {
    this._dirty = true;
    if (this._saveTimer) return;
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      this.flushNow();
    }, 800);
  }

  flushNow() {
    if (!this._dirty) return;
    this._dirty = false;
    try {
      this._ensureDir();
      const tmp = `${PROFILES_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.profiles, null, 2), 'utf8');
      fs.renameSync(tmp, PROFILES_FILE);
    } catch (err) {
      console.error('[Persistence] Atomic save failed:', err.message);
    }
  }
}
