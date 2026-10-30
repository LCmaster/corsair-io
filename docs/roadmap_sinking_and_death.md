# Corsair.io — Sinking Sequence, Loot Dispersion & Death Loop Roadmap

> **Specification Reference:** Aligned with the `/grill-me` design interview on October 30, 2026.  
> **Scope:** Full-stack implementation of enlarged crate models, server-authoritative multi-crate shipwreck loot dispersion, 3D floating damage billboards, dramatic $2.0\,\text{s}$ nose-dive sinking physics/FX, and the player death loop (10-second countdown, open-sea respawn with $5.0\,\text{s}$ invulnerability, and lobby exit).

---

## 1. System Architecture & Lifecycle

```mermaid
flowchart TD
    subgraph Combat ["Naval Combat & Sinking"]
        Hit["Cannonball Impact"] -->|Base Damage 25| DmgNum["Floating Billboard: -25 (Rising & Fading)"]
        Hit -->|Hull Health <= 0| Sunk["CombatEventShipSunk (0x02)"]
    end

    subgraph Loot ["Authoritative Loot Dispersion"]
        Sunk --> MultiCrate["sim.SpawnShipwreckCrates: max 100g / crate in 15m radius"]
        MultiCrate --> BobUp["Client Three.js: Subsurface Bob-Up over 1.0s"]
    end

    subgraph SinkingFX ["Cinematic Sinking Sequence (2.0s)"]
        Sunk --> NoseDive["Detached Wreck Mesh: Bow-Down Tilt ~90°, Descent -18m"]
        NoseDive --> SplashFX["Plunge Foam & Bubble Vortex FX"]
        NoseDive --> CamTrack["Camera Smooth Pullback & Focus"]
    end

    subgraph DeathLoop ["Death & Respawn Loop"]
        NoseDive -->|At 2.0s| DeathModal["DeathScreenModal.svelte (Gothic Parchment)"]
        DeathModal -->|Press ESC| ExitLobby["Disconnect & Return to Captain's Commission"]
        DeathModal -->|10s Countdown Reaches 0| Respawn["Authoritative Open-Sea Respawn (Safe distance, 5s invulnerability)"]
    end
```

---

## 2. File Change Matrix

| File | Layer | Planned Changes |
| :--- | :--- | :--- |
| `docs/roadmap_sinking_and_death.md` | Docs | Create implementation roadmap tracking all phases and checklist items. |
| `client/src/lib/game/scene/CrateMesh.ts` | Graphics | Scale crate mesh geometries by $1.8\times$ ($2.4\,\text{m} \to 4.32\,\text{m}$ for flotsam, $3.2\,\text{m} \to 5.76\,\text{m}$ for golden chest). Adjust buoyancy waterline and grappling hook ring offsets. |
| `server/internal/sim/cannon.go` | Sim Engine | In `StepProjectiles`, update ship sinking logic: partition carried gold into clusters where each crate contains at most $100\,\text{Gold}$ ($N = \max(1, \lceil \text{bounty} / 100 \rceil)$) scattered randomly in a $[3.0, 15.0]\,\text{m}$ radius around the wreck. Partition carried wood across crates. |
| `server/internal/sim/respawn.go` (new) | Sim Engine | Implement `RespawnShip(world, shipID)`: locate an open-water point at least $400\,\text{m}$ away from hostile ships and island shorelines, restore full hull integrity, grant $5.0\,\text{s}$ invulnerability timer, and reset speed/throttle. |
| `server/internal/protocol/messages.go` | Protocol | Add `ShipFlagInvulnerable = 1 << 2` (`0x04`) to `ShipFlag` constants so clients render the golden shimmering invulnerability shield during the 5s grace period. Add `CmdRespawn` opcode or flag if client-triggered. |
| `client/src/lib/game/scene/DamageBillboard.ts` (new) | Graphics | Dynamic sprite-based 3D billboard system rendering bold crimson-amber pirate numerals (`-25`) rising upward $5\,\text{m}$ and fading over $1.2\,\text{s}$, visible to all players in range. |
| `client/src/lib/game/scene/SinkingWreck.ts` (new) | Graphics | Dedicated manager for sinking vessel meshes: clones sinking ship geometry, animates a $2.0\,\text{s}$ progressive $90^\circ$ bow-down pitch and $-18\,\text{m}$ plunge with bubble burst particles and waterline foam rings. |
| `client/src/lib/game/scene/SceneManager.ts` | Graphics | Integrate `DamageBillboard` on `CombatEventCannonHit`. Integrate `SinkingWreck` on `CombatEventShipSunk`. Trigger crate subsurface bob-up animation ($1.0\,\text{s}$ emergence). |
| `client/src/lib/components/game/DeathScreenModal.svelte` (new) | Client UI | Dark vignette and weathered gothic parchment death screen displaying "SHIP SUNK", live $10\,\text{s}$ countdown timer ("You will respawn in 10s..."), and "Press [ESC] to return to Lobby" button. |
| `client/src/routes/play/+page.svelte` | Client Main | Wire death sequence state machine: on self sunk, trigger 2.0s camera tracking, mount `DeathScreenModal`, handle ESC lobby disconnect, and listen for respawn snapshot. |

---

## 3. Phase-by-Phase Implementation Plan

### Phase 1: Enlarged Crate Scale & Authoritative Multi-Crate Dispersion
- [x] **1.1: Scale Crate Geometries by 1.8x**
  - Update `CrateMesh.ts` dimensions:
    - Flotsam crate: $4.32 \times 4.32 \times 4.32\,\text{m}$.
    - Golden chest: $5.76 \times 2.88 \times 3.60\,\text{m}$.
  - Update top iron ring position and buoyancy waterline offset to align with 1.8x scale.
  - Update unit tests in `crate_mesh.test.ts`.
- [x] **1.2: Server Authoritative Multi-Crate Dispersion (`sim/cannon.go`)**
  - When a ship sinks:
    $$\text{numCrates} = \max\left(1, \left\lceil \frac{\text{bounty}}{100} \right\rceil\right)$$
  - Scatter crates in polar coordinates $(r, \theta)$ where $r \in [3.0, 15.0]\,\text{m}$ and $\theta = 2\pi i / \text{numCrates} + \text{jitter}$.
  - Distribute gold and wood evenly across crates, clamping each crate's gold to $\le 100$.
  - Add unit tests in `cannon_test.go` and `port_test.go`.

### Phase 2: Floating 3D Damage Billboards
- [x] **2.1: Implement `DamageBillboard.ts`**
  - Canvas-backed sprite texture generation with stylized pirate typography: bold outlined text (`-25`) in crimson `#ef4444` with gold core `#fef08a`.
  - Upward floating velocity with deceleration, expanding slightly and fading alpha over $1.2\,\text{s}$.
- [x] **2.2: Wire Cannon Hit Events in `SceneManager.ts`**
  - On `CombatEventCannonHit`, spawn billboard at impact coordinates $(x, z)$.

### Phase 3: Dramatic 2.0s Nose-Dive Sinking Sequence
- [x] **3.1: Implement `SinkingWreck.ts`**
  - Detach mesh upon `CombatEventShipSunk` so removal from server snapshot does not cause instant disappearance.
  - Animate over $2.0\,\text{s}$:
    - Pitch: $0^\circ \to 90^\circ$ bow-down nose dive ($\text{rotation.x}$ or local pitch).
    - Elevation: $Y = 0 \to -18\,\text{m}$ below waterline.
    - Waterline plunge foam ring and bubble particle emission.
- [x] **3.2: Subsurface Crate Emergence**
  - Newly spawned shipwreck crates bob up from $Y = -6\,\text{m}$ to surface waterline over $1.0\,\text{s}$.

### Phase 4: Death Screen, Respawn Countdown & Invulnerability
- [x] **4.1: Server Open-Sea Respawn & Invulnerability**
  - Implement `sim/session.go`:
    - Find random safe coordinate $(x, z)$ with $\ge 400\,\text{m}$ clearance from islands and enemies.
    - Set $5.0\,\text{s}$ invulnerability timer (`ShipFlagInvulnerable = 0x04`). While invulnerable, damage and collisions are ignored.
- [x] **4.2: Implement `DeathScreenModal.svelte`**
  - Fades in after $2.0\,\text{s}$ sinking sequence.
  - Displays "YOU DIED" gothic banner.
  - Live $10\,\text{s}$ countdown bar/number.
  - "Press [ESC] to return to Lobby" button.
- [x] **4.3: Integrate into `+page.svelte`**
  - Handle death camera smoothly tracking the sinking wreck, countdown progression, respawn trigger, and lobby return.

### Phase 5: Verification & Testing
- [x] Automated client tests (`npm test` in `client`: 135/135 tests passing).
- [x] Automated server tests (`go test ./...` in `server`: all packages passing).
- [x] Full build & daemon verification.
