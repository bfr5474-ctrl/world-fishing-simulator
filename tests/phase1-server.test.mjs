import assert from 'assert';
import WebSocket from 'ws';
import { MSG } from '../shared/protocol.js';
import { TOWN_BUILDINGS, resolveWorldCollisions } from '../shared/worldData.js';

const PORT = Number(process.env.TEST_PORT) || 3000;
const BASE_HTTP = `http://127.0.0.1:${PORT}`;
const BASE_WS = `ws://127.0.0.1:${PORT}/ws`;

function waitForMessage(ws, predicate, timeoutMs = 4500) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.off('message', onMsg);
      reject(new Error(`Timed out waiting for message after ${timeoutMs}ms`));
    }, timeoutMs);
    const onMsg = (raw) => {
      const msg = JSON.parse(raw.toString());
      if (predicate(msg)) {
        clearTimeout(timer);
        ws.off('message', onMsg);
        resolve(msg);
      }
    };
    ws.on('message', onMsg);
  });
}

function send(ws, t, d = {}) {
  ws.send(JSON.stringify({ t, d }));
}

function openClient() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(BASE_WS);
    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
  });
}

async function run() {
  console.log('=== Phase 1 Authoritative Multiplayer Server Tests ===');

  // 1. Health endpoint
  const healthRes = await fetch(`${BASE_HTTP}/api/health`);
  assert.strictEqual(healthRes.status, 200, 'Health endpoint should return 200');
  const health = await healthRes.json();
  assert.strictEqual(health.status, 'online', 'Server status should be online');
  assert.strictEqual(health.tickRate, 20, 'Server tick rate should be 20 Hz');
  console.log(`✔ Health OK: ${health.tickRate} Hz, weather=${health.weather}, time=${health.worldTime}`);

  // 2. Shared world integrity (8 town buildings + collider ejection)
  assert.strictEqual(TOWN_BUILDINGS.length, 8, 'Town must contain all 8 required buildings');
  const fishMarket = TOWN_BUILDINGS.find((b) => b.id === 'fish_market');
  const ejected = resolveWorldCollisions(fishMarket.x, fishMarket.z);
  assert.ok(
    Math.abs(ejected.x - fishMarket.x) > 1 || Math.abs(ejected.z - fishMarket.z) > 1,
    'Collider must eject player placed inside building'
  );
  console.log('✔ World Integrity OK: 8 town buildings verified & solid colliders active');

  // 3. Connect TWO real multiplayer clients
  const wsA = await openClient();
  const wsB = await openClient();

  const welcomeAPromise = waitForMessage(wsA, (m) => m.t === MSG.S_WELCOME);
  send(wsA, MSG.C_JOIN, {
    profileId: 'test_angler_alpha_001',
    name: 'Capt_Alpha',
    appearance: { jacketColor: 'oilskin', hatStyle: 'bucket', skinTone: 'warm', hairColor: 'black' },
    forceSpawn: true
  });
  const welcomeA = await welcomeAPromise;
  assert.strictEqual(welcomeA.d.self.name, 'Capt_Alpha');
  assert.strictEqual(welcomeA.d.self.appearance.jacketColor, 'oilskin');

  const joinSeenByA = waitForMessage(wsA, (m) => m.t === MSG.S_PLAYER_JOIN && m.d.name === 'Capt_Beta');
  const welcomeBPromise = waitForMessage(wsB, (m) => m.t === MSG.S_WELCOME);
  send(wsB, MSG.C_JOIN, {
    profileId: 'test_angler_beta_002',
    name: 'Capt_Beta',
    appearance: { jacketColor: 'invalid_color_hack', hatStyle: 'beanie' }, // Test server whitelist sanitization!
    forceSpawn: true
  });
  const welcomeB = await welcomeBPromise;
  await joinSeenByA;
  assert.strictEqual(welcomeB.d.self.appearance.jacketColor, 'navy', 'Invalid appearance value must be sanitized to default');
  assert.ok(welcomeB.d.players.length >= 2, 'Client B must receive roster containing Client A');
  console.log('✔ Dual-Client Join & Appearance Sanitization OK');

  // 4. Authoritative Movement & Replication between Client A and Client B
  const startZ = welcomeA.d.self.state.z;
  for (let i = 1; i <= 14; i++) {
    send(wsA, MSG.C_INPUT, {
      seq: i,
      moveX: 0,
      moveZ: 1, // Walk forward (facing yaw ~ PI => +Z towards harbour pier)
      yaw: Math.PI,
      pitch: 0,
      sprint: false,
      crouch: false,
      jump: false,
      dt: 0.05
    });
    await new Promise((r) => setTimeout(r, 45));
  }

  const snapSeenByB = await waitForMessage(
    wsB,
    (m) => {
      if (m.t !== MSG.S_STATE) return false;
      const pA = m.d.players.find((p) => p.id === welcomeA.d.playerId);
      return pA && Math.abs(pA.z - startZ) > 1.2;
    },
    3000
  );
  const replicatedA = snapSeenByB.d.players.find((p) => p.id === welcomeA.d.playerId);
  assert.ok(replicatedA.z > startZ + 1.2, `Expected Client A to advance forward; start=${startZ}, now=${replicatedA.z}`);
  console.log(`✔ Authoritative Movement Replication OK (A moved Δz=${(replicatedA.z - startZ).toFixed(2)}m, seen by B)`);

  // 5. Anti-cheat speed-hack flood resistance
  const beforeHackZ = replicatedA.z;
  for (let i = 15; i <= 65; i++) {
    // Flood 50 high-dt sprint packets instantly in <10ms
    send(wsA, MSG.C_INPUT, {
      seq: i,
      moveX: 0,
      moveZ: 1,
      yaw: Math.PI,
      pitch: 0,
      sprint: true,
      dt: 0.1
    });
  }
  await new Promise((r) => setTimeout(r, 250));
  const afterHackSnap = await waitForMessage(wsB, (m) => m.t === MSG.S_STATE);
  const afterHackA = afterHackSnap.d.players.find((p) => p.id === welcomeA.d.playerId);
  const hackDist = Math.abs(afterHackA.z - beforeHackZ);
  assert.ok(hackDist < 6.5, `Anti-cheat time-budget must cap speed-hack burst (moved ${hackDist.toFixed(2)}m)`);
  console.log(`✔ Anti-Cheat Flood Guard OK (50 spoofed sprint packets capped to ${hackDist.toFixed(2)}m)`);

  // 6. Chat broadcast + slash command + server-synced weather
  const chatRecv = waitForMessage(wsB, (m) => m.t === MSG.S_CHAT && m.d.text === 'Fish are biting by the pier!');
  send(wsA, MSG.C_CHAT, { text: 'Fish are biting by the pier!' });
  await chatRecv;
  console.log('✔ Multiplayer Chat Broadcast OK');

  const weatherEvt = waitForMessage(wsA, (m) => m.t === MSG.S_WORLD_EVENT && m.d.weather === 'rain');
  send(wsB, MSG.C_WORLD_CMD, { weather: 'rain', worldTime: 18.25 });
  await weatherEvt;
  // Reset back to crisp golden morning clear skies for visual inspection
  send(wsB, MSG.C_WORLD_CMD, { weather: 'clear', worldTime: 8.45 });
  await waitForMessage(wsA, (m) => m.t === MSG.S_WORLD_EVENT && m.d.weather === 'clear');
  console.log('✔ Server-Synced Weather & Time OK');

  // 7. Disconnect notification
  const leaveSeenByA = waitForMessage(wsA, (m) => m.t === MSG.S_PLAYER_LEAVE && m.d.id === welcomeB.d.playerId);
  wsB.close();
  await leaveSeenByA;
  console.log('✔ Clean Disconnect Replication OK');

  wsA.close();
  console.log('\nALL PHASE 1 SERVER TESTS PASSED! ✅');
}

run().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
