# Corsair.io: Fine-Grained Implementation Roadmap

## Overview & Architecture Principles
- **No Over-Engineering**: Abandon 64-bit bitset ECS and client mirrored registries in favor of idiomatic Go struct composition and Three.js Actor/Controller classes.
- **De-godding**: Attack the 4 files holding >3,000 lines:
  - `+page.svelte` (920 lines) -> <100 lines
  - `SceneManager.ts` (815 lines) -> <180 lines
  - `bot.go` (735 lines) -> Decomposed into 3 files <200 lines each
  - `world.go` (450 lines) -> Decomposed into lifecycle and entity files
- **Strangler Fig Execution**: Every step must pass 100% of tests before moving to the next.

---

## Phase 1: Headless `GameSession` & Svelte 5 UI Decomposition

### [x] Step 1.0: Baseline Verification
- Verify all 37 Vitest test suites (146 tests) pass.
- Verify all Go server tests pass (`go test ./...`).

### [ ] Step 1.1: Create Headless `GameSession.svelte.ts`
- **Location**: [`client/src/lib/game/session/GameSession.svelte.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/session/GameSession.svelte.ts)
- **Zero Three.js / DOM imports**: Fully runnable in Node.js test environment.
- **State Properties (Svelte 5 `$state` & `$derived`)**:
  - Connection & Auth: `embarked`, `isConnecting`, `errorMessage`, `captainName`
  - Ship telemetry: `selfShipId`, `speed`, `heading`, `throttle`, `rudder`, `pos`, `hp`, `maxHp`, `gold`, `wood`, `flags`
  - Reactive derivations: `isDocked`, `inCombat`, `nearbyIsland`, `activeGoldenCrate`, `isChannelingDock`, `isDead`
  - Weapon & Cooldowns: `activeTool`, `cannonCooldownMs`, `hookCooldownMs`, `combatLockoutRemaining`
  - Camera & Chart: `cameraMode`, `chartOpen`
  - Modals: `showDeathModal`, `portMarketState`
  - Notifications: `lootNotifications`
- **Action Methods**:
  - `embark(name: string): Promise<void>`
  - `disconnect(): void`
  - `setTool(tool: 'cannon' | 'hook'): void`
  - `toggleCamera(): void`
  - `toggleChart(): void`
  - `toggleDock(): void`
  - `handlePortAction(actionType: number, itemId: number, qty: number): void`
  - `respawn(): void`
  - `sampleInputTick(rayHit: { aimYaw: number; aimPitchDist: number } | null): void`
- **Event Hooks**:
  - `onCannonHit`, `onShipSunk`, `onTerrainLoaded`, `onLootPopup`

### [ ] Step 1.2: Unit Test `GameSession.svelte.ts`
- **Location**: [`client/src/lib/game/session/GameSession.test.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/session/GameSession.test.ts)
- Test guest auth token fetch & WebSocket handshake mock.
- Test snapshot ingestion updating reactive telemetry.
- Test weapon cooldown decrements & docking channel countdown / cancel on throttle.
- Test loot notification push & auto-expiry.

### [ ] Step 1.3: Create `<GameCanvas />`
- **Location**: [`client/src/lib/components/game/GameCanvas.svelte`](file:///d:/Workspace/corsair-io/client/src/lib/components/game/GameCanvas.svelte)
- Owns `<canvas>` element and layout resize observer.
- Instantiates `SceneManager` passing `session.entityStore`.
- Handles pointer events (orbiting on middle-click/shift, normalized screen raycasting).
- Runs 20 Hz input loop connecting raycast aim with `session.sampleInputTick()`.

### [ ] Step 1.4: Create `<GameHUD />`
- **Location**: [`client/src/lib/components/game/GameHUD.svelte`](file:///d:/Workspace/corsair-io/client/src/lib/components/game/GameHUD.svelte)
- Composes:
  - `Speedometer`, `Compass`, `Cooldowns`, `CaptainBadge`, `Minimap`, `WorldChart`, `DockPrompt`, and floating loot popups.
  - Binds directly to `session` props.

### [ ] Step 1.5: Refactor `client/src/routes/play/+page.svelte`
- Replace 920 lines with declarative template:
  - Embark login overlay
  - `<GameCanvas {session} />`
  - `<GameHUD {session} />`
  - `<IslandPortModal />` (shown when `session.isDocked`)
  - `<DeathScreenModal />` (shown when `session.showDeathModal`)
- Verify `svelte-check` and Vitest: 0 errors, 0 warnings.
- Git commit: `refactor(client): extract headless GameSession and decompose play page`.

---

## Phase 2: Three.js Actor & Subsystem Controllers

### [ ] Step 2.1: Extract `CameraController.ts`
- **Location**: [`client/src/lib/game/scene/CameraController.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/CameraController.ts)
- Encapsulate chase / tactical modes, orbit angle, zoom distance, and smooth damping.

### [ ] Step 2.2: Extract `ShipActor.ts`
- **Location**: [`client/src/lib/game/scene/ShipActor.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/ShipActor.ts)
- Encapsulate:
  - Sloop hull mesh, sails, rudder angle
  - `SnapshotInterpolator`
  - `WaveRider` pitch & roll integration with Gerstner ocean
  - `WakeRibbon` extrusion
  - `ShipBillboard` (name and health bar)
  - Sinking animation / wreck transition

### [ ] Step 2.3: Extract `CrateActor.ts`
- **Location**: [`client/src/lib/game/scene/CrateActor.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/CrateActor.ts)
- Encapsulate floating crate mesh, buoyancy bobbing, and golden glint particle bursts.

### [ ] Step 2.4: Extract `ProjectileManager.ts`
- **Location**: [`client/src/lib/game/scene/ProjectileManager.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/ProjectileManager.ts)
- Encapsulate cannonball meshes, ballistic interpolation, water splashes, and hull impact flashes.

### [ ] Step 2.5: Extract `WorldEnvironment.ts`
- **Location**: [`client/src/lib/game/scene/WorldEnvironment.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/WorldEnvironment.ts)
- Encapsulate directional sunlight, ambient light, sky dome, ocean water plane, seabed, and island/sandbar meshes.

### [ ] Step 2.6: Refactor `SceneManager.ts`
- Simplify `SceneManager.ts` to ~150 lines wiring the controllers to the render loop.
- Verify Vitest and WebGL rendering.
- Git commit: `refactor(scene): decompose SceneManager into Actor controllers`.

---

## Phase 3: Server Sim Domain Decomposition

### [ ] Step 3.1: Create `server/internal/sim/ship_entity.go`
- Group composed fields:
  - `Transform`: `X`, `Z`, `Yaw`, `PrevX`, `PrevZ`
  - `Kinematics`: `Speed`, `Rudder`, `Throttle`, `Drift`, `Draft`
  - `Hull`: `Health`, `MaxHealth`, `Variant`
  - `Cargo`: `Gold`, `Wood`, `BankCap`
  - `Combat`: `BroadsideCooldown`, `CombatLockout`
  - `BotBrain`: Pointer to AI state (nil for players)

### [ ] Step 3.2: Decompose `bot.go` into Subsystems
- **`bot_perception.go`**: Target scoring, threat evaluation, crate detection.
- **`bot_steering.go`**: Obstacle raycasting, broadside alignment, combat circling.
- **`bot_economy.go`**: Trading route pathing, market pricing decisions.

### [ ] Step 3.3: Decompose `world.go` into Subsystems
- **`world_lifecycle.go`**: Entity spawning, ship sinking, crate drops, golden crate events.
- **`world.go`**: Sim loop orchestration, spatial queries, and snapshot serialization.
- Run `go test -v ./...` verifying 100% pass.
- Git commit: `refactor(server): decompose bot.go and world.go into focused subsystems`.

---

## Phase 4: Integration Verification & 48-Player Load Polish
- Run full client and server test suites.
- Verify 48 concurrent bots, docking, combat, and trading.
- Final commit and documentation update.
