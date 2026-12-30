import { MSG } from '@shared/protocol.js';

export class NetworkClient {
  constructor() {
    this.ws = null;
    this.connected = false;
    this.joined = false;
    this.playerId = null;
    this.ping = 0;
    this._pingTimer = null;
    this._handlers = new Map();
    this._pendingJoin = null;
  }

  on(type, fn) {
    if (!this._handlers.has(type)) this._handlers.set(type, new Set());
    this._handlers.get(type).add(fn);
    return () => this._handlers.get(type)?.delete(fn);
  }

  _emit(type, data) {
    const set = this._handlers.get(type);
    if (!set) return;
    for (const fn of set) fn(data);
  }

  async fetchHealth() {
    try {
      const res = await fetch('/api/health', { cache: 'no-store' });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  connectAndJoin(joinPayload) {
    this._pendingJoin = joinPayload;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      if (this.ws.readyState === WebSocket.OPEN && !this.joined) {
        this.send(MSG.C_JOIN, joinPayload);
      }
      return;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;
    this.ws = new WebSocket(url);

    this.ws.addEventListener('open', () => {
      this.connected = true;
      this._emit('connected', {});
      this._startPingLoop();
      if (this._pendingJoin) {
        this.send(MSG.C_JOIN, this._pendingJoin);
      }
    });

    this.ws.addEventListener('message', (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      const { t, d } = msg;
      if (t === MSG.S_PONG && d?.clientTs) {
        this.ping = Math.max(1, Math.round(performance.now() - d.clientTs));
        this._emit('ping', this.ping);
        return;
      }
      if (t === MSG.S_WELCOME) {
        this.joined = true;
        this.playerId = d.playerId;
      }
      this._emit(t, d);
    });

    this.ws.addEventListener('close', () => {
      this.connected = false;
      this.joined = false;
      this._stopPingLoop();
      this._emit('disconnected', {});
    });

    this.ws.addEventListener('error', () => {
      this._emit('error', { message: 'Unable to reach multiplayer server.' });
    });
  }

  send(type, payload = {}) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ t: type, d: payload }));
    }
  }

  _startPingLoop() {
    this._stopPingLoop();
    this._pingTimer = setInterval(() => {
      this.send(MSG.C_PING, { clientTs: performance.now(), rtt: this.ping });
    }, 2000);
  }

  _stopPingLoop() {
    if (this._pingTimer) {
      clearInterval(this._pingTimer);
      this._pingTimer = null;
    }
  }

  disconnect() {
    this._pendingJoin = null;
    this._stopPingLoop();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.connected = false;
    this.joined = false;
    this.playerId = null;
  }
}
