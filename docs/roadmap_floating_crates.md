# Corsair.io — Floating Crates & Ocean Flotsam System Specification & Roadmap

> **Specification Reference:** Aligned with `docs/game_design_document.md`, `docs/game_mechanics.md`, and the `/grill-me` architectural design interview.  
> **Scope:** Comprehensive design and technical roadmap for ambient ocean flotsam, combat loot drops, Gerstner wave buoyancy physics, dedicated salvage grappling hook mechanics, and the server-wide **Golden Treasure Crate** world event.

---

## 1. System Overview & Core Mechanics

```mermaid
flowchart TD
    subgraph WorldSpawner ["Server World Spawner (20 Hz)"]
        PopCheck{"Active Ambient Crates < 250?"}
        SpawnAmbient["Spawn Ambient Crate (Random Ocean Coords)"]
        GoldenTimer{"Golden Crate Timer Elapsed?"}
        SpawnGolden["Spawn Golden Crate (5,000 - 10,000 Gold) + Broadcast"]
        PopCheck -->|Yes| SpawnAmbient
        GoldenTimer -->|Yes| SpawnGolden
    end

    subgraph CombatSystem ["Combat Simulation"]
        ShipSink["Ship Health == 0"]
        SpawnCombatCrate["Spawn Combat Loot Crate (Drops 100% Onboard Gold & Wood)"]
        ShipSink --> SpawnCombatCrate
    end

    subgraph PhysicsLoop ["Kinematics & Ocean Physics"]
        Drift["Gentle Swell Drift (~0.3 m/s along Gerstner heading ~28°)"]
        WaveBob["4-Harmonic Gerstner Buoyancy (Vertical Bob + Tilt)"]
        Repulsion["Hull Bump Repulsion & Shoreline Clamp"]
        Drift --> Repulsion
        WaveBob --> Repulsion
    end

    subgraph Interaction ["Player Interaction"]
        HookAim["Aim Salvage Hook (Hotkey 2 / Snap Reticle)"]
        HookFire["Fire Grapple Hook (Max Range 70m)"]
        ReelIn["Deterministic Reel-In (0.45s) -> Add Gold/Wood + Floating Toast"]
        HookAim --> HookFire --> ReelIn
    end

    SpawnAmbient --> PhysicsLoop
    SpawnGolden --> PhysicsLoop
    SpawnCombatCrate --> PhysicsLoop
    PhysicsLoop --> HookAim
    ReelIn -->|Golden Crate Collected| ResetGoldenTimer["Reset Timer for Next Golden Crate Event"]
```

---

## 2. Detailed Specifications

### 2.1 Crate Classifications & Visuals
1. **Normal Ambient Flotsam & Combat Crates:**
   - **Visual Model:** Stylized wooden shipping crate with iron corner brackets and dark wood planks, replacing the temporary plain cube.
   - **Buoyancy Physics:** Physically samples the 4-harmonic Gerstner wave spectrum at its $(x, z)$ position, realistically bobbing up/down and pitching/rolling in sync with ocean swells.
   - **Ocean Drift:** Drifts gently with the oceanic current ($\sim 0.3\,\text{m/s}$ along heading $\approx 28^\circ$).
   - **Hull Interaction:** Ship hulls gently push crates aside on contact; does **not** auto-collect on ramming.
   - **Loot Table:**
     - Ambient Flotsam: $10\text{--}60$ Gold, $2\text{--}12$ Wood planks.
     - Combat Drops: $100\%$ of the sunken ship's onboard gold and wood stock.
   - **Lifespan:** Ambient crates float for $180\,\text{seconds}$ before waterlogging and sinking (automatically replenished to maintain the 250 total). Combat crates float for $180\,\text{seconds}$.

2. **👑 Golden Treasure Crate (Server-Wide Event):**
   - **Visual Model:** Gilded royal treasure chest with gleaming gold leaf banding, brass padlocks, and a subtle shimmering particle aura.
   - **Value:** Highly coveted treasure containing between **$5,000$ and $10,000$ Gold**!
   - **Event Broadcast:** Spawning broadcasts an archipelago-wide alert banner at the top of all players' HUDs:  
     `"👑 A sunken treasure has surfaced in uncharted waters!"`
   - **Cartographic Tracking:** Marked on both the **Radar Minimap** and the **Carta Marina World Chart (`M`)** with a distinctive **Red "X" Marker**.
   - **Lifespan & Cadence:** Remains floating indefinitely until an intrepid crew hooks and reels it in. The moment it is collected, an archipelago broadcast proclaims who claimed the treasure, and a new cooldown timer (e.g. 15 minutes) starts for the next Golden Crate event.

---

### 2.2 Dedicated Salvage Hook Mechanics
- **Hook-Only Retrieval:** In accordance with high-skill naval gameplay, crates can **only** be claimed via the Salvage Grappling Hook (`Hotkey [2]`).
- **Snag & Reel:** Aiming within the $70\,\text{m}$ range ring highlights the crate. Firing connects the braided hawser and reels the crate into the ship's hold over $0.45\,\text{seconds}$.
- **Contention Resolution:** When multiple ships grapple the same crate simultaneously, the server's authoritative `ResolveHookContention` algorithm deterministically awards the loot to the closest vessel, releasing other hooks with a snap.
- **Audio & Visual Feedback:**
  - Golden loot float popup above ship (`+X Gold`, `+Y Wood`).
  - Satisfying coin pouch jingle and timber creak sound effects.

---

## 3. Implementation Plan & File Matrix

| File | Layer | Planned Changes |
| :--- | :--- | :--- |
| `server/internal/sim/world.go` | Sim Engine | Extend `CrateEntity` with `IsGolden bool` flag and `Type uint8`. Ensure spatial grid tracks crate positions. |
| `server/internal/sim/crate.go` | Sim Engine | Implement ambient population manager maintaining 250 active crates. Implement drift kinematics ($\approx 0.3\,\text{m/s}$), island clearance validation, and Golden Crate event scheduler. |
| `server/internal/sim/cannon.go` | Sim Engine | On ship sinking, spawn combat crate with full onboard gold and wood. |
| `server/internal/protocol/server_messages.go` | Protocol | In `MsgWorldSnapshot` or `MsgCombatEvent`, add `IsGolden` flag or crate type to `CrateSnapshot` so client knows when to render the red 'X' and gilded model. |
| `client/src/lib/game/scene/SceneManager.ts` | Client 3D | Replace primitive box geometry with stylized `WoodenCrateMesh` and `GoldenCrateMesh`. Sample `sampleWaveHeight` and wave normal for buoyant pitch/roll bobbing. |
| `client/src/lib/components/game/Minimap.svelte` | Client HUD | Render subtle small amber pings for normal crates within 500m AOI, and a prominent animated **Red 'X' Marker** for the Golden Crate. |
| `client/src/lib/components/game/WorldChart.svelte` | Client HUD | Render the **Red 'X'** treasure marker on the Carta Marina antique full-world chart. |
| `client/src/routes/play/+page.svelte` | Client HUD | Display global top banner alert when a Golden Crate surfaces or is claimed. |

---

## 4. Phase-by-Phase Roadmap

### Phase 1: Server Flotsam Spawner & Golden Crate Event
- [x] **S1.1: Ambient Population Loop (`server/internal/sim/crate.go`)**
  - Continuous ocean population check at 20 Hz: maintains target count of 250 crates across navigable waters ($[200\,\text{m}, \text{worldSize} - 200\,\text{m}]$).
  - Clearance checking: Crates only spawn in open water, maintaining $> R_{\text{island}} + 80\,\text{m}$ clearance from all island centers.
- [x] **S1.2: Crate Ocean Drift Kinematics**
  - Apply gentle drift velocity vector $\mathbf{v}_{\text{drift}} = (0.26, 0.14)\,\text{m/s}$ (heading $\approx 28^\circ$, matching Gerstner wave propagation).
  - Clamp coordinates to world boundaries with soft repulsion from island shorelines.
- [x] **S1.3: Golden Crate Event State Machine**
  - Background timer (15 minutes). When elapsed, spawns a single Golden Crate ($5,000\text{--}10,000$ Gold) at a random deep-water location.
  - Golden Crate does not expire on a timer; it stays until collected.
  - Collection resets the timer for the subsequent event.
- [x] **S1.4: Unit Tests (`server/internal/sim/crate_test.go`)**
  - Verify population replenishment up to 250.
  - Verify Golden Crate spawn, value range ($5,000\text{--}10,000$), persistence, and timer reset on collection.

---

### Phase 2: Protocol Synchronization
- [x] **P2.1: Crate Snapshot Protocol Update**
  - Extend `CrateSnapshot` in `server/internal/protocol/server_messages.go`:
    ```go
    type CrateSnapshot struct {
        Id       uint32
        X        float32
        Z        float32
        Value    uint32 // Gold amount
        Flags    uint8  // bit 0: isGolden
    }
    ```
  - Update `client/src/lib/network/decoders.ts` to decode `isGolden`.
  - Maintain backwards-compatible binary packing and update protocol tests.

---

### Phase 3: Three.js Buoyant Crates & Visual Models
- [x] **C3.1: Stylized Wooden Crate & Gilded Chest Geometry**
  - Create dedicated mesh generators in `client/src/lib/game/scene/CrateMesh.ts`:
    - **Wooden Crate:** 6-sided wooden plank texture/geometry with iron corner braces and rivets.
    - **Golden Crate:** Ornate treasure chest geometry with rounded lid, golden filigree, brass padlock, and subtle ambient particle glint.
- [x] **C3.2: Gerstner Wave Buoyancy Synchronization**
  - In `SceneManager.ts`, update active crate meshes every frame:
    - Sample $Y = \text{sampleWaveHeight}(X, Z, \text{time}) + Y_{\text{offset}}$.
    - Sample wave normal vector $\mathbf{n}$ and align crate rotation quaternion so the crate tilts and pitches realistically with wave crests.

---

### Phase 4: Radar, Carta Marina & Event Broadcasts
- [x] **C4.1: Red 'X' Marker on Minimap & Carta Marina**
  - In `Minimap.svelte`, render a stylized Red 'X' with a subtle pulsing glow when a Golden Crate is present in the world.
  - In `WorldChart.svelte`, plot the Red 'X' on the antique parchment map with text label `"👑 Royal Treasure"`.
- [x] **C4.2: Archipelago Event Announcement Banner**
  - In `+page.svelte`, trigger an animated banner when a Golden Crate appears:
    `"👑 A sunken treasure has surfaced in the archipelago!"`

