# Corsair.io: Dual-Stack ECS Engine Architecture Specification

## 1. Executive Summary

This architecture establishes a symmetrical **Domain-Specific ECS Engine Architecture** across both the Go game server and the Three.js client. It replaces the current monolithic "God-files" ([`bot.go`](file:///d:/Workspace/corsair-io/server/internal/sim/bot.go) ~735 lines, [`world.go`](file:///d:/Workspace/corsair-io/server/internal/sim/world.go) ~450 lines, [`SceneManager.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/SceneManager.ts) ~815 lines, [`+page.svelte`](file:///d:/Workspace/corsair-io/client/src/routes/play/+page.svelte) ~920 lines) with strongly-typed archetypes, fluent builder APIs, linear system pipelines, a mirrored client ECS registry, and a reactive store bridge for declarative Svelte UI.

---

## 2. System Architecture Overview

```mermaid
graph TD
    subgraph "Go Game Server (Data-Oriented ECS)"
        REG["ECS World Registry (Bitset-Filtered Component Arrays)"]
        CMD["Pre-allocated Tick Command Buffer (Deferred Mutations)"]
        BUILDER["Fluent Archetype Builders: NewShip(), NewCrate(), NewProjectile()"]
        
        REG --> BUILDER
        
        subgraph "Sequential Deterministic Pipeline (20 Hz)"
            S_IN["1. InputApplicationSystem"]
            S_AI["2. BotDecisionSystem (Perception + Steering)"]
            S_KIN["3. KinematicsSystem (Rudder, Throttle, Keel Drift)"]
            S_COLL["4. CollisionSystem (Swept Anti-Tunneling + Grounding)"]
            S_COMB["5. CombatSystem (Ballistics + Hull Impacts)"]
            S_PORT["6. PortSystem (Docking Boundaries + Market)"]
            S_SNAP["7. SnapshotBuilderSystem (AOI Serialization)"]
        end
        
        BUILDER --> S_IN --> S_AI --> S_KIN --> S_COLL --> S_COMB --> S_PORT --> S_SNAP
        S_COMB -.->|Deferred Spawn/Despawn| CMD
        CMD -.->|Flush at System Boundaries| REG
    end

    subgraph "WebSocket Network Boundary"
        S_SNAP --> |MsgWorldSnapshot| WS_BUS["Binary / JSON WebSockets (20 Hz)"]
    end

    subgraph "Svelte & Three.js Client (Mirrored ECS + Reactive Store Bridge)"
        WS_BUS --> NET["Headless GameSession"]
        NET --> C_REG["Client ECS Registry (Mirror Components)"]
        
        subgraph "Client 60 FPS Render Pipeline (requestAnimationFrame)"
            C_INTP["1. InterpolationSystem (Hermite Snapshot Buffer)"]
            C_WAVE["2. WaveRiderSystem (Gerstner Buoyancy & Roll)"]
            C_MESH["3. MeshSyncSystem (Three.js LOD & Matrices)"]
            C_WAKE["4. WakeRibbonSystem (Procedural Foam Trails)"]
            C_BILL["5. BillboardSystem (Health Bars & Damage Popups)"]
        end
        
        C_REG --> C_INTP --> C_WAVE --> C_MESH --> C_WAKE --> C_BILL
        
        subgraph "Store-Driven Reactive Bridge"
            BRIDGE["LocalPlayerBridgeSystem (Selective State Extraction)"]
            STORES["Fine-Grained Svelte Stores: $session.ship, $session.docking, $session.combat"]
        end
        
        C_REG --> BRIDGE --> STORES
        
        subgraph "Declarative Svelte UI (< 150 lines)"
            STORES --> UI_CANVAS["<GameCanvas />"]
            STORES --> UI_HUD["<GameHUD />"]
            STORES --> UI_MODALS["<IslandPortModal />"]
        end
    end
```

---

## 3. Shared Archetype Catalog

Both Server and Client share identical mental models for gameplay entities:

| Archetype | Server Components | Client Mirrored Components |
|---|---|---|
| **Ship** | `Transform`, `Kinematics`, `Hull`, `Cargo`, `Combat`, `BotAI` (optional), `PlayerSession` (optional) | `TransformComponent`, `InterpolationComponent`, `WaveRiderComponent`, `ShipMeshComponent`, `WakeComponent`, `BillboardComponent` |
| **Crate** | `Transform`, `Loot` (value, commodity, isGolden) | `TransformComponent`, `WaveRiderComponent`, `CrateMeshComponent` |
| **Projectile** | `Transform`, `Ballistics` (velocity, elevation, damage, owner) | `TransformComponent`, `BallisticsComponent`, `CannonballMeshComponent` |
| **Landmark** | `Transform`, `CollisionPolygon`, `DockingArea`, `Market` | `TransformComponent`, `IslandMeshComponent` / `SandbarMeshComponent`, `DockingBoundaryComponent` |

---

## 4. Server ECS Core: Architecture & Implementation

### 4.1 Component Storage & Bitset Filter
* **Target Package:** [`server/internal/ecs`](file:///d:/Workspace/corsair-io/server/internal/ecs)
* Entities are represented as lightweight `uint32` identifiers.
* Components are stored in contiguous, type-safe slice arrays indexed by entity ID:
  ```go
  type ComponentMask uint64

  const (
      MaskTransform ComponentMask = 1 << iota
      MaskKinematics
      MaskHull
      MaskCargo
      MaskCombat
      MaskBotAI
      MaskPlayerSession
      MaskLoot
      MaskBallistics
  )

  type World struct {
      entities    []EntityMeta // EntityID, Active bool, Mask ComponentMask
      freeList    []uint32
      
      transforms  []TransformComponent
      kinematics  []KinematicsComponent
      hulls       []HullComponent
      cargos      []CargoComponent
      combats     []CombatComponent
      botAIs      []BotAIComponent
      sessions    []PlayerSessionComponent
      loots       []LootComponent
      ballistics  []BallisticsComponent
      
      cmdBuffer   CommandBuffer
  }
  ```
* Component queries iterate contiguous arrays with $O(1)$ bitmask checks:
  ```go
  func (w *World) QueryKinematics(fn func(id uint32, t *TransformComponent, k *KinematicsComponent)) {
      mask := MaskTransform | MaskKinematics
      for i := range w.entities {
          if w.entities[i].Active && (w.entities[i].Mask & mask) == mask {
              fn(uint32(i), &w.transforms[i], &w.kinematics[i])
          }
      }
  }
  ```
* **Zero allocations:** Iterators use direct pointers to contiguous slice memory without heap boxing or interface wrappers.

### 4.2 Command Buffer / Deferred Lifecycle Mutations
* Systems cannot add, remove, or despawn entities mid-iteration to avoid iterator invalidation and race conditions.
* Instead, systems record operations into a pre-allocated tick `CommandBuffer`:
  ```go
  type CommandBuffer struct {
      spawns   []SpawnCommand
      despawns []uint32
  }
  ```
* The `CommandBuffer` is flushed at clean boundaries between system passes (e.g. after `CombatSystem` finishes its pass, spawned loot crates and despawned sunk ships are committed).

### 4.3 Fluent Builder Pattern
```go
// Server Ship Builder
shipID := world.NewShip(entityID, captainName).
    WithTransform(x, z, heading).
    WithKinematics(maxSpeed).
    WithHull(variant).
    WithCargo(gold, wood).
    WithAI(sim.BotArchetypeCorsair). // if bot
    Build()

// Server Crate Builder
crateID := world.NewCrate(entityID, value).
    WithTransform(x, z).
    AsGolden(true).
    Build()

// Server Projectile Builder
ballID := world.NewProjectile(entityID, ownerID).
    WithTransform(x, z).
    WithVelocity(vx, vz).
    WithDamage(25).
    Build()
```

### 4.4 Sequential Deterministic Pipeline (20 Hz)
Executed in strict linear order on the main simulation goroutine without mutex contention:
1. `InputApplicationSystem`: Polls player command queues and sets target throttle/rudder.
2. `BotDecisionSystem`: Perception queries, aggro checks, combat maneuvers, and trade routing.
3. `KinematicsSystem`: Integrates rudder turns, acceleration, drag decay, and keel drift over $\Delta t$.
4. `CollisionSystem`: Swept anti-tunneling, sliding projection, and continuous draft grounding.
5. `CombatSystem`: Advances projectile trajectories, tests hull impacts, applies damage/sinking.
6. `PortSystem`: Evaluates docking boundaries and updates market commodities.
7. `SnapshotBuilderSystem`: Filters entities within player AOI and packs network snapshots.

---

## 5. Client ECS Mirror & Reactive Store Bridge

### 5.1 Client Mirrored ECS Registry
* **Target Package:** [`client/src/lib/game/engine/`](file:///d:/Workspace/corsair-io/client/src/lib/game/engine/)
* Mirrors server entity structures with TypeScript component stores.
* 60 FPS animation loop runs deterministic client systems:
  - `InterpolationSystem`: Smooths 20 Hz server snapshots with 100ms Hermite interpolation buffer.
  - `WaveRiderSystem`: Calculates 4-octave Gerstner wave elevation, pitch, and roll for hull alignment.
  - `MeshSyncSystem`: Syncs visual positions, rotations, and Three.js LOD scene nodes.
  - `WakeRibbonSystem`: Extrudes translucent billowy Kelvin foam ribbons dynamically based on ship speed and draft.
  - `BillboardSystem`: Positions health bars, captain names, and floating combat damage numbers.

### 5.2 Store-Driven Reactive Bridge
* A dedicated `LocalPlayerBridgeSystem` extracts the local player's state during snapshot ingestion.
* Updates fine-grained Svelte readable stores:
  - `$session.ship`: Current speed, heading, throttle, rudder, hull integrity.
  - `$session.docking`: Current port, docking zone overlap, trading eligibility.
  - `$session.economy`: Cargo gold, wood, bank capacity, repair costs.
  - `$session.combat`: Broadside reload cooldowns, combat lockout timer.
* Zero reactivity overhead inside the 60 FPS Three.js rendering loop.
* Reduces [`+page.svelte`](file:///d:/Workspace/corsair-io/client/src/routes/play/+page.svelte) from 920 lines to <150 lines:
  ```svelte
  <script lang="ts">
      import { session } from '$lib/game/session';
      import GameCanvas from '$lib/components/game/GameCanvas.svelte';
      import GameHUD from '$lib/components/game/GameHUD.svelte';
      import IslandPortModal from '$lib/components/game/IslandPortModal.svelte';
  </script>

  <GameCanvas />
  <GameHUD />
  {#if $session.docking.isDocked}
      <IslandPortModal port={$session.docking.currentPort} />
  {/if}
  ```

---

## 6. Execution Roadmap (Clean-Break Atomic Delivery)

| Phase | Component | Key Deliverables | Quality Gate |
|---|---|---|---|
| **Phase 1** *(Next)* | **Server ECS Core & Archetype Builders** | `server/internal/ecs/`: World registry, Bitset component storage, CommandBuffer, Fluent Builders, `KinematicsSystem`, `CollisionSystem`. | All 30+ server sim tests pass; swept collision & draft grounding match 100%. |
| **Phase 2** | **Server Combat, Port & Bot Systems** | `CombatSystem`, `PortSystem`, decompose `bot.go` into `BotDecisionSystem`. Atomic cutover in `server/internal/sim/world.go`. | All 48 bots navigate and fight identically; 100% server tests green. |
| **Phase 3** | **Client GameSession & Store Bridge** | Extract headless `GameSession.ts`, create granular Svelte stores, decompose `+page.svelte` into `<GameCanvas />`, `<GameHUD />`, `<GameModals />`. | 146 Vitest tests pass; `svelte-check` 0 errors, 0 warnings. |
| **Phase 4** | **Client Mirror ECS & Visual Systems** | `client/src/lib/game/engine/`: ClientWorld, Archetype builders, 60 FPS render pipeline (`InterpolationSystem`, `WaveRiderSystem`, `MeshSyncSystem`, `WakeRibbonSystem`). | Smooth 60 FPS rendering; zero camera or visual regressions. |
