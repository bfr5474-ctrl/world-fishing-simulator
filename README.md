# World Fishing Simulator

Realistic open-world online multiplayer 3D fishing simulator built with **Three.js (WebGL2)** and an **authoritative 20 Hz Node.js/WebSocket server**.

See [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) for the Unreal Engine 5 vs. Unity vs. Godot vs. WebGL2 evaluation, network protocol contract, anti-cheat rules, and full 6-phase roadmap.

## Phase 1 Included
- Live animated 3D harbour Main Menu + `/api/health` status bar
- Live 3D Character Creation turntable (name, build, skin, hair, hat, jacket, waders, boots)
- Authoritative 20 Hz online multiplayer server (`server/GameServer.js`) with server-side movement validation, anti-cheat time-budget flood guard, persistence (`data/players.json`), synchronized day/night clock, and dynamic weather
- Complete Cape Haven coastal town (all 8 labeled town buildings with custom fascia signs, awnings, dusk-glowing windows, piers, moored bobbing boats, rotating lighthouse beam, village huts, Pine Lake, Silver River, mountains, instanced forests, ambient fish silhouettes, and seagulls)
- Custom GLSL Sky Dome & Water shaders (waves, Fresnel sky reflections, golden sun glint, depth absorption, shoreline foam)
- First-Person (visible hands + fishing rod viewmodel) & Third-Person (articulated character + spring-arm collision camera) — toggle with `V`
- Procedural Web Audio soundscape (ocean swells, wind, rain, distant gulls, surface-aware footsteps)
- Multiplayer Chat (`Enter`), slash commands (`/help`, `/players`, `/pos`, `/time`, `/weather`), Online Roster (`Tab`), and Settings (`Esc`)

## Run Locally (Multiplayer)
```bash
npm install
npm run build
npm start
```
Then open `http://localhost:3000` in your browser (or open multiple tabs to test multiplayer together!).

## Run Automated Phase 1 Server Tests
With the server running:
```bash
npm run test:phase1
```

## Deploy a Public Online Multiplayer Server
Use the included `Dockerfile` on Railway, Render, Fly.io, or any VPS supporting Node.js 22 and WebSockets (`PORT=3000`).
