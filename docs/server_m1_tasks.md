# Server Milestone 1 — Sailing, Cannon & Hook Task List

> **Master Plan:** [docs/m1_tasks.md](m1_tasks.md) (Tandem Server & Client Execution)  
> **Roadmap Reference:** [roadmap_server_v1.md](../roadmap_server_v1.md) §M1  
> **Author / Alias:** `LCmaster` (`github.com/LCmaster/corsair-io/server`)

---

## Phase S1.1: Simulation Core & Loop
- [x] S1.1.1 (Red): Deterministic `FakeClock` test (`server/internal/sim/clock_test.go`)
- [x] S1.1.2 (Green): Implement `Clock` interface and `FakeClock` / `RealClock` (`server/internal/sim/clock.go`)
- [x] S1.1.3 (Red): `World` entity registry and ID allocator tests (`server/internal/sim/world_test.go`)
- [x] S1.1.4 (Green): Implement `World` and entity interfaces (`server/internal/sim/world.go`)
- [x] S1.1.5 (Red): 20 Hz tick loop, overrun metrics, and timing tests (`server/internal/sim/loop_test.go`)
- [x] S1.1.6 (Green): Implement `Loop` scheduler (`server/internal/sim/loop.go`)
- [x] **Commit S1.1:** `feat(sim): simulation loop, fake clock and entity registry`

## Phase S1.2: Sloop Kinematics (TDD)
- [x] S1.2.1 (Red): Kinematics test (throttle, drag decay, reverse, speed-scaled rudder, determinism) (`server/internal/sim/kinematics_test.go`)
- [x] S1.2.2 (Green): Implement Sloop 2D kinematics (`server/internal/sim/kinematics.go`)
- [x] S1.2.3 (Red): Collision tests (ship-ship circles, island push-out, sandbar draft modifier, world clamp) (`server/internal/sim/collision_test.go`)
- [x] S1.2.4 (Green): Implement collision solver and boundary constraints (`server/internal/sim/collision.go`)
- [x] **Commit S1.2:** `feat(sim): sloop kinematics, speed-scaled rudder, collision response and sandbars`

## Phase S1.3: Broadside Cannons (TDD)
- [x] S1.3.1 (Red): Broadside cone tests ($\pm 50^\circ$ beam arcs, bow/stern deadzone rejection, 3s reload cooldown, ballistic flight) (`server/internal/sim/cannon_test.go`)
- [x] S1.3.2 (Green): Implement broadside cannon weapon logic and projectile simulation (`server/internal/sim/cannon.go`)
- [x] S1.3.3 (Red): `cannonFire` combat event emission and hit detection stubbing
- [x] S1.3.4 (Green): Implement combat events integration (`server/internal/sim/combat_events.go`)
- [x] **Commit S1.3:** `feat(sim): broadside cannon cones, reload cooldowns, ballistic flight and events`

## Phase S1.4: Grappling Hook & Crates (TDD)
- [x] S1.4.1 (Red): Crate entity tests (120s lifetime decay, despawn, contents) (`server/internal/sim/crate_test.go`)
- [x] S1.4.2 (Green): Implement `Crate` entity (`server/internal/sim/crate.go`)
- [x] S1.4.3 (Red): Grappling hook tests (Idle $\rightarrow$ Reeling (0.5s) $\rightarrow$ Cooldown (3.0s), 180 range, contention tie-breaking) (`server/internal/sim/hook_test.go`)
- [x] S1.4.4 (Green): Implement grappling hook state machine (`server/internal/sim/hook.go`)
- [x] **Commit S1.4:** `feat(sim): crate entity, grappling hook state machine and contention resolution`

## Phase S1.5: Spatial Grid (AOI) & Snapshot Broadcaster
- [x] S1.5.1 (Red): Spatial hash grid tests & benchmarks (insert, move, remove, radius query) (`server/internal/sim/grid_test.go`)
- [x] S1.5.2 (Green): Implement `SpatialGrid` (`server/internal/sim/grid.go`)
- [x] S1.5.3 (Red): Snapshot builder tests (AOI radius 500 filtering, self-state packaging, `ackInputSeq`) (`server/internal/sim/snapshot_builder_test.go`)
- [x] S1.5.4 (Green): Implement `SnapshotBuilder` (`server/internal/sim/snapshot_builder.go`)
- [x] S1.5.5: Connect snapshot builder to 20 Hz tick loop and WebSocket connection broadcast (`server/internal/sim/manager.go`)
- [x] **Commit S1.5:** `feat(sim): spatial hash grid AOI, snapshot builder and 20 Hz WebSocket broadcaster`

## Phase S1.6: Session Lifecycle & Disconnect Hulk
- [x] S1.6.1 (Red): Session lifecycle tests (`CmdAuth` spawn with chosen Captain Name, helm controller, disconnect hulk 30s/60s, reconnect restore, hulk expiry) (`server/internal/sim/session_test.go`)
- [x] S1.6.2 (Green): Implement session management and hulk transition (`server/internal/sim/session.go`)
- [x] **Commit S1.6:** `feat(sim): player session spawning, helm assignment, disconnect hulk timer and re-attachment`

## Phase S1.7: Multi-Client Integration & Soak
- [x] S1.7.1: Multi-client headless test harness (`server/internal/testkit/`) with two autonomous ships
- [x] S1.7.2: 10-minute soak test with memory and tick-time assertions (p99 $< 5\text{ms}$)
- [x] **Commit S1.7:** `test(sim): two-client headless harness and 10-minute soak test`

