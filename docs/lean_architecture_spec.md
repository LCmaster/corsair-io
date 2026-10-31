# Corsair.io: Lean Composed Architecture Specification & Roadmap

## 1. Executive Summary

This architecture establishes a pragmatic, maintainable, and high-performance **Composed Subsystem Architecture** across both the client and server. Instead of an over-engineered generic ECS, it directly attacks the real pain point of the codebase: **four massive "God-files"** that accumulate too many responsibilities:

1. [`client/src/routes/play/+page.svelte`](file:///d:/Workspace/corsair-io/client/src/routes/play/+page.svelte) (~920 lines): Mixes UI, WebSocket networking, input handling, audio volume, docking modals, trade shop state, and canvas lifecycle.
2. [`client/src/lib/game/scene/SceneManager.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/SceneManager.ts) (~815 lines): Mixes WebGL renderer setup, camera tracking, Gerstner wave roll, wake ribbons, ship models, crates, cannonball ballistics, splash VFX, and billboards.
3. [`server/internal/sim/bot.go`](file:///d:/Workspace/corsair-io/server/internal/sim/bot.go) (~735 lines): Mixes perception scoring, combat steering, obstacle avoidance, trading economics, and state transitions.
4. [`server/internal/sim/world.go`](file:///d:/Workspace/corsair-io/server/internal/sim/world.go) (~450 lines): Mixes entity storage, lifecycle management, projectile updates, crate spawning, and network snapshots.

---

## 2. Target System Architecture

```mermaid
graph TD
    subgraph "Client Layer: Pure Declarative Svelte 5 UI (< 120 lines)"
        PAGE["+page.svelte"]
        HUD["<GameHUD /> (Speedometer, Compass, Cooldowns, Health)"]
        MODALS["<IslandPortModal /> & <DeathScreenModal />"]
        CANVAS["<GameCanvas /> (Owns canvas & SceneManager)"]
        
        PAGE --> HUD & MODALS & CANVAS
    end

    subgraph "Client Core: Headless GameSession (Zero WebGL / DOM)"
        SESS["GameSession (Svelte 5 Runes: $state, $derived)"]
        NET["WebSocket & Message Demuxing"]
        INP["InputController & Raycast Aim"]
        AUD["AudioController (SFX, Ambient Ocean)"]
        
        SESS --> NET & INP & AUD
        HUD & MODALS -.->|Direct Property Read & Actions| SESS
    end

    subgraph "Client 3D View: Actor & Subsystem Controllers"
        CANVAS --> SCENE["SceneManager (~150 lines Coordinator)"]
        SCENE --> ENV["WorldEnvironment (Ocean, Islands, Lighting, Sky)"]
        SCENE --> CAM["CameraController (Tactical / Chase / Orbit)"]
        SCENE --> SHIPS["ShipActor Map (Mesh, WaveRider, WakeRibbon, Billboard)"]
        SCENE --> CRATES["CrateActor Map (Loot Mesh, Floating Bob, Sparkle)"]
        SCENE --> PROJ["ProjectileManager (Cannonballs, Splash VFX)"]
        
        SESS -.->|EntityStore Updates| SCENE
    end

    subgraph "Go Game Server: Idiomatic Composed Sim Subsystems"
        WM["sim.Manager & sim.World (Lifecycle & Snapshot Broadcast)"]
        SE["ship_entity.go (Composed Ship: Transform, Kinematics, Hull, Cargo)"]
        
        subgraph "Focused Domain Subsystems"
            B_PERC["bot_perception.go (Aggro scoring & target picking)"]
            B_STEER["bot_steering.go (Obstacle avoidance & combat alignment)"]
            B_ECON["bot_economy.go (Trading routes & port selling)"]
            KIN["kinematics.go (Rudder, throttle, keel drift)"]
            COLL["collision.go (Swept anti-tunneling & draft grounding)"]
            COMB["combat.go (Ballistics, damage, sinking)"]
        end
        
        WM --> SE --> B_PERC & B_STEER & B_ECON & KIN & COLL & COMB
    end
```

---

## 3. Four-Phase Delivery Plan

### Phase 1: Headless `GameSession` & Svelte 5 UI Decomposition
* **Objective**: Decompose [`+page.svelte`](file:///d:/Workspace/corsair-io/client/src/routes/play/+page.svelte) (920 lines) down to <120 lines.
* **Deliverables**:
  1. `client/src/lib/game/session/GameSession.svelte.ts`:
     - Svelte 5 rune state: `ship`, `docking`, `combat`, `economy`, `ping`.
     - Authoritative WebSocket lifecycle & binary packet decoder routing.
     - Input polling and action methods (`dock()`, `fire()`, `setTool()`, `buyGoods()`).
     - Zero Three.js / WebGL imports (100% unit-testable in Node/Vitest).
  2. `<GameCanvas />`:
     - Owns the canvas DOM element, handles resize events, and coordinates `SceneManager`.
  3. `<GameHUD />`:
     - Houses `Speedometer`, `Compass`, `Cooldowns`, `CaptainBadge`, `Minimap`, and loot popups.
* **Quality Gate**: All 146 Vitest tests pass; `svelte-check` reports 0 errors.

### Phase 2: Three.js Actor & Subsystem Controllers
* **Objective**: Decompose [`SceneManager.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/SceneManager.ts) (815 lines) down to ~150 lines.
* **Deliverables**:
  1. `ShipActor.ts`: Encapsulates Three.js group, hull meshes, `SnapshotInterpolator`, `WaveRider` pitch/roll, `WakeRibbon`, and nameplate billboards.
  2. `CrateActor.ts`: Encapsulates crate mesh, wave bobbing, and golden sparkle effects.
  3. `ProjectileManager.ts`: Cannonball trajectory interpolation, impact flashes, and splash VFX.
  4. `WorldEnvironment.ts`: Lighting, sun direction, sky/fog, ocean water plane, and island terrain meshes.
  5. `CameraController.ts`: Tactical, chase, and orbit camera logic with smooth lerping.
  6. `SceneManager.ts`: Lean orchestrator wiring controllers to the render loop.
* **Quality Gate**: Smooth 60 FPS rendering; zero visual or camera regressions.

### Phase 3: Server Sim Domain Decomposition
* **Objective**: Decompose [`bot.go`](file:///d:/Workspace/corsair-io/server/internal/sim/bot.go) (735 lines) and [`world.go`](file:///d:/Workspace/corsair-io/server/internal/sim/world.go) (450 lines).
* **Deliverables**:
  1. `server/internal/sim/ship_entity.go`: Strongly typed struct composition (`Transform`, `Kinematics`, `Hull`, `Cargo`, `Combat`, `BotBrain`).
  2. `server/internal/sim/bot_perception.go`: Threat assessment, aggro evaluation, and crate search.
  3. `server/internal/sim/bot_steering.go`: Obstacle avoidance, broadside alignment, and combat circling.
  4. `server/internal/sim/bot_economy.go`: Trade route pathing, market valuation, and cargo transactions.
  5. `server/internal/sim/world_lifecycle.go`: Spawning, death/sinking handling, loot drops, crate regeneration.
* **Quality Gate**: All 30+ server tests pass with 100% test parity (`go test -v ./...`).

### Phase 4: Integration & Performance Polish
* End-to-end playtesting with 48 concurrent bots.
* Memory profiling and leak checks on long-running WebSocket sessions.

