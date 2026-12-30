import http from 'http';
import path from 'path';
import fs from 'fs';
import express from 'express';
import { WebSocketServer } from 'ws';
import { fileURLToPath } from 'url';
import { GameServer } from './GameServer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../dist');
const PORT = Number(process.env.PORT) || 3000;

const app = express();
app.use(express.json());

const gameServer = new GameServer();

app.get('/api/health', (_req, res) => {
  res.json(gameServer.getHealth());
});

if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => {
    res.status(200).send(
      '<h1>World Fishing Simulator Server Online</h1><p>Run <code>npm run build</code> to compile the 3D client, then refresh.</p>'
    );
  });
}

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  gameServer.handleConnection(ws);
});

gameServer.start();

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[HTTP/WS] World Fishing Simulator server listening on http://localhost:${PORT}`);
});

function shutdown() {
  console.log('\n[Server] Graceful shutdown...');
  gameServer.stop();
  wss.close(() => {
    server.close(() => process.exit(0));
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
