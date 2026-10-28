# Corsair.io — Implementation Plan

**Status:** Planning → implementation (nothing built yet)
**Source of truth:** this is the only implementation plan. Earlier plans (v8 design, v1.1, v2) were removed after being merged here.
**Method:** Decisions below come from the design interview (D1–D15). Where earlier documents conflict, this one wins.

---

## 1. Product Definition

**Corsair.io is a PvP-first pirate sandbox.** Trading, loot, and upgrades exist to give players reasons to enter dangerous waters and fight over cargo. AI ships are test dummies and light ambience, never a core pillar.

**Success metric for the first public playtest:** a new player joins, sails into another player's path, has a clear PvP encounter, understands the outcome, and voluntarily starts another voyage.

**Guiding principle:** build the smallest real multiplayer pirate game first. Each milestone ships a runnable build and ends with a human playtest.

---

## 2. Frozen Decisions

| ID | Topic | Decision |
|---|---|---|
| D1 | Primary experience | PvP-first sandbox. The AI ship is a test target, not a substitute for multiplayer. |
| D2 | Cargo ownership | **Each player owns their own goods.** The ship enforces only total hold capacity (sum of all occupants' goods against the class hold size). Wood is a separate shared ship pool. |
| D3 | Sinking | Each player's goods convert to gold at **80% of the item's floor price** (the lowest market price of that item across all session islands). No cost-basis ledger is kept. Personal gold, chest gold: 80% drops, 20% is retained (personal) or lost (chest). Wood: 100% drops. |
| D4 | PvP fairness | 5s spawn protection, cancelled on firing. Respawn at a random point far from other players. Docking is refused if a hostile ship fired within the last 10s ("last-hit rule"). |
| D5 | Tech staging | Go authoritative server, SvelteKit + TypeScript + Three.js client. **Rust/WASM deferred** until profiling demands it. Versioned binary protocol with TypeScript `DataView` codecs; JSON allowed for non-realtime messages. |
| D6 | Milestones | M0 foundation + session editor, M1 sailing/cannon/hook, M2 PvP combat, M3 trading & cargo, M4 bank & persistence, M5 crew, M6 alpha. |
| D7 | M0 editor | Config editor for `session.json` with map preview and validation, then launch. No in-world editing. |
| D8 | Rooms | One world per server process. Rooms are separate processes sharing nothing. Room browser/matchmaker is post-alpha. |
| D9 | Guests | Guests can play and carry gold but **cannot bank**. Registering upgrades them in place. |
| D10 | Upgrades | Before M6: one simple Sloop upgrade track (hull, speed) as a gold sink. The 10-point ship + 15-point cannon budget system arrives in M6 with the other ship classes. |
| D11 | Disconnect | Solo ship stays as a vulnerable drifting hulk for **30s** (**60s** if in combat within the last 10s), then despawns if docked or sinks into a crate (normal loss rules). Reconnect within the window restores control. Crewed ships hand over to the First Mate immediately. |
| D12 | Capacity | `maxOccupants = cannonStationCount + 1 (helm)`. See §4.2. |
| D13 | Hook scope | Crates and chests only, never ships. Range 180, reel 0.5s, cooldown 3s, crate despawn 120s. Earliest server-tick claim wins; a claimed crate cannot be claimed again. |
| D14 | Helmsman | Captain may delegate the helm. See §4.3. |
| D15 | Ocean physics | Gameplay is a **2D planar simulation**. 3D waves, pitch, and roll are visual only. |
| D16 | Ship movement | Stepped sail notches (Full [2], Battle [1], Furled [0], Backing [-1]), arcade snap rudder, Battle Sails +35% turn rate bonus, centrifugal keel slip drift, and stationary-only docking. See `docs/ship_movement_spec.md`. |

---

## 3. Architecture

```text
Browser
├── SvelteKit + TypeScript: HUD, menus, crew & port UI, session editor page
├── Three.js: ships, islands, ocean shader, aim indicators, VFX
└── WebSocket client: versioned binary protocol, interpolation, light prediction
          │
Go authoritative server (one world per process)
├── WS gateway: handshake, validation, rate limiting
├── Fixed 20 Hz simulation: movement, collision, combat, hook, docking, crew
├── Spatial hash grid (AOI)
├── Economy: atomic transactions on in-memory state
├── Session config loader (session.json) + validator (shared with the editor)
└── SQLite: bank vaults, accounts, cosmetics (never written per tick)
```

Rules:
1. The server is authoritative for movement, firing, damage, hooks, cargo, gold, docking, ownership, and permissions. Clients only request actions.
2. The simulation never performs synchronous DB writes inside a tick. Durable changes (bank, accounts) go through a separate persistence path using DB transactions.
3. Docking, crew, and hook flows are explicit server-side state machines, not scattered booleans.
4. Do not add an abstraction or optimization without a stated requirement or measurement.
5. WebSocket auth uses a first-message handshake carrying a short-lived token, never a token in the URL.
6. Every packet has a protocol version, maximum size, and strict validation.

---

## 4. Game Rules Specification

### 4.1 First 10 Minutes
Spawn in a Sloop near a starter island with a short controls prompt, practice on a floating crate with cannon and hook, meet another player, and (from M3) complete a first trade.

### 4.2 Ships, Occupants, and Stations

`maxOccupants = cannonStationCount + 1`. The extra seat is the helm.

| Class | Stations (Port/Stbd) | maxOccupants | HP | Hold | Speed | Draft | Introduced |
|---|---|---|---|---|---|---|---|
| Sloop | 2 (1/1) | 3 | 200 | 25 | 100% | Shallow | M1 |
| Schooner | 4 (2/2) | 5 | 260 | 45 | 112% | Shallow | M6 |
| Fluyt | 4 (2/2) | 5 | 500 | 160 | 82% | Medium | M6 |
| Brigantine | 4 (2/2) | 5 | 420 | 65 | 95% | Medium | M6 |
| Frigate | 6 (3/3) | 7 | 680 | 95 | 86% | Deep | M6 |
| Galleon | 8 (4/4) | 9 | 1000 | 220 | 75% | Deep | M6 |

Stats are v8 values; revisit during M6 balancing. A larger ship must widen options for a coordinated crew without making small ships obsolete.

Station rules:
- Port and Starboard stations each have a fixed count. A player cannot move to a side with no free station.
- Changing station takes a 1.0s manning delay.
- Reload cooldown is **per player** and survives station changes.
- A manned station stays reserved while that player uses the hook or repairs.
- Cannon fire is limited to a ±50° cone off each beam (bow and stern are blind spots).

### 4.3 Captain, Helm, and Helmsman

- The **Captain** owns the ship, the Ship Gold Chest, the Wood Pool, crew management, and shipyard purchases. By default the Captain also holds the helm.
- If at least one cannon station is unmanned, the Captain may steer **and** fire from that station simultaneously. The moment a crew member claims the station, the Captain can only steer.
- **Helmsman delegation:**
  1. The Captain appoints a crew member as Helmsman; the player must accept.
  2. On acceptance they swap seats: the Captain takes the Helmsman's old station, and the Helmsman takes the helm.
  3. The Helmsman controls **throttle, rudder, and docking/undocking (`F`) only**. Nothing else.
  4. The helm returns to the Captain when: the Helmsman leaves or disconnects, the Captain reclaims it (instant, no consent), or the Captain appoints another Helmsman.
  5. When the helm returns, the Captain takes an open station if one exists.
  6. If the Captain disconnects while a Helmsman is steering, First Mate succession applies. The new Captain leaves the Helmsman in place until they reclaim the helm or appoint someone else.
  7. While docked, the Port UI (shipyard, bank, repair, customization) belongs to the Captain. Every player trades their own goods in the market.
- **First Mate:** longest-serving crew member, unless the Captain promotes another. On Captain disconnect, or "Leave Crew" while docked, ownership (chest, Wood Pool) passes to the First Mate.
- **Passing ownership:** the Captain may transfer ownership to any crew member at any time, with a role swap.
- **Joining, leaving, discharging:** a crew member can leave, or be discharged by the Captain, only while docked. A leaving player keeps their goods, but must fit them in a Sloop (25) or auto-sell the excess at the dock's market price; a leaving player never takes chest gold.

### 4.4 Asset Ownership and Sinking

| Asset | Owner | On sinking | On player leaving crew |
|---|---|---|---|
| Personal carried gold | Player | 80% to crate, respawn with 20% | Keeps all |
| Personal goods | Player | Converted at 80% of item floor price to crate gold; owner respawns with none | Keeps goods (hold limits apply) |
| Banked gold | Registered account | Protected | Unchanged |
| Ship Gold Chest | Ship / Captain | 80% to crate, 20% lost | Stays with ship |
| Wood Pool | Ship | 100% to crate | Stays with ship |
| Ship upgrades | Hull | Lost | Stay with ship |
| Cosmetics | Account | Protected | Unchanged |

- **Item floor price** = minimum price of that commodity across all islands in the session config, computed at boot. It is deterministic and needs no per-purchase history. Goods that have no catalog entry anywhere are invalid and rejected at config load.
- Crate gold is hookable by any ship (75% to the player who hooked, 25% to their Captain; 100% to the Captain if the Captain hooked).
- Respawn: fresh Sloop, `5 Wood`, 20% of personal gold, no goods.

### 4.5 Docking State Machine (server-owned)

```text
Sailing → DockingCountdown (5s) → FullyDocked → UndockingCountdown (5s) → Sailing
```
- **Docking** requires: inside an island's perimeter, off the 10s redock cooldown, **no hostile shot fired in the last 10s** (D4), and ship not sunk.
- `DockingCountdown`: velocity braked to zero, ship still vulnerable and collidable, `F` cancels.
- `FullyDocked`: invulnerable, non-colliding, cannot fire, rendered as an anonymous ghost hull. Market, shipyard and bank open.
- `UndockingCountdown`: identity revealed, invulnerable and unable to shoot.
- Interruptions: lethal damage → normal sinking; Captain/Helmsman disconnect during a countdown → countdown aborts (solo: D11 applies); island invalid → abort.
- Docked ships that lose their last occupant despawn; the chest gold returns to the former Captain's personal gold.
- All transactions are atomic: validate ownership, capacity, price and balance first, then commit all changes or none.

### 4.6 Hook Mechanic (D13)
Aim ring and reticle on the water at the camera look direction. Fire launches the hook; reel takes 0.5s; cooldown 3s; range 180. Targets are crates and chests only. No drive-by pickup. A crate claimed at an earlier server tick cannot be claimed again; a reel in progress is cancelled if another player claims first.

### 4.7 Repair
Hold `R` for a 1.5s cycle: consumes 1 Wood and restores a flat 25 HP, regardless of class. Damage does not interrupt the cycle; leaving the station or moving to a different action does.

### 4.8 Economy (M3 scope)
- Two islands and three commodities first (for example Molasses 40/110, Rum 120/60, Tobacco 70/150). Full ten-good catalog arrives in M6.
- Unified buy/sell price per island; infinite stock; prices fixed per session.
- Market prices are sent only while fully docked and not retained client-side.
- Wood costs a flat 20g at every island and occupies hold space.
- A player's goods count against the ship's hold; joining or buying is rejected if capacity would be exceeded. Items not traded at a dock appear in a "not traded here" list with a jettison option.
- Floor price (§4.4) is the only valuation used for sinking.

### 4.9 Bank, Accounts, Persistence (M4 scope)
- Session-only: ship, position, upgrades, carried gold, goods, Wood, crew, world events.
- Persistent: banked gold and account cosmetics.
- Bank: registered players only, configurable cap (default 10,000g), 10% deposit fee, 0% withdrawal fee, all operations in DB transactions.
- Guests carry gold but cannot bank; registering upgrades them in place (D9).

### 4.10 Disconnect (D11)
Solo ship becomes a hulk: 30s, or 60s if in combat in the last 10s. Reconnect inside the window returns control. After it expires: despawn if docked, sink into a crate otherwise. Crewed ships follow immediate First Mate succession (§4.3).

---

## 5. Wire Protocol

Little-endian. First byte is the opcode; the connection handshake carries a protocol version. Maximum packet sizes are enforced per opcode. Decoders reject truncated data, invalid enums, oversized strings and unknown opcodes, and are fuzzed.

| Opcode | Dir | Name | Payload |
|---|---|---|---|
| `0x00` | C→S | `CmdAuth` | `protocolVersion (u16)`, `tokenLen (u8)`, `token` |
| `0x01` | C→S | `CmdInput` | `seq (u32)`, `throttle (i8)`, `rudder (i8)`, `aimYaw (f32)`, `aimPitchDist (f32)`, `flags (u8: fire, hook, repairHeld, toggleDock)` = 15 B |
| `0x02` | C→S | `CmdPortAction` | `actionType (u8)`, `itemIdOrTargetId (u32)`, `quantityOrAmount (u32)` = **9 B** |
| `0x03` | C→S | `CmdChat` | `channel (u8)`, `len (u8)`, `utf8 (≤120)` |
| `0x04` | C→S | `CmdSocial` | `subType (u8: reqJoin, respondJoin, appointFirstMate, passOwnership, discharge, appointHelmsman, respondHelmsman, reclaimHelm, leaveCrew)`, `targetId (u32)`, `data[8]` = 14 B |
| `0x05` | C→S | `CmdAdminMod` | `actionType (u8)`, `targetUserId (u32)`, `value (u32)`, `reasonLen (u8)`, `reason` |
| `0x10` | S→C | `MsgWelcome` | player/ship ids, role, tick, world size, goods, islands, sandbars (no prices) |
| `0x11` | S→C | `MsgWorldSnapshot` | tick, `ackInputSeq`, self state (gold, bank, personal cargo, hold used/max, Wood, role, helm holder, station, anchor state/timers, reload/hook cooldowns), AOI ships/projectiles/crates |
| `0x12` | S→C | `MsgCombatEvent` | event type, source, target, x, z, gold, wood |
| `0x13` | S→C | `MsgLeaderboard` | every 2s, top carried gold, bounties |
| `0x14` | S→C | `MsgPortMarket` | only while docked: catalog and prices |
| `0x15` | S→C | `MsgChat` | sender, channel, role, name, clan tag, text |
| `0x16` | S→C | `MsgSocialEvent` | roster, ownership, helm and join events |
| `0x17` | S→C | `MsgAdminModEvent` | moderation notices |

`CmdPortAction` is 9 bytes (the v8 "10 bytes" was a spec error). `personalCargo` in the snapshot is per player, sized to the session's commodity count.

---

## 6. Repository Layout

```text
corsair-io/
├── .gitignore  Dockerfile  docker-compose.yml  README.md  dev.ps1
├── docs/                      # game-rules spec, protocol spec, concept art
├── server/
│   ├── go.mod
│   ├── cmd/server/main.go     # -config session.json
│   ├── config/session.example.json
│   └── internal/
│       ├── api/  config/  db/  game/  spatial/  protocol/
└── client/
    └── src/
        ├── lib/ { network/, three/, audio/, stores/ }
        └── routes/ { +page.svelte (game), editor/+page.svelte (session editor) }
```

---

## 7. Milestones

Dependency order, not calendar dates. Every milestone has a runnable build, passing CI, and a human playtest where playable.

### M0 — Foundation & Session Editor (P0)
**Outcome:** repeatable builds and an editor that produces a valid `session.json`.

Tasks
- [ ] `git init`, `.gitignore`, commit conventions, pinned Go/Node versions.
- [ ] CI: Go tests, client tests, lint, build.
- [ ] Dockerfile, compose file, `/api/health`.
- [ ] Game-rules doc and protocol spec in `docs/` (this plan, condensed and versioned).
- [ ] Protocol skeleton with versioning, size limits, malformed-packet tests, and shared fixtures (Go ↔ TypeScript).
- [ ] `session.json` schema: islands (id, name, x, z, radius, dock radius), sandbars, commodities and price matrix, bank cap, shipwreck interval, spawn rules; validator that also computes item floor prices.
- [ ] Editor page: edit islands, goods and prices; 2D map preview; validation errors inline; export, load, and launch instructions.
- [ ] Validator rejects: unreachable commodities, overlapping islands, missing price for a catalogued good.

Acceptance
- A fresh checkout builds and tests from documented steps.
- CI fails on a broken test.
- The editor round-trips a config and the server loads it identically.
- Protocol fixtures agree across languages; invalid packets are rejected safely.

### M1 — Sailing, Cannon & Hook (P0)
**Outcome:** two players in one world can sail, aim, shoot, and hook crates (no damage yet).

Server
- [ ] 20 Hz fixed loop with explicit tick timing.
- [ ] Sloop kinematics: throttle, rudder, drag, reverse; ship collision; island boundaries; sandbars.
- [ ] Input sequencing and validation.
- [ ] Player sessions, entity IDs, spatial grid AOI.
- [ ] Cannon firing with ±50° broadside cone, per-player reload, projectile flight (no damage).
- [ ] Hook state machine per D13 with crate entities and 120s lifetime.
- [ ] Disconnect hulk handling per D11.

Client
- [ ] SvelteKit shell, WebSocket manager, connection UI.
- [ ] Three.js ocean with visual-only waves, Sloop mesh, pitch/roll from wave height.
- [ ] Orbit camera, keyboard and mouse input, HUD (speed, heading, reload, hook).
- [ ] Remote interpolation; local prediction only if responsiveness needs it.
- [ ] Aim cone and hook range indicators.

Tests
- [ ] Movement, turning, collision, invalid input, stale sequence, duplicate commands.
- [ ] Cone enforcement and reload bypass attempts.
- [ ] Hook contention: two simultaneous claims award once.
- [ ] 2-client integration test; 10-minute soak.

Acceptance: two people can sail, fire at crates, and hook them without desync; server stable.

### M2 — PvP Combat & Sink/Respawn Loop (P0)
- [ ] Damage, hull HP, sinking, wreck crate, respawn.
- [ ] Spawn protection (5s, ends on fire) and far-from-players respawn.
- [ ] Docking-block rule: no docking within 10s of a hostile shot (placeholder island for tests).
- [ ] Hit effects, sinking animation, health UI.
- [ ] Simple AI Sloop as test target.
- [ ] Headless multi-client combat scenarios; simultaneous hits, sinking mid-action, repeated fire, double-claim crate.

Exit gate: two human players fight, sink each other, and want another round.

### M3 — Trading & Cargo (P1)
- [ ] Two islands, docking state machine per §4.5.
- [ ] Three commodities, island catalogs, unified prices, atomic market transactions.
- [ ] Per-player inventory with ship hold capacity check; Wood purchase.
- [ ] Floor-price sinking conversion; crate contents.
- [ ] Single Sloop upgrade track (hull, speed) as gold sink.
- [ ] Tests: over-capacity, off-catalog, repeated buys, simultaneous transactions, disconnect during dock, sinking with mixed goods.

Exit gate: trading creates real risk against PvP.

### M4 — Bank & Persistence (P1)
- [ ] Registration/login (bcrypt cost 12), guest → registered upgrade in place.
- [ ] Bank with cap, fee, and DB transactions; cosmetic unlocks.
- [ ] Session boundary and startup/shutdown policy; restart recovery tests.
- [ ] Tests: cap boundary, duplicate or concurrent requests, failed transaction rollback, guests blocked.

Exit gate: banked gold and cosmetics survive restart; session state does not.

### M5 — Crew Cooperation (P1)
- [ ] Occupants, stations, 1.0s manning delay, per-player reload.
- [ ] Captain firing rule; Helmsman appoint/accept/reclaim/replace and all return rules (§4.3).
- [ ] First Mate designation and succession; passing ownership; join/leave/discharge with goods rules.
- [ ] Shared Wood Pool and repair cycle.
- [ ] Crew roster UI, station diagram, helm indicators.
- [ ] Tests: full stations, concurrent joins, Helmsman disconnect, Captain disconnect with Helmsman, leaving with goods, ownership transfer, four-client fight and repair.

Exit gate: crews of 3–4 play reliably under disconnects and adversarial command sequences.

### M6 — Expansion & Public Alpha Readiness (P2)
- [ ] Remaining ship classes with balance pass; draft effects; 10 commodities with regional price generation; stat budgets.
- [ ] Shipyard, trade-in validation, customization.
- [ ] Shipwreck events and bounties, only after the reward loop is stable.
- [ ] Chat (Local, Crew, Global; Clan later), moderation, rate limits, admin controls.
- [ ] Onboarding, reconnect UX, telemetry.
- [ ] Load tests and workload-based AOI benchmarks.
- [ ] Deployment guide, backup/restore, health checks.

Exit gate: external testers report gameplay feedback instead of setup failures.

---

## 8. Definition of Done (every feature)
1. **Correctness:** unit tests cover normal, boundary, and invalid cases.
2. **Integration:** at least one test exercises the real server path.
3. **Multiplayer:** shared state verified with 2+ independent clients.
4. **Exploit resistance:** duplicated, out-of-order and unauthorised actions create no advantage.
5. **Reliability:** disconnects and interrupted operations don't corrupt state.
6. **Playability:** a human can use it and understand the result.
7. **Docs and CI:** rules recorded, all checks green.

## 9. Test Strategy
- **Unit:** Go table-driven tests for movement, combat, docking, economy, crew; client tests for codec, interpolation, and UI stores.
- **Integration:** simulated WebSocket clients against a real server; network faults.
- **Adversarial:** duplicate commands, stale sequences, invalid IDs, over-capacity, station hopping, double hooks, helm hijacking, concurrent purchases.
- **Performance:** tick time, AOI at several densities, serialization, allocation rates, latency percentiles; budgets set from measurement.
- **Playtests:** after each playable milestone, two humans, five questions: Was sailing responsive? Was the combat outcome clear? Were there meaningful choices? Were gains and losses understandable? Did they want another round?

## 10. Immediate Backlog
1. [ ] Condense §2 and §4 into `docs/game-rules.md` and `docs/protocol.md`.
2. [ ] Repository, Go skeleton, SvelteKit client, CI.
3. [ ] `session.json` schema, validator, and editor page.
4. [ ] Protocol fixtures and codecs.
5. [ ] 20 Hz Sloop simulation, then two browser clients.
6. [ ] Cannon and hook, then M2 combat.

## 11. Known Open Items (not yet decided)
- Exact AI ship behavior beyond "test dummy".
- Chat rate limits and moderation scope before M6.
- Clan system (deferred; friendly fire stays on when added).
- Whether floor price should be visible to players in the UI.
- Balancing numbers (speeds, damage, reload) are placeholders for M1/M2 tuning.

