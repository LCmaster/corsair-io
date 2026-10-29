# Corsair.io — Detailed Safe Harbor Docking System Implementation Roadmap

> **Specification Reference:** Aligned with `docs/game_design_document.md` §4.2, `docs/game_mechanics.md`, and authoritative server physics.
> **Scope:** Full-stack implementation of the Safe Harbor Docking Mechanism across Go Authoritative Server (20 Hz), Binary WebSocket Protocol, SvelteKit Client, and Three.js 3D Viewport.

---

## 1. System Architecture & State Machine

```mermaid
stateDiagram-v2
    [*] --> Sailing: Spawn at Sea
    Sailing --> ProximityDetected: Enter Island Dock Radius (d <= DockRadius)
    ProximityDetected --> Sailing: Leave Island Dock Radius (d > DockRadius)
    
    state ProximityDetected {
        [*] --> ReadyToDock: Combat Lockout == 0
        [*] --> CombatLocked: Combat Lockout > 0 (10s Last-Hit)
        CombatLocked --> ReadyToDock: Timer Expires (10s without damage/fire)
    }

    ReadyToDock --> MooredSafeHarbor: Press [E] / Tap "Dock" / InputFlagToggleDock
    
    state MooredSafeHarbor {
        [*] --> SailsFurled: Throttle Locked to 0, Speed Decays to 0
        SailsFurled --> Invulnerable: Immune to Cannonball Damage
        Invulnerable --> MooredRopes: Visual Mooring Lines to Pier
    }

    MooredSafeHarbor --> Sailing: Press [E] / Tap "Cast Off" / Hoist Sails [W]
```

---

## 2. Phase 1: Authoritative Server Simulation Engine (Track S)

### S1.1: Combat Lockout & Ship Entity State
- [x] Add docking and combat lockout fields to `ShipEntity` (`server/internal/sim/world.go`):
  - `isDocked bool`
  - `dockedIslandId uint8`
  - `combatLockoutSec float32` (10-second timer)
  - Getters and setters: `IsDocked() bool`, `DockedIslandID() uint8`, `CombatLockoutSec() float32`, `SetCombatLockout(sec float32)`.
- [x] Update `FireBroadside` in `cannon.go`:
  - Firing cannons sets `ship.SetCombatLockout(10.0)`.
  - Disallow firing if `ship.IsDocked()` is true.
- [x] Update `StepProjectiles` in `cannon.go`:
  - When a ship takes damage, set victim's `SetCombatLockout(10.0)`.
  - If target ship `IsDocked()` is true, ignore projectile impact (Safe Harbor protection) or prevent damage.

### S1.2: Docking Logic & Island Safe Harbor Physics
- [x] Create `server/internal/sim/dock.go`:
  - `const CombatLockoutDurationSec float32 = 10.0`
  - `const MaxDockingSpeed float32 = 15.0` (knots)
  - `ErrDockCombatLockout = errors.New("cannot dock while in combat")`
  - `ErrDockNotNearIsland = errors.New("not within island docking perimeter")`
  - `ErrDockMovingTooFast = errors.New("ship moving too fast to dock")`
  - `ToggleDock(world *World, ship *ShipEntity) (bool, error)`:
    - If `ship.IsDocked()`:
      - Undock: `ship.SetDocked(false, 0)`.
      - Return `false, nil`.
    - If not docked:
      - Check `ship.CombatLockoutSec() > 0`: return `ErrDockCombatLockout`.
      - Find island where distance from ship to island center $\le$ `island.DockRadius`.
      - If found:
        - Dock ship: `ship.SetDocked(true, island.ID())`.
        - Arrest momentum: `ship.SetThrottle(0)`, `ship.SetSpeed(0)`, `ship.SetRudder(0)`.
        - Return `true, nil`.
      - If not found: return `ErrDockNotNearIsland`.
  - `StepDocking(world *World, dt float32)`:
    - Decrement `combatLockoutSec` for all ships (`-= dt`, clamp $\ge 0$).
    - For docked ships:
      - Clamp `Throttle = 0`, `Speed = 0`, `Rudder = 0`.
      - Verify distance to docked island $\le \text{DockRadius} + 10.0\,\text{m}$ (anti-drift boundary check).
- [x] Hook `StepDocking` into `world.Step(dt)` in `server/internal/sim/manager.go`.
- [x] Process `protocol.InputFlagToggleDock` in `server/internal/wsapi/manager.go`:
  - When `input.Flags & protocol.InputFlagToggleDock != 0`:
    - Call `sim.ToggleDock(world, ship)`.

### S1.3: Snapshot Serialization & Ship Status Flags
- [x] Define protocol ship state flags in `server/internal/protocol/messages.go`:
  - `ShipFlagDocked uint8 = 1 << 0` (0x01)
  - `ShipFlagInCombat uint8 = 1 << 1` (0x02)
- [x] Update `server/internal/sim/snapshot_builder.go`:
  - Calculate `selfFlags`: set `ShipFlagDocked` if `self.IsDocked()`, set `ShipFlagInCombat` if `self.CombatLockoutSec() > 0`.
  - Calculate `shipFlags` for all remote vessels in snapshot.
- [x] Unit Tests:
  - `server/internal/sim/dock_test.go`:
    - Test successful docking within `dockRadius`.
    - Test combat lockout prevents docking after firing or taking damage.
    - Test undocking via toggle or throttle.
    - Test invulnerability in safe harbor while docked.

---

## 3. Phase 2: Client Protocol & Input Pipeline (Track C)

### C2.1: Binary Protocol Decoders & Flag Constants
- [x] Export `ShipFlag` in `client/src/lib/network/messages.ts`:
  - `ShipFlag = { Docked: 0x01, InCombat: 0x02 } as const`
- [x] Verify `SelfState` and `ShipState` in `client/src/lib/game/entity_store.ts` store `flags: number`.
- [x] Add reactive helpers: `isDocked(flags: number): boolean`, `isInCombat(flags: number): boolean`, `getNearbyDockableIsland(...)`.

### C2.2: Client Input Handling (`KeyE` & Mobile Tap)
- [x] Update `client/src/lib/game/input.ts`:
  - Handle `KeyE` to trigger one-shot `InputFlag.ToggleDock` (0x10).
  - Add `requestToggleDock()` method for HUD button click / mobile tap.
- [x] Update `client/src/lib/game/input.test.ts` to assert `ToggleDock` flag is sampled and cleared.

---

## 4. Phase 3: HUD UI & Safe Harbor Visual Feedback (Track U)

### U3.1: Docking Prompt & Safe Harbor HUD Banner
- [x] Create `client/src/lib/components/game/DockPrompt.svelte`:
  - When proximate to an island dock ring ($d \le \text{dockRadius}$):
    - If not docked and not in combat: Show prominent nautical pill: `[E] Dock at <Island Name>`.
    - If not docked and in combat: Show warning pill: `⚔ In Combat — Safe Harbor Locked`.
    - If docked: Show gold safe harbor banner: `⚓ Moored at <Island Name> — Safe Harbor Protection Active — [E] Cast Off`.
- [x] Integrate into `client/src/routes/play/+page.svelte`.

---

## 5. Phase 4: Integration Verification, Tests & Documentation (Track T)

- [x] Run full Go test suite (`cd server; go test ./...`) — 100% pass across all 10 packages.
- [x] Run full client test suite (`npm --prefix client test`) — 33 files / 121 tests pass.
- [x] Verify `svelte-check` (0 errors, 0 warnings).
- [x] Update `docs/game_mechanics.md` (§4.4 Safe Harbor & Docking).
- [x] Commit incrementally following Conventional Commits.
