import { CHAT_MAX_LENGTH, WEATHER_TYPES, WEATHER_META } from '../shared/constants.js';
import { MSG } from '../shared/protocol.js';

export class ChatService {
  constructor(gameServer) {
    this.server = gameServer;
    this.rateLimits = new Map(); // playerId -> timestamps[]
  }

  clearPlayer(playerId) {
    this.rateLimits.delete(playerId);
  }

  _checkRate(playerId) {
    const now = Date.now();
    const list = (this.rateLimits.get(playerId) || []).filter((t) => now - t < 4000);
    if (list.length >= 5) {
      return false;
    }
    list.push(now);
    this.rateLimits.set(playerId, list);
    return true;
  }

  handleMessage(player, rawText) {
    if (typeof rawText !== 'string') return;
    const text = rawText.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, CHAT_MAX_LENGTH);
    if (!text) return;

    if (text.startsWith('/')) {
      this._handleCommand(player, text);
      return;
    }

    if (!this._checkRate(player.id)) {
      this.server.send(player.ws, MSG.S_CHAT, {
        channel: 'system',
        sender: 'Server',
        text: 'Please slow down — chat rate limit reached.',
        ts: Date.now()
      });
      return;
    }

    this.server.broadcast(MSG.S_CHAT, {
      channel: 'global',
      senderId: player.id,
      sender: player.name,
      zone: player.state.zone,
      text,
      ts: Date.now()
    });
  }

  _handleCommand(player, cmdLine) {
    const parts = cmdLine.slice(1).split(/\s+/);
    const cmd = (parts[0] || '').toLowerCase();
    const arg = parts[1];

    const reply = (text) => {
      this.server.send(player.ws, MSG.S_CHAT, {
        channel: 'system',
        sender: 'Server',
        text,
        ts: Date.now()
      });
    };

    switch (cmd) {
      case 'help':
        reply('Commands: /players, /pos, /time <0-24>, /weather <clear|partly_cloudy|overcast|rain|fog>');
        break;
      case 'who':
      case 'players': {
        const names = [...this.server.players.values()].map((p) => `${p.name} (${p.state.zone})`);
        reply(`Online (${names.length}): ${names.join(', ')}`);
        break;
      }
      case 'pos':
        reply(
          `Position: X ${player.state.x.toFixed(1)} · Y ${player.state.y.toFixed(1)} · Z ${player.state.z.toFixed(1)} (${player.state.zone})`
        );
        break;
      case 'time': {
        const num = parseFloat(arg);
        if (!Number.isFinite(num) || num < 0 || num > 24) {
          reply('Usage: /time <0-24> (example: /time 18.5 for sunset)');
          return;
        }
        this.server.setWorldTime(num, player.name);
        break;
      }
      case 'weather': {
        const w = (arg || '').toLowerCase();
        if (!WEATHER_TYPES.includes(w)) {
          reply(`Usage: /weather <${WEATHER_TYPES.join('|')}>`);
          return;
        }
        this.server.setWeather(w, player.name);
        break;
      }
      default:
        reply(`Unknown command "/${cmd}". Type /help for available commands.`);
    }
  }
}
