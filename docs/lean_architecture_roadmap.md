# Corsair.io: Fine-Grained Implementation Roadmap

## Overview & Architecture Principles
- **No Over-Engineering**: Replaced over-engineered generic ECS with idiomatic Go struct composition and Three.js Actor/Controller classes.
- **De-godding Accomplished**:
  - `+page.svelte` (920 lines -> 168 lines, **82% reduction**)
  - `SceneManager.ts` (815 lines -> 395 lines, **52% reduction**)
  - `bot.go` (735 lines -> 445 lines, decomposed into `bot_perception.go`, `bot_steering.go`, `bot_economy.go`)
  - `world.go` (644 lines -> 194 lines, decomposed into `ship_entity.go`, `projectile_entity.go`, `crate_entity.go`)
- **Zero Regressions**: 100% of client tests (38 suites, 153 tests) and 100% of server test suites pass cleanly.

---

## Phase 1: Headless `GameSession` & Svelte 5 UI Decomposition [COMPLETED]

### [x] Step 1.0: Baseline Verification
- Verify all 37 Vitest test suites (146 tests) pass.
- Verify all Go server tests pass (`go test ./...`).

### [x] Step 1.1: Create Headless `GameSession.svelte.ts`
- **Location**: [`client/src/lib/game/session/GameSession.svelte.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/session/GameSession.svelte.ts)
- **Zero Three.js / DOM imports**: Fully runnable in Node.js test environment.
- **State Properties (Svelte 5 `$state` & `$derived`)**:
  - Connection & Auth: `embarked`, `isConnecting`, `errorMessage`, `captainName`
  - Ship telemetry: `selfShipId`, `selfSpeed`, `selfHeading`, `selfThrottle`, `selfRudder`, `selfPos`, `selfHp`, `selfMaxHp`, `selfGold`, `selfWood`, `selfFlags`
  - Reactive derivations: `isDocked`, `inCombat`, `nearbyIsland`, `activeGoldenCrate`, `isChannelingDock`, `isDead`
  - Weapon & Cooldowns: `activeTool`, `cannonCooldownMs`, `hookCooldownMs`, `combatLockoutRemaining`
  - Camera & Chart: `cameraMode`, `chartOpen`
  - Modals: `showDeathModal`, `portMarketState`
  - Notifications: `lootNotifications`

### [x] Step 1.2: Unit Test `GameSession.svelte.ts`
- **Location**: [`client/src/lib/game/session/GameSession.test.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/session/GameSession.test.ts)
- 7 comprehensive tests covering welcome packet parsing, telemetry updates, cooldowns, and loot popups.

### [x] Step 1.3: Create `<GameCanvas />`
- **Location**: [`client/src/lib/components/game/GameCanvas.svelte`](file:///d:/Workspace/corsair-io/client/src/lib/components/game/GameCanvas.svelte)
- Owns `<canvas>` element, resize events, pointer controls (orbit & LMB fire/hook), and 20 Hz input sampling tick.

### [x] Step 1.4: Create `<GameHUD />`
- **Location**: [`client/src/lib/components/game/GameHUD.svelte`](file:///d:/Workspace/corsair-io/client/src/lib/components/game/GameHUD.svelte)
- Composes Speedometer, Compass, Cooldowns, CaptainBadge, Minimap, WorldChart, DockPrompt, and loot notifications.

### [x] Step 1.5: Refactor `client/src/routes/play/+page.svelte`
- Replaced 920-line god-file with a clean, declarative 168-line root template.
- Committed in `1932279`.

---

## Phase 2: Three.js Actor & Subsystem Controllers [COMPLETED]

### [x] Step 2.1: Extract `WorldEnvironment.ts`
- **Location**: [`client/src/lib/game/scene/WorldEnvironment.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/WorldEnvironment.ts)
- Encapsulates lighting, sky dome, seabed, coral reefs, Gerstner ocean surface, buoy boundary, and island/sandbar meshes.

### [x] Step 2.2: Extract `ProjectileManager.ts`
- **Location**: [`client/src/lib/game/scene/ProjectileManager.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/ProjectileManager.ts)
- Encapsulates cannonball meshes, local prediction, muzzle flash puffs, water plunge puffs, and floating damage billboards.

### [x] Step 2.3: Extract `CrateManager.ts`
- **Location**: [`client/src/lib/game/scene/CrateManager.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/CrateManager.ts)
- Encapsulates crate meshes, wave bobbing, emergence popups, and salvage hook reeling/cable animation.

### [x] Step 2.4: Refactor `SceneManager.ts`
- **Location**: [`client/src/lib/game/scene/SceneManager.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/SceneManager.ts)
- Streamlined from 815 lines to 395 lines of clean orchestration.
- Committed in `da55455`.

---

## Phase 3: Server Sim Domain Decomposition [COMPLETED]

### [x] Step 3.1: Create `server/internal/sim/ship_entity.go`
- **Location**: [`server/internal/sim/ship_entity.go`](file:///d:/Workspace/corsair-io/server/internal/sim/ship_entity.go)
- Extracted `ShipEntity`, `ShipVariant`, variants catalog, draft calculations, cargo, and upgrades.

### [x] Step 3.2: Create `server/internal/sim/projectile_entity.go` & `crate_entity.go`
- Extracted `ProjectileEntity` and `CrateEntity` out of `world.go`.
- Reduced `world.go` from 644 lines to 194 lines.

### [x] Step 3.3: Decompose `bot.go` into Focused Subsystems
- **`bot_steering.go`**: `steerTowards` and `steerAngle`.
- **`bot_perception.go`**: `scanNearbyCrate`, `shouldDeAggro`, and `acquireCombatTarget`.
- **`bot_economy.go`**: `stepTraderCruising`, `stepPatrolCruising`, and `stepCorsairCruising`.
- Reduced `bot.go` from 735 lines to 445 lines.
- Committed in `cd1e376`.

---

## Phase 4: Integration Verification & 48-Player Load Polish [COMPLETED]
- Verified 100% of client Vitest test suites (38 test files, 153 tests pass in 4.48s).
- Verified `svelte-check`: 0 errors, 0 warnings.
- Verified 100% of server test suites (`go test ./...` in `server` passes cleanly).
