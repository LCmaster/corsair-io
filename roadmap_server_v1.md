# Corsair.io — Server Roadmap v1 (Go)

**Source of truth for rules:** [implementation_plan.md](implementation_plan.md). This roadmap only sequences the server work; if they disagree, the plan wins.
**Companion:** [roadmap_client_v1.md](roadmap_client_v1.md). Each milestone lists the **contract** the client depends on.
**Method:** TDD. For each item: write the failing test, make it pass, refactor. Gameplay rules are tested without networking or rendering.

Legend: `[ ]` todo. Items marked **(gate)** must pass before the milestone closes.

---

## Package Map

| Package | Responsibility | First used in |
|---|---|---|
| `internal/protocol` | Opcodes, versioning, codecs, size limits | M0 |
| `internal/config` | `session.json` schema, validation, floor prices | M0 |
| `internal/spatial` | Spatial hash grid (AOI) | M1 |
| `internal/game` | Simulation: ships, projectiles, hook, combat, docking, economy, crew | M1 |
| `internal/net` (or `api`) | HTTP, WebSocket gateway, auth handshake, rate limits | M0/M1 |
| `internal/db` | SQLite, migrations, bank, accounts | M4 |

Design rules that apply everywhere:
- Simulation state lives in memory and is mutated only by the single tick goroutine; network goroutines send commands over channels.
- No DB access from inside a tick.
- Fixed 20 Hz, `dt = 50ms`, injectable clock so tests can step ticks deterministically.
- Entity IDs are server-assigned and never reused within a session.
- Rules are pure functions or small state machines wherever possible.

---

## M0 — Foundation & Session Config

**Outcome:** a server that builds, passes CI, answers `/api/health`, loads and validates a session config, and decodes packets safely.

### S0.1 Repo & tooling
- [x] `git init`, `.gitignore` (binaries, `*.db*`, `data/`, logs), conventional commits.
- [x] `server/go.mod`, pinned Go version, `gofmt`/`go vet`/`staticcheck` in CI.
- [x] Makefile or `dev.ps1` targets: `test`, `lint`, `run`, `build`.
- [x] `cmd/server/main.go` with flags: `-config`, `-addr`, `-log-level`.
- [x] Graceful shutdown on SIGINT/SIGTERM.
- [x] `/api/health` (status, version, protocol version, uptime).

### S0.2 Protocol (TDD)
- [x] Test: round-trip for every opcode in v3 §5 with fixed byte fixtures.
- [x] Test: `CmdPortAction` is exactly 9 bytes; `CmdInput` 15; `CmdSocial` 14.
- [x] Test: rejects truncated packets, unknown opcodes, invalid enum values, oversize strings, wrong protocol version.
- [x] Fuzz target for the decoder (`go test -fuzz`) with a corpus of malformed packets.
- [x] Export fixtures to `docs/fixtures/*.hex` so the client tests the same bytes.
- [x] Implement `codec.go` using `encoding/binary` with explicit size checks and no panics on bad input.

### S0.3 Session config (TDD)
- [x] Schema: islands (id, name, x, z, radius, dockRadius), sandbars, commodities, per-island price matrix, bank cap, shipwreck interval, spawn rules.
- [x] Test: valid config loads; invalid configs return precise errors (overlapping islands, duplicate IDs, missing price for a catalogued item, price ≤ 0, island outside world bounds).
- [x] Compute **floor price per commodity** (minimum across islands) at load; test determinism.
- [x] Reject a commodity that no island trades.
- [x] CLI overrides (`-bank-cap`, etc.) with tests for precedence: flag > file > default.
- [x] Fallback generator for pirate-lore islands (seeded, deterministic for tests).
- [x] `server/config/session.example.json`.
- [x] Expose validation as an HTTP endpoint `POST /api/config/validate` (used by the client editor). Same code path as startup validation.
- [x] `GET /api/config/current` for the editor to preload the active config.

### S0.4 WebSocket skeleton
- [x] `/ws` upgrade, `CmdAuth` first-message handshake with short-lived guest token (no token in URL).
- [x] Connection limits, read size limit, ping/pong, write deadlines.
- [x] Test: connection without auth within N seconds is closed; oversized first frame is closed.

**Gate:** CI green on a clean checkout; fuzz target runs 60s without crashes; config validation test matrix passes.
**Contract for client:** protocol spec + hex fixtures, `/api/config/validate`, `/api/config/current`, guest token endpoint, `/api/health`.

---

## M1 — Sailing, Cannon & Hook

**Outcome:** two clients share a world, sail Sloops, fire cannons (no damage yet) and hook crates.

### S1.1 Simulation core
- [x] Test: tick loop advances exactly one step per `dt` using a fake clock; overruns are logged and do not spiral.
- [x] Tick scheduler with metrics (tick duration histogram, overrun counter).
- [x] World struct: entity registry, ID allocator, add/remove during tick safely.
- [x] Command queue per connection with bounded size; drop policy tested.

### S1.2 Sloop kinematics (TDD)
- [x] Test: throttle accelerates to max speed; drag decays; reverse is slower.
- [x] Test: stepped sail notches (Full [2], Battle [1], Furled [0], Backing [-1]) per `docs/ship_movement_spec.md`.
- [x] Test: Battle Sails (notch 1) +35% tactical angular turn rate bonus over Full Sails.
- [x] Test: turn rate scales with speed; zero turn at rest.
- [x] Test: centrifugal keel slip (lateral drift decay) during high-speed turns.
- [x] Test: determinism: same inputs and ticks → same state.
- [x] Circle–circle ship collision with separation and 40% velocity damping.
- [x] Island hard boundary push-out; world-bounds clamp.
- [x] Sandbars: speed modifier by draft (Sloop 100%).
- [x] Flat 2D model only; no wave height anywhere in this package.

### S1.3 Input handling
- [x] Test: stale `seq` ignored; duplicates ignored; gaps handled; `ackInputSeq` reported.
- [x] Test: inputs clamped (throttle/rudder in range, NaN/Inf aim rejected).
- [x] Rate limit on inputs per second per connection.
- [x] Only the controller of a ship's helm can move it.

### S1.4 Sessions & lifecycle
- [x] Player session: guest identity, assigned ship, spawn point (random, away from others).
- [x] Disconnect → hulk state per plan D11 (30s / 60s with combat tag), reconnect restores control. Test with fake clock.
- [x] Hulk expiry removes the ship; entity IDs not reused.
- [x] Duplicate login for the same identity replaces or rejects the old connection (decide and test).

### S1.5 AOI & snapshots
- [x] Spatial grid: insert, move, remove, radius query (tests for edges and cell boundaries).
- [x] Benchmarks at several densities and entity counts; record allocations; set a budget from measurements (not a fixed 0.2 ms).
- [x] Per-client snapshot builder: self state, ships, projectiles, crates in AOI only.
- [x] Test: entity outside view radius never appears in a snapshot.
- [x] Snapshot encoding with the M0 codec; measure bytes per snapshot.

### S1.6 Cannon (TDD)
- [x] Test: shot allowed only within ±50° of the manned side's beam; bow/stern rejected.
- [x] Test: per-player reload cooldown; rapid repeated fire flags cannot bypass it.
- [x] Projectile entity: ballistic travel to aim distance (clamped to range), lifetime, removal on landing.
- [x] Combat events emitted (`cannonFire`) for client VFX.
- [x] No damage yet (arrives in M2), but hit detection plumbing stubbed with tests.

### S1.7 Hook & crates (TDD)
- [x] Crate entity with 120s lifetime; spawn API used by tests and later by sinking.
- [x] Hook state machine: Idle → Reeling (0.5s) → Cooldown (3s).
- [x] Test: range 180 enforced; targets only crates/chests.
- [x] Test: two hooks on one crate in the same tick → earliest in deterministic order wins; loser's reel is cancelled.
- [x] Test: claimed crate cannot be claimed again; despawn mid-reel cancels cleanly.
- [x] Debug endpoint/admin command to spawn crates for playtests.

### S1.8 Integration tests
- [x] Headless client harness (Go) that speaks the real protocol over WebSocket.
- [x] Two simulated clients: join, sail, collide, fire, hook.
- [x] Disconnect/reconnect during movement; 10-minute soak with memory and tick-time assertions.

**Gate (gate):** two harness clients plus two browser clients run 10 minutes; p99 tick time within budget; no goroutine or memory growth.
**Contract for client:** `MsgWelcome`, `MsgWorldSnapshot`, `MsgCombatEvent` (`cannonFire`, `hookLatch`, `crateCollected`), `CmdInput` flags, entity ID semantics, hulk/reconnect behavior.

---

## M2 — PvP Combat & Sink/Respawn

**Outcome:** players damage and sink each other and respawn.

### S2.1 Damage & sinking (TDD)
- [ ] Test: projectile hit vs ship circle (and a swept check so fast shots don't tunnel).
- [ ] Test: damage values, overkill, simultaneous hits in one tick (deterministic order).
- [ ] Sinking: ship marked sunk, removed from world after a short sink animation window; actions after sinking are rejected.
- [ ] Wreck crate spawned with placeholder loot (fixed gold + wood until M3 conversion rules).
- [ ] Combat events: `hit`, `sunk`.

### S2.2 Respawn & protection
- [ ] Respawn after a delay at a random point far from other players (min distance; fallback if world crowded; tested).
- [ ] 5s spawn protection; cancelled on firing; invulnerable to damage and collisions that damage.
- [ ] Test: respawning does not duplicate entities; a delayed or duplicate command from the sunk ship has no effect.

### S2.3 Hostility tracking
- [ ] Track "last hostile shot" time per ship (fired at or hit by) for the docking rule and the hulk 60s extension.
- [ ] Test timing boundaries with the fake clock.

### S2.4 AI test dummy
- [ ] Minimal AI Sloop: waypoint patrol, fire when a target is in cone and range. Deterministic with a seeded RNG.
- [ ] Can be disabled via config; never required for multiplayer sessions.

### S2.5 Scenario tests
- [ ] Scripted combat: A sinks B; both sink each other in the same tick; B disconnects mid-fight; loot claimed twice.
- [ ] Sinking scenario asserts, in one test: ship removed, crate spawned once, respawn timer started, duplicate commands ignored.

**Gate:** scenario suite passes; two-human playtest completes a fight without intervention.
**Contract for client:** `hit`/`sunk` events, health and protection state in the snapshot, respawn timing, AI ships appear as normal ships.

---

## M3 — Trading & Cargo

**Outcome:** docking, markets, per-player inventories and cost-free sinking conversion work.

### S3.1 Docking state machine (TDD)
- [ ] Table-driven transition tests: Sailing → Docking(5s) → Docked → Undocking(5s) → Sailing, with cancel and abort edges.
- [ ] Test: last-hit rule (hostile shot within 10s blocks docking), perimeter requirement, redock cooldown (exit perimeter + 10s).
- [ ] Test: lethal damage during docking, disconnect during countdown, island removed mid-countdown.
- [ ] Docked ships invulnerable, non-colliding, cannot fire; reflected in the snapshot anchor state and timer.

### S3.2 Market & inventory (TDD)
- [ ] Inventory model: per-player counts per commodity; ship hold capacity = sum of occupants' goods + Wood.
- [ ] Atomic transaction function: validate → apply or no change. Tests for insufficient gold, over capacity, off-catalog good, zero or negative quantity, overflow.
- [ ] Unified buy/sell price per island; Wood at flat 20g.
- [ ] Jettison action for goods not traded at the dock.
- [ ] `MsgPortMarket` sent only while docked and cleared otherwise.
- [ ] `CmdPortAction` handlers: `buyGood`, `sellGood`, `jettison`, `buyWood`, `sellWood`.
- [ ] Property test: no sequence of buys/sells at one island changes total wealth.
- [ ] Idempotency / duplicate-request handling per action ID or sequence.

### S3.3 Sinking conversion
- [ ] Test: goods convert at 80% of the **floor price** per item; personal gold 80%; chest gold 80%; Wood 100%; respawn keeps 20% of personal gold and no goods.
- [ ] Test: mixed goods bought at different islands convert identically (no purchase history needed).
- [ ] Crate payout: 75% to the hooker, 25% to their Captain (100% if Captain).
- [ ] Test: crate paid out exactly once under concurrent claims.

### S3.4 Upgrades (gold sink)
- [ ] Single Sloop upgrade track (hull, speed) with escalating costs; reset on sinking.
- [ ] Tests for insufficient funds, max level, ownership.

### S3.5 Integration
- [ ] Two harness clients: buy at island A, sail, get intercepted, sink, claim crate, sell at island B.
- [ ] Disconnect during docking and during a purchase: state is either fully applied or untouched.

**Gate:** trading economy tests pass including the wealth-conservation property test; a two-human run-and-intercept playtest is understandable.
**Contract for client:** `MsgPortMarket`, `CmdPortAction` action types, inventory and hold fields in the snapshot, anchor state and timers, crate payout events.

---

## M4 — Bank, Accounts & Persistence

**Outcome:** registered players bank gold across restarts; session state never persists.

### S4.1 Database
- [ ] `modernc.org/sqlite`, WAL, migrations runner; tests against in-memory DB.
- [ ] Tables: `users`, `bank_vaults`, `cosmetic_unlocks`, `server_settings`.
- [ ] Persistence worker goroutine; the simulation sends requests via a channel and never blocks on I/O.

### S4.2 Accounts & auth
- [ ] Register/login with bcrypt cost 12, rate-limited; JWT with short expiry.
- [ ] Guest → registered upgrade in place, keeping ship and carried gold.
- [ ] Admin bootstrap from env/flags.
- [ ] Test: guests cannot reach bank endpoints.

### S4.3 Bank
- [ ] Deposit (10% fee), withdraw (0%), cap enforced; DB transaction per operation; the in-memory gold change is applied only after the DB commit succeeds (or rolled back).
- [ ] Tests: cap boundary, concurrent deposits, duplicate requests, failure rollback, disconnect mid-transfer.

### S4.4 Session boundary
- [ ] Define session = world process lifetime; fresh start spawns Sloop, 0 gold, 5 Wood.
- [ ] Test: restart keeps banked gold and cosmetics; loses carried gold, goods, ships.
- [ ] Graceful shutdown flushes pending persistence.
- [ ] Cosmetic unlock with server-side ownership validation.

**Gate:** restart-recovery test suite passes; concurrent bank test cannot create gold.
**Contract for client:** auth endpoints, register/login/upgrade flows, bank actions and balances in snapshot, cosmetic list.

---

## M5 — Crew Cooperation

**Outcome:** multi-player ships with stations, Helmsman delegation and succession.

### S5.1 Crew model (TDD)
- [ ] `maxOccupants = cannonStationCount + 1`; station and helm seats as explicit slots.
- [ ] Join/leave/discharge only while docked; join requires a free seat; concurrent joins tested.
- [ ] Goods rules on leave: keep goods, auto-sell excess beyond Sloop capacity, never take chest gold.

### S5.2 Stations
- [ ] 1.0s manning delay; side with no free station rejected; reserved while hooking or repairing.
- [ ] Per-player reload survives station changes (regression test from M1).
- [ ] Captain fires only from an unmanned station; loses it when a crew member claims it.

### S5.3 Helm & Helmsman (state machine)
- [ ] States: CaptainHelm, AppointPending(target), HelmsmanHelm(player).
- [ ] Test: appoint → accept swaps seats; decline or timeout leaves the state unchanged.
- [ ] Test: Helmsman controls only throttle, rudder, docking; any other command is rejected.
- [ ] Test: helm returns to the Captain on Helmsman leave/disconnect, on reclaim (instant), and on a new appointment.
- [ ] Test: Captain disconnect with a Helmsman steering → First Mate becomes Captain, Helmsman retained.

### S5.4 Ownership & succession
- [ ] First Mate = longest-serving unless promoted; deterministic tie-break.
- [ ] Pass ownership with role swap; chest and Wood Pool follow ownership.
- [ ] Orphan rules: last occupant leaves a docked ship → despawn, chest gold to the former Captain.

### S5.5 Wood & repair
- [ ] Shared Wood Pool; hold-space accounting; 1.5s repair cycle consumes 1 Wood for flat 25 HP.
- [ ] Tests: no Wood, full HP, simultaneous repairs.

### S5.6 Adversarial suite
- [ ] Helm hijack attempts, forged appointments, join/leave spam, station hopping, ownership transfer races, crew leaving with cargo.
- [ ] Four-client harness: crew a ship, fight, repair, Captain disconnect.

**Gate:** adversarial suite green; 4-client scenario stable.
**Contract for client:** `CmdSocial` subtypes, `MsgSocialEvent`, roster and helm holder in snapshot, station occupancy.

---

## M6 — Expansion & Alpha Readiness

- [ ] Ship classes with stats table, draft effects (scrape damage for deep draft), and balance tests.
- [ ] Ten-commodity catalog and regional price generation with long-haul margin guarantee; floor price recomputed.
- [ ] Stat budgets (10 + 15) with escalating costs; trade-in with downsizing validation.
- [ ] Shipwreck events and bounties with clan-free anti-collusion basics.
- [ ] Chat channels (Local, Crew, Global), rate limits, mute/kick/ban, roles and admin dashboard endpoints.
- [ ] Rate limiting for fire, repair, trade, chat, social actions.
- [ ] Telemetry: tick time, connected players, sinkings, transactions; structured logs without secrets.
- [ ] Load tests (many harness clients) with budgets recorded; AOI benchmark matrix.
- [ ] Docker production image, compose, backup/restore docs, restart recovery test.

**Gate:** documented load budget met; operators can deploy, back up, and restore from docs.

---

## Cross-Cutting Server Checklist (every milestone)
- [ ] Unit + integration tests; adversarial cases for any new command.
- [ ] Malformed input never panics (fuzz where a decoder is touched).
- [ ] Authorization checked per command (role, ownership, state).
- [ ] No DB access in the tick; no blocking calls in the tick.
- [ ] Logging includes player/ship ID and tick; no tokens or passwords.
- [ ] Docs updated (`docs/game-rules.md`, `docs/protocol.md`).
- [ ] CI green.

