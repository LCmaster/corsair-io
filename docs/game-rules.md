# Corsair.io Game Rules Reference (v1.0)

This document is the authoritative quick-reference for gameplay mechanics and simulation rules in Corsair.io. It is derived from [implementation_plan.md](../implementation_plan.md).

---

## 1. Core Principles

- **PvP-First:** Naval combat is the heart of the game. Trading, resource collection, and island visits provide economic progression and tactical incentives to enter perilous waters.
- **Server Authoritative:** The Go simulation runs at 20 Hz (50 ms ticks). Movement, ballistics, damage, inventory, and transactions are calculated strictly on the server.
- **Planar 2D Physics:** Movement, steering, collision, and projectile arcs are simulated in a flat 2D plane ($x, z$). Wave displacement, pitch, and roll are client-side visual effects.

---

## 2. Ships & Stations

### 2.1 Ship Classes & Capacities

| Ship Class | Cannons (per side) | Max Occupants | Base Hull HP | Top Speed | Turn Rate |
|---|---|---|---|---|---|
| Sloop | 1 (1 Port, 1 Stbd) | 2 (1 Captain/Helm + 1 Cannon) | 100 | 14.0 u/s | 1.8 rad/s |
| Brigantine | 2 (2 Port, 2 Stbd) | 3 (1 Captain/Helm + 2 Cannons) | 220 | 12.0 u/s | 1.3 rad/s |
| Galleon | 4 (4 Port, 4 Stbd) | 5 (1 Captain/Helm + 4 Cannons) | 450 | 10.0 u/s | 0.9 rad/s |

### 2.2 Stations & Helm Delegation
- **Occupancy Rule:** $\text{maxOccupants} = \text{cannonStationCount} + 1$ (the Helm).
- **Captain Authority:** The ship owner is the Captain. The Captain can steer the ship or appoint an occupant as **Helmsman**.
- **Delegation Protocol:**
  - Captain appoints an occupant via `CmdSocial(AppointHelmsman)`.
  - Nominee accepts via `CmdSocial(RespondHelmsman, Accept)` and swaps into the helm seat.
  - Helmsman gains exclusive control over throttle, rudder, and port docking requests.
  - The Captain may reclaim the helm instantly at any time via `CmdSocial(ReclaimHelm)` without requiring crew consent.

---

## 3. Combat, Sinking & Loot

### 3.1 Cannons & Ballistics
- Cannons fire solid shot with 3-second reload cooldowns.
- Projectiles travel with simulated parabolic arcs; hits apply direct hull damage to enemy ships.

### 3.2 Grappling Hook
- Thrown hook attaches to enemy vessels within range.
- Hooked ships have relative speed dampened, enabling broadside boarding and close-range combat.

### 3.3 Sinking & Cargo Conversion
- When hull HP reaches `0`, the ship sinks and spawns a floating crate.
- **Cargo-to-Gold Conversion:** Commodities in hold immediately convert to gold at **80% of the commodity's session floor price** (the lowest purchase price across all islands in the session configuration).
- Floating crates can be scooped up by any surviving vessel.

### 3.4 Spawn Protection & Docking Protection
- **Spawn Immunity:** Freshly spawned ships enjoy 5 seconds of invulnerability. Firing cannons or grappling immediately revokes immunity.
- **Last-Hit Rule:** A ship cannot dock at an island port if it has fired or taken cannon fire within the last 10 seconds.

---

## 4. Trading, Economy & Bank

### 4.1 Commodities & Inventory
- Commodities are owned per-player. Total ship cargo is the sum of occupants' commodities plus shared ship repair wood.
- Island ports trade commodities according to their static catalog and local pricing matrix.

### 4.2 Safe Harbor & Banking
- Each island port offers a personal Vault. Players can deposit gold up to the session `BankCap`.
- Gold deposited in the Vault is secure across play sessions and immune to sinking losses.

---

## 5. Disconnects & Succession

- **Hulk Timer:** When a player disconnects, their ship persists as an idle "hulk" for 30 seconds (extended to 60 seconds if in active combat within the last 10 seconds).
- **Crew Succession:** If the Captain disconnects permanently while crew remains aboard, the First Mate (highest-tenure occupant) is promoted to Captain.


---

## 6. Map & Minimap

- **Coordinate frame:** the world is `[0, worldSize]` on both axes with the origin at the south-west corner. Islands, sandbars, spawns, the buoy perimeter and physics all use this frame.
- **Static terrain:** islands (named, with dock radius), sandbars and the world border are sent once in `MsgWelcome` and are always visible on the map.
- **Fog of war:** other ships, crates and projectiles are only present in a client's snapshot inside the server detection radius (`sim.DetectionRadius` = 500 units, the snapshot AOI; mirrored client-side as `DETECTION_RADIUS`). Enforcement is server-side, so a modified client cannot see further.
- **Local radar:** a north-up (never rotating) circular minimap. The own ship icon rotates with heading. Range equals the detection radius.
- **World chart:** `M` toggles a large semi-transparent chart of the whole world with island names and dock rings. The game keeps running and aiming/firing remain active.
- **Markers:** own ship (heading arrow), hostile ships (red), crates, islands, sandbars, border. There are no allies yet.
