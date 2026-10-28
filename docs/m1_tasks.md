# Milestone 1: Sailing, Cannon & Hook — Step-by-Step Task List

> **Outcome:** Two clients share a live world, sail Sloops with authoritative 2D kinematics, fire broadside cannons (with realistic firing arcs, ballistic arcs, and reload cooldowns), and hook/reel floating cargo crates with deterministic contention resolution.

**Methodology:**
- **Tandem Development:** Server authoritative simulation and Client rendering/interpolation progress symmetrically in paired phases.
- **Strict TDD:** Red (failing test) $\rightarrow$ Green (minimal passing code) $\rightarrow$ Refactor for all simulation, kinematics, input handling, and interpolation logic.
- **Commit Cadence:** Git commit after the completion of every item/phase using Conventional Commits.
- **Attribution:** Github alias `LCmaster` (`github.com/LCmaster/corsair-io/server`).

---

## Architecture Overview & Tandem Dependency Matrix

```mermaid
flowchart TD
    subgraph Server ["Server (Authoritative Go Simulation)"]
        S1["S1.1 Simulation Loop & Entity Registry\n(20 Hz, FakeClock, World)"]
        S2["S1.2 Sloop Kinematics (TDD)\n(Throttle, Drag, Rudder, Collision, Sandbar)"]
        S3["S1.3 Broadside Cannons (TDD)\n(±50° Beam Cone, Cooldown, Flight)"]
        S4["S1.4 Grappling Hook & Crates (TDD)\n(120s Lifetime, 180 Range, Contention)"]
        S5["S1.5 Spatial Grid (AOI) & Snapshots\n(Hash Grid, MsgWorldSnapshot @ 20 Hz)"]
        S6["S1.6 Session Lifecycle & Hulk State\n(Spawn, Disconnect Hulk 30s/60s, Helm)"]
    end

    subgraph Client ["Client (SvelteKit + Three.js)"]
        C1["C1.1 Entity Store & Snapshot Interpolation\n(Ring Buffer, ~100ms Delay, Angle Wrap)"]
        C2["C1.2 Client Input & Aim Raycaster\n(W/S/A/D, Camera Raycast, Seq Num)"]
        C3["C1.3 Weapons & Hook Presentation\n(Broadside Arc Overlay, Reticle, Rope)"]
        C4["C1.4 Three.js Ocean & Sloop Rendering\n(Gerstner Shader, Ship Bobbing, Camera)"]
        C5["C1.5 In-Game HUD & Minimap\n(Speed, Heading, Cooldowns, Minimap)"]
        C6["C1.6 /play Route & Gateway Hookup\n(Auth -> Welcome -> Live Render)"]
    end

    S1 --> S2 --> S3 --> S4 --> S5 --> S6
    C1 --> C2 --> C3 --> C4 --> C5 --> C6
    S2 -.-> C2
    S3 -.-> C3
    S4 -.-> C3
    S5 -.-> C1
    S6 -.-> C6

    E2E["Tandem Gate: 2-Client Live Integration & Soak Test"]
    S6 --> E2E
    C6 --> E2E
```

---

## Phase 1: Simulation Foundation & Client Interpolation Engine

### Server Track: S1.1 Simulation Loop & Entity Registry
- [x] **S1.1.1 (Red):** Write unit tests in `server/internal/sim/clock_test.go` for a deterministic `FakeClock` with step, pause, and time advancement.
- [x] **S1.1.2 (Green):** Implement `Clock` interface and `FakeClock` / `RealClock` in `server/internal/sim/clock.go`.
- [x] **S1.1.3 (Red):** Write unit tests in `server/internal/sim/world_test.go` for `World` entity registry: entity ID allocation, registration, removal, and safe mutation during iteration.
- [x] **S1.1.4 (Green):** Implement `World`, `Entity` interface, `ShipEntity`, `ProjectileEntity`, `CrateEntity` stubs in `server/internal/sim/world.go`.
- [x] **S1.1.5 (Red):** Write unit tests in `server/internal/sim/loop_test.go` for 20 Hz fixed loop (`dt = 50ms`), overrun tracking, and tick metrics.
- [x] **S1.1.6 (Green):** Implement `Loop` scheduler in `server/internal/sim/loop.go`.
- [x] **Commit S1.1:** `feat(sim): simulation loop, fake clock and entity registry`

### Client Track: C1.1 Snapshot Interpolation Engine
- [x] **C1.1.1 (Red):** Write unit tests in `client/src/lib/game/interpolation.test.ts` for heading angle wrap interpolation across $[-\pi, \pi]$ boundary (ensuring shortest-arc rotation).
- [x] **C1.1.2 (Green):** Implement `interpolateAngle(a, b, t)` in `client/src/lib/game/math.ts`.
- [x] **C1.1.3 (Red):** Write unit tests in `client/src/lib/game/snapshot_buffer.test.ts` for `SnapshotBuffer`: ring buffer insertion, out-of-order rejection, interpolation sampling at $t - 100\text{ms}$, and teleport snap on large gaps.
- [x] **C1.1.4 (Green):** Implement `SnapshotBuffer` in `client/src/lib/game/snapshot_buffer.ts`.
- [x] **C1.1.5 (Red):** Write unit tests in `client/src/lib/game/entity_store.test.ts` for `EntityStore`: upserting ships, projectiles, and crates from `MsgWorldSnapshot`.
- [x] **C1.1.6 (Green):** Implement `EntityStore` in `client/src/lib/game/entity_store.ts`.
- [x] **Commit C1.1:** `feat(client): snapshot ring buffer, angle wrap interpolation and entity store`

---

## Phase 2: Sloop Kinematics & Client Input Sampling

### Server Track: S1.2 Sloop Kinematics
- [x] **S1.2.1 (Red):** Write unit tests in `server/internal/sim/kinematics_test.go`:
  - Throttle acceleration up to `MaxSpeed` (25 knots / units/s) and linear drag decay to 0 at neutral throttle.
  - Reverse throttle produces backwards motion capped at 25% max speed.
  - Turn rate scales proportionally with forward speed; turn rate is exactly 0 when ship is stationary.
  - Determinism test: identical input sequence across $N$ ticks yields bit-exact matching $(x, z, \text{heading}, \text{speed})$.
- [x] **S1.2.2 (Green):** Implement Sloop kinematic integration in `server/internal/sim/kinematics.go`.
- [x] **S1.2.3 (Red):** Write unit tests in `server/internal/sim/collision_test.go`:
  - Ship-to-ship circle collision separation and momentum damping.
  - Island perimeter hard boundary push-out (radial velocity zeroed, position clamped).
  - Sandbar speed penalty: ship speed multiplied by draft modifier.
  - World boundary clamping ($[0, \text{WorldSize}]$).
- [x] **S1.2.4 (Green):** Implement collision solvers and boundary constraints in `server/internal/sim/collision.go`.
- [x] **Commit S1.2:** `feat(sim): sloop kinematics, speed-scaled rudder, collision response and sandbars`

### Client Track: C1.2 Input Sampler & Aim Raycaster
- [x] **C1.2.1 (Red):** Write unit tests in `client/src/lib/game/input.test.ts` for keyboard mapping (W/S throttle, A/D rudder), sequence numbering incrementation, and blur/focus-loss input reset.
- [x] **C1.2.2 (Green):** Implement `InputController` in `client/src/lib/game/input.ts`.
- [x] **C1.2.3 (Red):** Write unit tests in `client/src/lib/game/aim.test.ts` for camera ray to water-plane ($Y=0$) intersection computing `aimYaw` and clamped `aimPitchDist`.
- [x] **C1.2.4 (Green):** Implement water-plane aim calculation in `client/src/lib/game/aim.ts`.
- [x] **Commit C1.2:** `feat(client): input sampler, sequence numbering and water plane aim raycasting`

---

## Phase 3: Broadside Cannons & Ballistic Presentation

### Server Track: S1.3 Broadside Cannons
- [x] **S1.3.1 (Red):** Write unit tests in `server/internal/sim/cannon_test.go`:
  - Valid fire within port beam ($\pm 50^\circ$) and starboard beam ($\pm 50^\circ$).
  - Strict rejection of shots aiming into bow ($0^\circ \pm 40^\circ$) or stern ($180^\circ \pm 40^\circ$) deadzones.
  - Reload cooldown (3.0s): rapid repeated fire commands within cooldown window are rejected.
  - Ballistic travel: cannonball spawns with finite flight duration based on target distance; despawns upon landing.
- [x] **S1.3.2 (Green):** Implement cannon weapon logic and projectile simulation in `server/internal/sim/cannon.go`.
- [x] **S1.3.3 (Red):** Test `cannonFire` combat event emission and hit detection stubbing.
- [x] **S1.3.4 (Green):** Hook combat events to simulation step in `server/internal/sim/combat_events.go`.
- [x] **Commit S1.3:** `feat(sim): broadside cannon cones, reload cooldowns, ballistic flight and events`

### Client Track: C1.3 Weapons Visuals & Reticle
- [x] **C1.3.1 (Red):** Write unit tests in `client/src/lib/game/aim_arc.test.ts` to verify broadside arc geometry and valid/invalid targeting sectors.
- [x] **C1.3.2 (Green):** Implement broadside cone overlay calculation and landing reticle shader/geometry in `client/src/lib/game/aim_arc.ts`.
- [x] **C1.3.3:** Implement cannonball projectile object pooling, muzzle flash/smoke particle emitter, and water splash VFX in `client/src/lib/game/projectiles.ts`.
- [x] **Commit C1.3:** `feat(client): broadside cone overlays, landing reticle, cannonball pooling and splash VFX`

---

## Phase 4: Grappling Hook, Crates & Reeling

### Server Track: S1.4 Grappling Hook & Floating Crates
- [x] **S1.4.1 (Red):** Write unit tests in `server/internal/sim/crate_test.go` for floating crate entity: 120s lifetime decay, despawn, and cargo contents.
- [x] **S1.4.2 (Green):** Implement `Crate` entity in `server/internal/sim/crate.go`.
- [x] **S1.4.3 (Red):** Write unit tests in `server/internal/sim/hook_test.go`:
  - Hook state machine: `Idle` $\rightarrow$ `Reeling` (0.5s) $\rightarrow$ `Cooldown` (3.0s).
  - Maximum range constraint (180 units); non-crate targets rejected.
  - Contention resolution: when two ships latch onto the same crate in the same tick, deterministic tie-breaking awards crate to winner and cancels loser's reel.
  - Despawn or destruction of crate mid-reel cancels hook cleanly.
- [x] **S1.4.4 (Green):** Implement grappling hook state machine in `server/internal/sim/hook.go`.
- [x] **Commit S1.4:** `feat(sim): crate entity, grappling hook state machine and contention resolution`

### Client Track: C1.4 Hook Presentation & Rope Geometry
- [x] **C1.4.1 (Red):** Write unit tests in `client/src/lib/game/rope.test.ts` for rope line vertex generation between ship hook mount and target crate.
- [x] **C1.4.2 (Green):** Implement dynamic Three.js rope line renderer in `client/src/lib/game/rope.ts`.
- [x] **C1.4.3:** Add hook range circle indicator and crate latch visual feedback.
- [x] **Commit C1.4:** `feat(client): grappling hook range indicator, dynamic rope renderer and crate latch VFX`

---

## Phase 5: Spatial Grid (AOI), Broadcast & Three.js Viewport

### Server Track: S1.5 Spatial Grid (AOI) & Snapshot Broadcast
- [x] **S1.5.1 (Red):** Write unit tests and benchmarks in `server/internal/sim/grid_test.go` for 2D spatial hash grid: insertion, updates, removals, and radius queries across cell borders.
- [x] **S1.5.2 (Green):** Implement `SpatialGrid` in `server/internal/sim/grid.go`.
- [x] **S1.5.3 (Red):** Write unit tests in `server/internal/sim/snapshot_builder_test.go`:
  - Verifies entities outside client AOI radius (500 units) are excluded from `MsgWorldSnapshot`.
  - Verifies `ackInputSeq`, self state (gold, wood, cooldowns), and nearby entities are properly packaged.
- [x] **S1.5.4 (Green):** Implement `SnapshotBuilder` in `server/internal/sim/snapshot_builder.go`.
- [x] **S1.5.5:** Connect `SnapshotBuilder` to 20 Hz tick loop and WebSocket connection broadcast in `server/internal/sim/manager.go`.
- [x] **Commit S1.5:** `feat(sim): spatial hash grid AOI, snapshot builder and 20 Hz WebSocket broadcaster`

### Client Track: C1.5 Three.js Scene, Ocean & Sloop Rendering
- [x] **C1.5.1:** Create `SceneManager` (`client/src/lib/game/scene/SceneManager.ts`): WebGLRenderer, requestAnimationFrame render loop decoupled from network ticks, resize observer.
- [x] **C1.5.2:** Implement Gerstner ocean vertex shader (`client/src/lib/game/scene/Ocean.ts`) with visual foam, fog, and shallow turquoise water around sandbars.
- [x] **C1.5.3:** Create procedural low-poly Sloop mesh (`client/src/lib/game/scene/SloopMesh.ts`) sampling visual wave height for realistic pitch, roll, and bobbing.
- [x] **C1.5.4:** Implement smooth orbit/follow camera with collision clamping.
- [x] **Commit C1.5:** `feat(client): Three.js scene manager, Gerstner ocean shader, procedural Sloop mesh and camera`

---

## Phase 6: Session Lifecycle, HUD & Main Play Route

### Server Track: S1.6 Session Lifecycle & Hulk State
- [x] **S1.6.1 (Red):** Write unit tests in `server/internal/sim/session_test.go`:
  - Player joins via `CmdAuth` with verified token claims $\rightarrow$ Sloop entity spawns with player's chosen `CaptainName` at safe open-water coordinate $\rightarrow$ player assigned as helm controller.
  - Client disconnect $\rightarrow$ ship transitions to unpiloted `Hulk` state for 30s (or 60s in combat).
  - Reconnect within window restores ship control seamlessly.
  - Hulk timeout despawns ship without reusing entity ID.
- [x] **S1.6.2 (Green):** Implement session management and hulk transition in `server/internal/sim/session.go`.
- [x] **Commit S1.6:** `feat(sim): player session spawning, helm assignment, disconnect hulk timer and re-attachment`

### Client Track: C1.6 Captain Name Embark Screen, Ship HUD & /play Route
- [x] **C1.6.1:** Build Captain Name embark screen/modal:
  - Text input for username with 3-16 char validation and `localStorage` persistence.
  - "Set Sail" action: calls `POST /api/auth/guest` with chosen name, acquires token, connects WebSocket with `CmdAuth`.
- [x] **C1.6.2:** Build HUD components (`client/src/lib/components/game/`):
  - Speedometer (knots), Compass Rose (heading in degrees/cardinals), Captain Name badge.
  - Cannon reload countdown meter & Hook cooldown indicator.
  - 2D Minimap radar displaying ship orientation, nearby ships, and island outlines.
- [x] **C1.6.3:** Create `/play` route (`client/src/routes/play/+page.svelte`) orchestrating embark flow, Three.js canvas initialization, and input controls.
- [x] **Commit C1.6:** `feat(client): captain name embark screen, ship HUD overlay and main /play game route`

---

## Phase 7: End-to-End Integration, Soak Testing & M1 Gate

### S1.7 / C1.7 Tandem Integration & Gate Verification
- [x] **7.1 (Headless Multi-Client Harness):** Enhance `server/internal/testkit/` to simulate two concurrent autonomous clients connecting, steering toward each other, firing cannons, and hooking spawned crates.
- [x] **7.2 (10-Minute Soak Test):** Run continuous 10-minute simulation with two bots; verify zero memory leaks, p99 tick time $< 5\text{ms}$, and no goroutine leaks.
- [x] **7.3 (Client E2E Smoke Test):** Playwright smoke test loading `/play`, authenticating as guest, and verifying Three.js canvas initialization.
- [x] **7.4 (Gate Verification):** Verify all Milestone 1 acceptance criteria across server and client.
- [x] **Commit Phase 7:** `test(all): multi-client headless soak test, Playwright smoke test and Milestone 1 completion`
- [x] **Tag:** `server-m1` and `client-m1`.

