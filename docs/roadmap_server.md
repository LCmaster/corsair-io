# Corsair.io — Server Chronological Roadmap

> **Document Scope:** Complete chronological record of all server-side architecture, physics simulation, networking protocol, combat engineering, and backend roadmaps.

---

## Chronological Milestone Log

```mermaid
flowchart TD
    S0["Milestone 0: Go Server Scaffold<br/>20 Hz Tick Loop, WebSockets, Planar Physics"] --> S1["Milestone 1: Network Engine & AOI<br/>Binary Packets, Spatial Hashing, Snapshot Delta, Testkit"]
    S1 --> S2["Milestone 2: Combat & 360° Ballistics<br/>Omnidirectional Firing, Parabolic Ballistics, Hit Registration"]
    S2 --> S3["Milestone 3: World & Collision Simulation<br/>Island Ports, Sandbar Grounding, Buoy Perimeter Physics"]
    S3 --> S4["Milestone 4: Crew, Economy & Sinking<br/>Helmsman Delegation, Floating Crate Conversion, Hulk Timers"]
    S4 --> S5["Milestone 5: Dynamic Economy & NPC Routes<br/>Commodity Market, Trading AI, Kraken World Event"]
```

---

### Milestone 0: Core Architecture & Simulation Loop (Completed)
- **Go Project Scaffold:** Clean architecture (`cmd/server`, `internal/app`, `internal/sim`, `internal/protocol`, `internal/wsapi`).
- **20 Hz Authoritative Loop:** Strict $50\,\text{ms}$ fixed-delta simulation loop decoupling network transport from physical updates.
- **Planar 2D Physics:** Linear acceleration, hydrodynamic drag, and angular steering torque on a flat $[0, \text{worldSize}]$ grid.
- **WebSocket Gateway:** Low-latency binary WebSocket handling with connection lifecycle hooks.

---

### Milestone 1: High-Performance Networking & Spatial Partitioning (Completed)
- **Binary Network Serialization:** High-efficiency binary encoders and decoders eliminating JSON overhead (`protocol/`).
- **Area-of-Interest (AOI) Spatial Hashing:** 
  - Authoritative $500\,\text{m}$ detection bubble (`sim.DetectionRadius = 500.0`).
  - Entities outside a player's AOI are stripped from outgoing snapshots, enforcing hardware-level anti-cheat and fog of war.
- **Snapshot Broadcasting:** Compressed delta snapshots transmitted to connected clients every tick.
- **Testkit Simulation Harness:** Comprehensive headless test suite running deterministic simulation scenarios without network dependencies (`internal/testkit`).

---

### Milestone 2: Combat Simulation & 360° Omnidirectional Firing (Completed)
- **360° Omnidirectional Cannons:** Refactored cannon firing logic from fixed broadsides to full $360^\circ$ aim vectors (`cannon.go`, `cannon_test.go`).
- **Parabolic Ballistic Simulation:** Server-side trajectory integration modeling time-of-flight, gravity, and shell velocity ($45\,\text{u}/\text{s}$).
- **Hit Detection & Damage:** Circular hull intersection testing validating cannonball impacts against ship bounding radii, deducting $10\,\text{HP}$ base damage on confirmed hits (upgradeable).
- **Reload Verification:** Anti-cheat enforcement of a strict $2.0\,\text{second}$ base cooldown per cannon shot (upgradeable).

---

### Milestone 3: World Geometry, Hazards & Perimeter (Completed)
- **Static World Geometry Initialization:** Server broadcasts island and sandbar coordinates in `MsgWelcome`.
- **Terrain Collisions:** Elastic hull deflection against island coasts and shallow sandbanks to prevent boundary clipping.
- **Buoy Perimeter Enforcement:** Boundary physics constraining ships within the $6000\,\text{m} \times 6000\,\text{m}$ naval arena.

---

### Milestone 4: Crew Stations, Economy & Sinking Logistics (Completed)
- **Helm Delegation Protocol:**
  - Captain appoints an occupant as Helmsman via `CmdSocial(AppointHelmsman)`.
  - Nominee confirms via `CmdSocial(RespondHelmsman, Accept)` to gain steering authority.
  - Captain retains instant revocation rights (`CmdSocial(ReclaimHelm)`).
- **Sinking & Cargo Conversion:**
  - When hull HP reaches `0`, the vessel is decommissioned and a floating loot crate is spawned.
  - Held commodities convert into floating gold at **80% of the session floor price**.
- **Tactical Timers:**
  - **Spawn Invulnerability:** 5 seconds of damage immunity for newly spawned ships (revoked immediately on firing).
  - **Combat Lockout:** 10-second docking lockout after dealing or receiving damage.
  - **Disconnect Hulk Timer:** Ships persist for 30 seconds (60 seconds if in active combat) before despawning.
  - **Captaincy Succession:** First Mate promotion when Captain disconnects permanently.

---

## Future Server Milestones

### Milestone 5: Dynamic Economy & Island Commodity Trading (Upcoming)
- [ ] **Commodity Catalog & Price Matrix:** Server-driven pricing model with localized supply and demand across island ports (Rum, Spices, Silk, Timber, Iron).
- [ ] **Cargo Hold Inventory Management:** Authoritative occupant inventory tracking and trade post transaction validation.
- [ ] **Persistent Island Vaults:** Redis/PostgreSQL backend storing deposited player gold across play sessions.

### Milestone 6: AI-Driven NPC Maritime Traffic
- [ ] **Merchant Convoys:** Scripted NPC trading vessels traveling between island ports carrying high-value cargo.
- [ ] **Naval Patrol Cutters:** Hostile NPC pirate sloops engaging players in contested waters.
- [ ] **Flock Navigation & Steering Behaviors:** Obstacle avoidance around islands, reefs, and shoals.

### Milestone 7: World Boss Event — The Kraken
- [ ] **Dynamic Oceanic Event Trigger:** Server initiates a world event darkening skies and spawning the legendary sea beast in the central deep trench.
- [ ] **Multitask Tentacle AI:** Independent tentacle colliders capable of wrapping ship hulls, slinging cannon shot, and dragging ships into the deep.
- [ ] **Cooperative Loot Distribution:** Shared bounty crates rewarded to participating crews upon defeat.

