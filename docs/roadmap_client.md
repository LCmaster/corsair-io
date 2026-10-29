# Corsair.io — Client Chronological Roadmap

> **Document Scope:** Complete chronological record of all client-side milestones, architectural developments, graphics overhauls, and future engineering goals.

---

## Chronological Milestone Log

```mermaid
flowchart TD
    M0["Milestone 0: Prototype Engine<br/>Three.js, Canvas, Input, Basic Sloop"] --> M1["Milestone 1: Networked Simulation<br/>Binary Decoders, CSP, Snapshot Interpolation, Minimap"]
    M1 --> M2["Milestone 2: Combat & Camera System<br/>Locked-Pitch Chase Cam, Sail Fading, 360° Aim Arc"]
    M2 --> M3["Milestone 3: World Visual Overhaul<br/>Gerstner Ocean, Bathymetric Seabed, Sandbars, Reefs, Islands"]
    M3 --> M4["Milestone 4: Visual Polish<br/>Masthead Health Bar, Layered Billboard Clouds, Organic Ripples"]
    M4 --> M5["Milestone 5: Ocean Fidelity & Dispersal<br/>High-Poly Radial Geometry, Wind-Dispersed Swells, Dark Turquoise Deeps"]
    M5 --> M6["Milestone 6: Advanced Environmental Props<br/>Mangrove Shallows, Particle Effects, Ship Tiers, Parchment UI"]
```

---

### Milestone 0: Core 3D Viewport & Prototype Navigation (Completed)
- **Three.js Scaffolding:** Initialized WebGL canvas with SvelteKit lifecycle integration (`SceneManager.ts`).
- **Proto-Sloop Hull:** Basic blocky hull with box geometry, mast, and rectangular sail.
- **Top-Down Isometric Camera:** Fixed angled camera following the ship with basic zoom controls.
- **Input Handling:** WASD keyboard input for throttle and rudder, mouse cursor tracking.

---

### Milestone 1: Networked Client & Diegetic Navigation (Completed)
- **Binary Network Protocol:** Binary packet decoders (`decoders.ts`) unpacking 20 Hz server snapshots.
- **Client-Side Prediction (CSP):** Local movement prediction running ahead of the server with authoritative reconciliation on snapshot arrival.
- **Snapshot Buffer Interpolation:** 100ms multi-snapshot circular interpolation buffer for remote ships, eliminating jitter.
- **Radar Minimap:** Circular North-Up diegetic radar rendering islands, sandbanks, and detected vessels within 500m AOI.
- **World Nautical Chart (`M` key):** Full-screen semi-transparent overview chart of the $6000\,\text{m} \times 6000\,\text{m}$ world.
- **Wake Ribbon System:** Dynamic ribbon geometry trailing the ship hull with water wave height displacement (`WakeRibbon.ts`).

---

### Milestone 2: Chase Camera & 360° Combat Systems (Completed)
- **Clock Delta Timing Bugfix:** Resolved delta freezing bug in `SceneManager.ts` that stalled camera orbits.
- **Fixed-Pitch Chase Camera:** Replaced top-down camera with a true naval chase camera orbiting at $42\,\text{m}$, locking pitch elevation to $0.38\,\text{rad} \approx 21.8^\circ$ with free $360^\circ$ horizontal mouse orbit (`CameraController.ts`).
- **Dynamic Angular Sail Fading:** Implemented real-time sail opacity fading ($1.0 \rightarrow 0.25$) when the camera orbits behind the stern to look forward over the bow (`SloopMesh.ts`).
- **360° Omnidirectional Aim Arc:** Real-time parabolic trajectory ribbon projected on the sea surface terminating in an animated targeting reticle ring (`AimArc.ts`, `AimReticle.ts`).

---

### Milestone 3: World Visual Overhaul & Bathymetry (Completed)
- **4-Harmonic Gerstner Ocean:** Implemented multi-harmonic Gerstner wave displacement synchronized across CPU and GPU vertex shader (`Ocean.ts`).
- **Sloping Bathymetric Seabed:** Low-lying terrain plane rising from $-12\,\text{m}$ trenches to $-2.5\,\text{m}$ shallows around islands and sandbars with animated caustics (`SeabedMesh.ts`).
- **Submerged Sandbanks:** Procedural crescent shoals submerged under shallow turquoise water (`SandbarMesh.ts`).
- **Jagged Hazard Reefs:** Dark volcanic rock formations and colorful coral clusters jutting through the surf (`ReefMesh.ts`, `CoralReefs.ts`).
- **Procedural Heightfield Islands:** Multi-elevation radial FBM terrain with sand beaches, green plateaus, and rocky crags populated with low-poly palm trees and boulders (`IslandMesh.ts`).
- **Concept Art Pipeline:** Added official concept art references for the Survival Raft and Coastal Fishing Boat into `docs/concept-art/`.

---

### Milestone 4: Visual Polish & De-Cluttering (Completed)
- **Masthead Health Bar:** Elevated floating 3D health bar to $Y = 21.5\,\text{m}$ (clearing the $19.5\,\text{m}$ masthead) and removed `"YOU [LV 1]"` text clutter (`ShipBillboard.ts`).
- **Layered Billboard Clouds:** Replaced faceted 3D dodecahedron meshes with two concentric tiers of soft painterly cumulus billboard sprites (`THREE.Sprite`) drifting across the sky dome (`SkyDome.ts`).
- **Non-Orthogonal Ripple Derivatives:** Replaced orthogonal `sin(x) * cos(z)` water normal perturbation with non-harmonic multi-angle derivatives, eliminating diagonal checkerboard moiré patterns.

---

### Milestone 5: Ocean Geometry Fidelity & Directional Dispersal (Completed — Current)
- **High-Poly Radial Ocean Geometry:**
  - Designed continuous cubic radial mapping ($c_1=0.06, c_2=0.24, c_3=0.70$) concentrating vertex density right under the vessel.
  - Achieved $1.5\,\text{m}$ vertex spacing near the ship for crisp 3D wave geometry, smoothly expanding to $65\,\text{m}$ at the $2500\,\text{m}$ horizon.
  - Positioned the high-density grid to track ship coordinates in real time while waves remain locked in world space.
- **Ocean Color & Depth Tuning:**
  - Deep ocean tuned to rich nautical dark-turquoise/dark-blue (`#0b3d59`).
  - Shallows near islands and sandbars tuned to near-transparent light-blue ($\alpha \approx 0.24\text{--}0.55$) revealing seabed sandbanks, reefs, and caustics with crystal clarity.
- **Wind-Dispersed Wave Harmonics:**
  - Re-aligned all 4 Gerstner harmonics to disperse naturally along the dominant wind heading fan ($9^\circ$ to $55^\circ$), eliminating orthogonal wave collisions and preventing square/checkerboard patterns.

---

## Future Client Milestones

### Milestone 6: Environmental Flora & Atmospheric Effects (Upcoming)
- [ ] **Mangrove Shallows Generator:** Procedural mangrove trees with exposed stilt roots (`Rhizophora`) populating sandbanks.
- [ ] **Volumetric Black Powder Gunsmoke:** Instanced soft particle puff clusters lingering over the water following cannon fire (`SmokePuff.ts`).
- [ ] **Ballistic Water Splash Plumes:** Vertical white water spray columns and foam rings when cannonballs plunge into the ocean.
- [ ] **Wood Splinter Impact Sparks:** Debris particle burst on cannonball hull impacts.

### Milestone 7: Vessel Class Models & Rigging
- [ ] **Tier 0 Raft Model:** 3D driftwood raft with lashed logs and patched canvas sail.
- [ ] **Tier 1 Fishing Skiff Model:** Low-poly cedar skiff with sprit-sail and rowing oars.
- [ ] **Tier 3 Brigantine Model:** Twin-masted naval brig with 4 functional gunports.
- [ ] **Tier 4 Galleon Model:** 3-masted war galleon with tiered decks, lanterns, and 8 gunports.

### Milestone 8: UI / HUD Thematic Overhaul
- [ ] Weathered pirate parchment inventory and trading interface.
- [ ] Circular ammunition selector wheel (Round, Chain, Grape, Heated, TNT).
- [ ] Tactile burnished brass compass and health frames.

