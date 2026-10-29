# Implementation Roadmap: World Visuals, Ocean Simulation & Procedural Islands

> **Context:** Architectural alignment from `/grill-me` sessions on world visual representation, waves, water optics, sea floor bathymetry, sandbanks, reefs, and procedural island heightmaps.  
> **Master Guide:** [visual_overhaul_guide.md](file:///d:/Workspace/corsair-io/visual_overhaul_guide.md)

---

## Bundle 1: 4-Harmonic Gerstner Waves, Shoaling & Optical Depth Water Shader

- [x] **Task 1.1: 4-Harmonic Gerstner Spectrum (`Ocean.ts`)**
  - Implement 4 synchronized wave components with calibrated calm lagoon amplitudes ($0.6\text{--}1.0\,\text{m}$ peak-to-trough):
    - Primary swell $\lambda_1 = 55\,\text{m}$ ($A_1 = 0.45\,\text{m}$), secondary swell $\lambda_2 = 38\,\text{m}$ ($A_2 = 0.25\,\text{m}$), surface ripples $\lambda_3 = 16\,\text{m}$ ($A_3 = 0.10\,\text{m}$), $\lambda_4 = 10\,\text{m}$ ($A_4 = 0.05\,\text{m}$).
  - Synchronize analytical derivative calculation between GPU vertex shader and CPU `sampleWaveHeight`.
- [x] **Task 1.2: Optical Depth Absorption & Subsurface Scattering (`Ocean.ts`)**
  - Implement Beer-Lambert light absorption in fragment shader: crystal-clear turquoise in shallows ($<2\,\text{m}$) transitioning to rich navy azure in deep water ($>8\,\text{m}$).
  - Add sunward subsurface transmission tint on wave crests.
  - Add dynamic shoreline and shoal foam lines along shallow ridges.
- [x] **Task 1.3: Concentric Radial Ocean Geometry (`Ocean.ts`)**
  - Implement camera-following concentric radial grid with high vertex density in vessel radius ($<250\,\text{m}$) tapering to 6\,km horizon boundary.
- [x] **Task 1.4: Unit Tests & Verification** (`client/src/lib/game/scene/ocean.test.ts`)
  - Verify 4-wave height and normal calculations (107/107 vitest passing).
- [x] **Task 1.5: Commit Bundle 1**
  - Git commit: `feat(graphics): 4-harmonic gerstner waves, optical depth absorption, and radial ocean clipmap`.

---

## Bundle 2: Sloping Bathymetric Seabed & Animated Sunlight Caustics

- [x] **Task 2.1: Sloping Bathymetric Elevation (`SeabedMesh.ts`)**
  - Sculpt procedural seabed relief rising beneath islands and sandbars ($-1.5\,\text{m}$ to $-3.0\,\text{m}$) and dropping into deep ocean trenches ($-12\,\text{m}$ to $-18\,\text{m}$).
- [x] **Task 2.2: Directional Sand Ripples & Multi-Frequency Caustics (`SeabedMesh.ts`)**
  - Shader animation with dual-frequency caustic light webs and anisotropic sand ripple ridges.
- [x] **Task 2.3: Unit Tests (`client/src/lib/game/scene/seabed.test.ts`)**
  - Test bathymetric elevation sampling and updates (108/108 vitest passing).
- [x] **Task 2.4: Commit Bundle 2**
  - Git commit: `feat(graphics): bathymetric seabed elevation and animated caustic sand dunes`.

---

## Bundle 3: Submerged Sandbanks & Navigational Rocky Reefs

- [x] **Task 3.1: Organic Crescent Submerged Sandbars (`SandbarMesh.ts`)**
  - Reconstruct sandbars as curved submerged shoals resting at $Y \approx -0.55\,\text{m}$ under clear water with breaking white surf lines along the crest.
- [x] **Task 3.2: Rugged Submerged Rocky Reefs (`ReefMesh.ts`)**
  - Create rocky hazard reef mesh using faceted dark volcanic stone with breaking surf edges, visually signaling hazard to captains.
- [x] **Task 3.3: Unit Tests (`client/src/lib/game/scene/terrain.test.ts`)**
  - Test sandbar and reef positioning and geometry (109/109 vitest passing).
- [x] **Task 3.4: Commit Bundle 3**
  - Git commit: `feat(world): organic submerged sandbanks and rocky hazard reefs`.

---

## Bundle 4: Procedural FBM Island Heightfields & Instanced Coastal Props

- [x] **Task 4.1: Deterministic Radial Harmonic FBM Heightfield (`IslandMesh.ts`)**
  - Displaced radial grid heightmap seeded deterministically by `island.id`.
  - Multi-elevation vertex colors: Submerged silt (`#c2b280`), golden beach (`#e4cf9b`), jungle plateau (`#2e6b27`), and volcanic peak (`#4a443d`) with `flatShading`.
  - Strict radial falloff ensuring $Y \le 0$ at the server collision radius $R$.
- [x] **Task 4.2: Instanced Coastal Flora & Props (`IslandMesh.ts`)**
  - Batched `THREE.InstancedMesh` for curved palm trees and coastal granite boulders.
- [x] **Task 4.3: Wooden Harbor Pier & Moored Skiff (`IslandMesh.ts`)**
  - Timber dock facing docking sector with support pilings, weathered plank decking, mooring bollards, lantern, and a moored fishing skiff.
- [x] **Task 4.4: Unit Tests (`client/src/lib/game/scene/terrain.test.ts`)**
  - Test island procedural generation, vertex colors, and prop instances (110/110 vitest passing; svelte-check 0 errors, 0 warnings).
- [x] **Task 4.5: Commit Bundle 4**
  - Git commit: `feat(world): procedural fbm island heightfields with instanced flora and harbor piers`.
