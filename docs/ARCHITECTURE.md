# World Fishing Simulator — Technical Architecture & Roadmap

## 1. Engine & Stack Evaluation

| Criterion | Unreal Engine 5.4+ | Unity 6 | Godot 4.3+ | Three.js (WebGL2) + Node.js WS |
|---|---|---|---|---|
| **Visual Ceiling (Native AAA)** | **Best** (Lumen, Nanite, Water Plugin, MetaSounds) | Very Good (HDRP, Water System) | Good (SDFGI, custom shaders) | Good–Very Good (PBR, custom GLSL, dynamic lighting) |
| **Multiplayer Architecture** | **Best** (Dedicated Server, Iris Replication, Server RPCs) | Good (Netcode / Mirror / FishNet) | Good (ENet MultiplayerAPI) | **Excellent** (Custom Authoritative Node.js 20Hz WS) |
| **Instant Cross-Platform Playability** | Heavy download (20–60 GB) | Medium download | Light download | **Instant zero-install browser play** |
| **Runnable & Verifiable in This VM** | No (no GPU/UE5 toolchain on headless Linux) | No | Partial | **Yes — 100% buildable, testable & playable live** |
| **Iteration Speed** | Slow (C++ compile/cook) | Medium | Fast | **Instant** |

### Studio Recommendation
- **For a commercial native AAA PC/Console launch**: **Unreal Engine 5.4+** is the recommended target engine (using *Water System* + *Single Layer Water* shaders, *Lumen*, *Nanite*, *World Partition* for seamless open-world streaming, and *UE Dedicated Server* with server-authoritative movement/fishing physics and GAS for equipment stats).
- **For this playable, live-verified repository**: We build **World Fishing Simulator** as a full-stack **Three.js (WebGL2) + Authoritative Node.js/WebSocket Multiplayer** application. Every architectural boundary (`shared/` deterministic terrain/colliders/constants, `server/` authoritative 20Hz simulation + anti-cheat + persistence, `client/` thin renderer + prediction/interpolation + procedural PBR/GLSL/Web Audio) maps **1:1** to UE5 Dedicated Server architecture so systems remain cleanly expandable across all 6 phases.

---

## 2. Authoritative Multiplayer Architecture

```
world-fishing-simulator/
├── docs/
│   └── ARCHITECTURE.md          # This document
├── shared/                      # Single source of truth (Server + Client)
│   ├── constants.js             # Tick rates, world bounds, physics, weather/time enums
│   ├── worldData.js             # Deterministic terrain heightfield, river/lake/sea basins,
│   │                            # 8 town buildings, piers, colliders, landmarks, spawn points
│   ├── characterOptions.js      # Validated character appearance palette & options
│   └── protocol.js              # Message types & payload validation helpers
├── server/                      # Authoritative 20Hz Dedicated Server (Online-Only)
│   ├── index.js                 # HTTP/Express static + REST health + WebSocket server
│   ├── GameServer.js            # 20Hz fixed tick loop, room/world clock, weather machine,
│   │                            # player simulation, movement validation & anti-cheat
│   ├── WorldPhysics.js          # Server-side collision, bounds, ground/water height queries
│   ├── PersistenceStore.js      # Atomic JSON persistence for player profiles & world state
│   └── ChatService.js           # Rate-limited chat, slash commands, moderation sanitization
├── client/                      # WebGL2 3D Renderer & Gameplay Client
│   ├── index.html               # App shell, fonts, semantic overlay structure
│   ├── styles/
│   │   └── main.css             # Coastal maritime UI design system (no clutter, high contrast)
│   └── src/
│       ├── main.js              # Entry point, lifecycle state machine (Menu → Creator → World)
│       ├── net/
│       │   └── NetworkClient.js # WebSocket client, ping/RTT, reconnect, snapshot buffer
│       ├── engine/
│       │   ├── Renderer.js      # WebGL2 renderer, ACES tone mapping, shadow maps, resize
│       │   ├── TextureFactory.js# Procedural PBR albedo/roughness/bump maps (Canvas2D)
│       │   ├── AudioEngine.js   # Spatial Web Audio API (ocean, rain, wind, gulls, footsteps)
│       │   └── PostFX.js        # Atmospheric fog & dynamic exposure helpers
│       ├── world/
│       │   ├── SkySystem.js     # Custom GLSL sky dome, sun/moon, stars, clouds, lighting rig
│       │   ├── WaterSystem.js   # Custom GLSL water shader (Gerstner waves, Fresnel, foam, glint)
│       │   ├── TerrainBuilder.js# Heightfield mesh, vertex biome blending, seabed
│       │   ├── TownBuilder.js   # All 8 town buildings, piers, lighthouse, lanterns, boats, props
│       │   ├── NatureBuilder.js # Instanced pine/cypress forests, rocks, reeds, fish silhouettes
│       │   └── WeatherSystem.js # Rain streak GPU particles, fog/wind modulation
│       ├── player/
│       │   ├── CharacterRig.js  # Articulated 3D angler humanoid + procedural animations
│       │   ├── FirstPersonRig.js# FP arms, hands, wristwatch, fishing rod viewmodel
│       │   ├── CameraRig.js     # Seamless FP/TP spring-arm camera with terrain/wall collision
│       │   ├── LocalPlayer.js   # Prediction, surface detection, movement feel, input handler
│       │   └── RemotePlayers.js # Snapshot-interpolated multiplayer anglers + nameplates
│       └── ui/
│           ├── UIManager.js     # Main menu, Character Creator, HUD, Chat, Roster, Settings
│           └── CompassBar.js    # Heading & landmark compass tape
└── tests/
    └── phase1-server.test.mjs   # Automated multi-client authoritative server integration tests
```

---

## 3. Anti-Cheat & Network Contract

- **Server Authority**: Clients NEVER dictate final position, speed, currency, inventory, catch weight, or weather/time.
- **Movement Validation**: Every `C_INPUT` carries sequence number `seq`, directional intent (`moveX`, `moveZ`), `yaw`, `pitch`, `sprint`, `crouch`, `jump`, and `dt`. Server clamps `dt` (max `0.1s`), normalizes movement vectors, enforces speed caps per stance, applies gravity/jump physics against `shared/worldData.js`, resolves AABB/circle collisions against every building/prop collider, and clamps to world bounds.
- **Client Prediction + Reconciliation**: Local player applies identical shared kinematics immediately for zero-lag feel; reconciles against authoritative `S_STATE` snapshots (`lastAckSeq`).
- **Remote Interpolation**: Remote players render smoothly `100ms` behind server time using buffered snapshot interpolation.
- **Online-Only Policy**: Clients require an active authenticated session with the authoritative WebSocket server. Disconnection pauses world interaction and shows a live reconnect modal.
- **Data Integrity**: Character customization values are strictly validated against `shared/characterOptions.js` whitelists. Chat messages are trimmed, length-capped (`240 chars`), HTML-escaped, and rate-limited (`5 msgs / 4s`).

---

## 4. Coordinate & Biome Layout (Meters)

World extent: `480m × 480m` (`x ∈ [-240, 240]`, `z ∈ [-240, 240]`), Sea level `y = 0.0`.
- **Main Harbour & Fishing Town** (`x: -75..75`, `z: -35..55`): Raised stone quay (`y ≈ 2.2`), cobblestone plaza, all **8 town buildings**, timber piers extending south (`z: 48..105`) into the harbour.
- **Harbour Cove & Open Sea** (`z > 48` and sweeping coast): Sheltered bay with lighthouse headland (`x: 92, z: 72`), docked boats, open ocean stretching seamlessly to the horizon.
- **Sandy Beach** (`x: -175..-65`, `z: 10..65`): Gently sloping golden shoreline with driftwood, rocks, and village fishing huts.
- **Fishing Village** (`x: -135..-80`, `z: -5..22`): Quiet timber stilt huts and drying racks overlooking the cove.
- **Freshwater Pine Lake** (`x: -20..50`, `z: -135..-72`, water level `y = 8.0`): High alpine lake ringed by reeds, pines, and a wooden fishing jetty.
- **Winding River & Estuary** (from Lake `(-5, -72)` down to Sea `(-58, 42)`): Sculpted river channel bridging freshwater to saltwater with a footbridge near town.
- **Northern & Eastern Mountains + Forests**: Multi-peak ridge (`y` up to `46m`) covered in instanced conifers and coastal boulders.

---

## 5. Phased Development Roadmap

| Phase | Scope | Status |
|---|---|---|
| **Phase 1** | Main Menu, 3D Character Creation, Authoritative Online Multiplayer Server, Living Town (all 8 buildings) + Open-World Biomes, Water/Sky/Weather/Day-Night, Player Movement & Collision, FP & TP Cameras, Chat, Roster, Audio | **Building Now** |
| **Phase 2** | Functional Shop Interiors/UI (all 8 town buildings), Equipment Stats, Inventory & Warehouse, Buying/Selling API (server-authoritative transactions) | Planned |
| **Phase 3** | Realistic Fishing Mechanics (casting arc, bait physics, bite AI, hookset, reeling/drag/stamina, landing, weight/length measurement), Freshwater & Saltwater Species | Planned |
| **Phase 4** | Boat Dealership, Driving Physics (buoyancy/throttle/steering), Engine/Storage/Rig Upgrades, Customization, Multi-player Boat Boarding & Fishing from Boats | Planned |
| **Phase 5** | Full Multiplayer Social Systems (Friends, Trading, Competitions, Leaderboards, Daily Challenges, Missions, Special Events, Authoritative Economy) | Planned |
| **Phase 6** | Additional Maps/Biomes, Advanced Visual Polish, LOD/Instancing Optimization, Stress Testing & Final QA | Planned |
