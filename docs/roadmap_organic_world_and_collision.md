# Roadmap: Organic World Generation, Navigation Geometry & Vessel Collision

Based on [`IMPROVEMENT_IDEAS.md`](file:///d:/Workspace/corsair-io/IMPROVEMENT_IDEAS.md) and the current Corsair.io architecture.

---

## 1. Executive Architecture

```mermaid
graph TD
    subgraph "Go Game Server (Authoritative)"
        WS["World Seed & Generator"] --> IP["Island Polygons (Collision & Docking)"]
        WS --> SP["Sandbar Polygons & Continuous Depth Profiles"]
        IP & SP --> WM["World Manifest API: GET /api/world/manifest"]
        
        IP --> KIN["Sim Loop (20 Hz)"]
        SP --> KIN
        KIN --> SWEEP["Track S2: Swept Segment Anti-Tunneling"]
        SWEEP --> MULTI["Track S3: Multi-Contact Concave Corner Solver"]
        MULTI --> DRAFT["Track S4: Depth Clearance & Draft Grounding"]
    end

    subgraph "Three.js / Svelte Client (Visual & Predictive)"
        WM --> ES["Track C1: EntityStore Manifest Sync"]
        ES --> IM["Track C2: Procedural Island Mesh (Guided by Coastline)"]
        ES --> DB["Track C3: Dotted Docking Boundary Line"]
        ES --> CP["Track C4: Local Client Collision Prediction"]
        ES --> CD["Track C5: In-Game Collision Debug Overlay (F3)"]
    end
```

---

# Part 1: Go Server Detailed Fine-Grained Roadmap

### Track S1: Geometry Package & Minkowski Offset Validation
*Target Directory:* [`server/internal/sim/`](file:///d:/Workspace/corsair-io/server/internal/sim/)

- [x] **Task S1.1 — Bounding Box Acceleration (`server/internal/sim/polygon.go`)**:
  - Implement `PolygonBoundingBox(poly [][2]float32) (minX, minZ, maxX, maxZ float32)`.
  - Add fast AABB vs AABB / Circle rejection before performing full polygon edge checks.
- [x] **Task S1.2 — Swept Segment vs Segment Intersection (`server/internal/sim/polygon.go`)**:
  - Implement `IntersectSegments(p1, p2, p3, p4 [2]float32) (hit bool, q [2]float32, t float32)`.
  - Handle parallel and collinear edge cases cleanly.
- [x] **Task S1.3 — Minkowski Hull Expansion (`server/internal/sim/polygon.go`)**:
  - Implement `ExpandPolygon(poly [][2]float32, offset float32) [][2]float32`.
  - Calculate outward vertex bisectors for convex and concave corners.
  - Implement winding verification (ensure counter-clockwise order: $\text{signedArea} > 0$).
  - Cache expanded collision boundaries per vessel radius ($R_{\text{Sloop}} = 12.0\text{m}$, $R_{\text{Brigantine}} = 16.0\text{m}$, $R_{\text{Galleon}} = 22.0\text{m}$).
- [x] **Task S1.4 — Unit Tests (`server/internal/sim/polygon_test.go`)**:
  - Test convex, concave, and S-shaped polygons.
  - Validate point-in-polygon, segment intersection, and expansion for edge cases.

---

### Track S2: Swept Collision Detection & Anti-Tunneling Engine
*Target Files:* [`server/internal/sim/collision.go`](file:///d:/Workspace/corsair-io/server/internal/sim/collision.go), [`server/internal/sim/ship.go`](file:///d:/Workspace/corsair-io/server/internal/sim/ship.go)

- [x] **Task S2.1 — Previous Position Tracking (`server/internal/sim/ship.go`)**:
  - Add `prevX, prevZ float32` to `ShipEntity`.
  - Update `prevX, prevZ` at the start of `StepShipKinematics(ship, dt)` before position integration.
  - Expose `ship.PrevX()` and `ship.PrevZ()`.
- [x] **Task S2.2 — Swept Segment vs Island Coastline Collision (`server/internal/sim/collision.go`)**:
  - Test continuous line segment $[(P_{\text{prev}.x}, P_{\text{prev}.z}) \to (P_{\text{curr}.x}, P_{\text{curr}.z})]$ against all segments of the expanded island collision polygon.
  - Identify earliest contact parameter $t_{\text{hit}} = \min(t_i) \in [0, 1]$ and corresponding outward collision normal $n$.
  - Place vessel at contact point with separation margin: $P_{\text{safe}} = P_{\text{contact}} + n \times 0.05\text{m}$.
- [x] **Task S2.3 — Tangential Sliding Velocity Projection (`server/internal/sim/collision.go`)**:
  - Formulate sliding velocity: $v_{\text{slide}} = v - \min(0, v \cdot n) n$.
  - Remove inward momentum while preserving 100% of tangential speed along the coastline.
  - Slew vessel heading along the coastline tangent with an outward cant of $5^\circ$ toward open water.
- [x] **Task S2.4 — Anti-Tunneling Unit Tests (`server/internal/sim/collision_test.go`)**:
  - Simulate vessel moving at $60\text{ knots}$ directly through a $12\text{m}$ narrow land isthmus in a single $0.05\text{s}$ tick.
  - Assert ship stops on the approach side and slides along the shore without penetrating.

---

### Track S3: Multi-Contact Concave Inlet & Corner Sticking Solver
*Target File:* [`server/internal/sim/collision.go`](file:///d:/Workspace/corsair-io/server/internal/sim/collision.go)

- [x] **Task S3.1 — Iterative Sub-Step Collision Solver**:
  - Implement bounded collision iteration loop (maximum 3 sub-iterations per tick).
  - If $v_{\text{slide}}$ causes contact with an adjacent segment in the same tick:
    - Compute second contact normal $n_2$.
    - Evaluate crease angle: $\cos\alpha = n_1 \cdot n_2$.
- [x] **Task S3.2 — Corner Crease Projection**:
  - If $\cos\alpha < -0.65$ (acute wedge / dead-end bay):
    - Project movement along common tangent $t_{\text{crease}} = \text{normalize}(t_1 + t_2)$.
    - Damp forward speed smoothly without allowing penetration into either wall.
- [x] **Task S3.3 — Unit Tests (`server/internal/sim/collision_test.go`)**:
  - Test vessel sailing into a sharp $45^\circ$ V-shaped fjord. Verify zero jitter, zero trapped state, and smooth escape when steering outward.

---

### Track S4: Continuous Sandbar Depth & Draft Grounding Simulation
*Target Files:* [`server/internal/config/sandbar_spine.go`](file:///d:/Workspace/corsair-io/server/internal/config/sandbar_spine.go), [`server/internal/sim/collision.go`](file:///d:/Workspace/corsair-io/server/internal/sim/collision.go)

- [x] **Task S4.1 — Continuous Bathymetric Depth Function (`server/internal/config/sandbar_spine.go`)**:
  - Implement `EvaluateSandbarDepth(x, z float32, sb Sandbar) (depth float32, inside bool)`.
  - Calculate normalized distance $t = d_{\text{spine}} / W_{\text{local}} \in [0, 1]$.
  - Depth formula: $\text{depth}(t) = \text{crestDepth} + (\text{seabedDepth} - \text{crestDepth}) \times \text{smoothstep}(t)$.
  - Crest depth: $-0.55\text{m}$ to $-0.80\text{m}$. Ambient seabed: $-12.0\text{m}$.
- [x] **Task S4.2 — Vessel Draft Clearance & Hydrodynamic Drag (`server/internal/sim/collision.go`)**:
  - Query depth at vessel position: $\text{waterDepth} = \min(\text{sandbarDepths})$.
  - Vessel drafts: Sloop = $1.10\text{m}$, Brigantine = $2.20\text{m}$, Galleon = $3.40\text{m}$.
  - Clearance: $C = |\text{waterDepth}| - \text{draft}$.
    - $C > 0.60\text{m}$: Safe open water (drag multiplier $1.0$).
    - $0.0 < C \le 0.60\text{m}$: Shallow water turbulence (drag multiplier $0.85$ to $0.95$).
    - $C \le 0.0\text{m}$: Keel grinding on sand (progressive braking: drag multiplier $0.35$ to $0.60$ with grinding rumble event).
- [x] **Task S4.3 — Unit Tests (`server/internal/sim/collision_test.go`)**:
  - Verify Sloop traverses a $-1.8\text{m}$ shoal at full speed, while a Galleon suffers grounding drag.

---

### Track S5: Unified World Manifest & Data Delivery
*Target Files:* [`server/internal/httpapi/manifest.go`](file:///d:/Workspace/corsair-io/server/internal/httpapi/manifest.go), [`server/internal/httpapi/server.go`](file:///d:/Workspace/corsair-io/server/internal/httpapi/server.go), [`server/internal/config/config.go`](file:///d:/Workspace/corsair-io/server/internal/config/config.go)

- [x] **Task S5.1 — World Manifest Data Structure (`server/internal/httpapi/manifest.go`)**:
  - Define `WorldManifestResponse`:
    ```go
    type WorldManifestResponse struct {
        Version          int                    `json:"version"`
        WorldSeed        int64                  `json:"worldSeed"`
        WorldSize        float32                `json:"worldSize"`
        GeneratorVersion int                    `json:"generatorVersion"`
        Islands          []IslandManifestEntry  `json:"islands"`
        Sandbars         []SandbarManifestEntry `json:"sandbars"`
    }
    ```
  - Include 32-point collision polygon and docking boundary for all islands.
  - Include 32-point footprint polygon, archetype, crest depth, and edge depth for all sandbars.
- [x] **Task S5.2 — HTTP Endpoint Registration (`server/internal/httpapi/manifest.go`, `server.go`)**:
  - Implement `handleWorldManifest(w, r)`.
  - Add HTTP ETag and `Cache-Control: public, max-age=3600, immutable` headers.
  - Register route `GET /api/world/manifest`.
- [x] **Task S5.3 — Deprecate Server Heightmap Generation**:
  - Remove generation of 128x128 float32 heightmap grids on the server.
  - Keep `/api/islands/:id/heightmap` as a lightweight fallback handler returning 410 Gone or minimal stub.
- [x] **Task S5.4 — Endpoint Unit Tests (`server/internal/httpapi/manifest_test.go`)**:
  - Test manifest serialization, ETag matching (304 Not Modified), and payload completeness.

---

# Part 2: Client Detailed Fine-Grained Roadmap

### Track C1: EntityStore World Manifest Sync
*Target Files:* [`client/src/lib/network/decoders.ts`](file:///d:/Workspace/corsair-io/client/src/lib/network/decoders.ts), [`client/src/lib/game/entity_store.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/entity_store.ts), [`client/src/routes/play/+page.svelte`](file:///d:/Workspace/corsair-io/client/src/routes/play/+page.svelte)

- [x] **Task C1.1 — Manifest Decoder Types (`client/src/lib/network/decoders.ts`)**:
  - Define `WorldManifest` interface matching server response.
  - Include `IslandManifestEntry` and `SandbarManifestEntry`.
- [x] **Task C1.2 — Unified Manifest Loading in EntityStore (`client/src/lib/game/entity_store.ts`)**:
  - Implement `loadWorldManifest(): Promise<boolean>`.
  - Populate all island coastlines, docking polygons, and sandbar geometries in a single network request.
  - Deprecate individual `loadIslandGeometries()` and `loadSandbarGeometries()` round trips.
- [x] **Task C1.3 — Lifecycle Integration (`client/src/routes/play/+page.svelte`)**:
  - Fetch `/api/world/manifest` during connection initialization before starting the 3D scene.
- [x] **Task C1.4 — Unit Tests (`client/src/lib/game/entity_store.test.ts`)**:
  - Test manifest ingestion and store population.

---

### Track C2: Client-Side Procedural Island Mesh Guided by Coastline
*Target Files:* [`client/src/lib/game/scene/IslandMesh.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/IslandMesh.ts), [`client/src/lib/game/scene/SceneManager.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/SceneManager.ts)

- [x] **Task C2.1 — Coastline-Guided Polar Grid (`client/src/lib/game/scene/IslandMesh.ts`)**:
  - Replace server heightmap sampling with direct polar sampling of the authoritative `coastline` polygon.
  - At sector angle $\theta$, interpolate exact shoreline radius $R_{\text{shore}}(\theta)$ from the coastline vertices.
  - Inner terrain rings ($normR \in [0, 1]$) scale proportionally: $r(normR, \theta) = normR \times R_{\text{shore}}(\theta)$.
- [x] **Task C2.2 — Stylized Geological Strata Shader & Creased Normals**:
  - Synthesize archetype elevations (Atoll, TwinPeak, DeepBay, Elongated, MultiPeninsula) deterministically from `seed` and `archetype`.
  - Apply stepped strata color transitions (sand beach $\to$ limestone shelf $\to$ emerald jungle plateau $\to$ volcanic crags).
  - Use `toCreasedNormals(geo, 42°)` for stylized cartoon facet lighting.
- [x] **Task C2.3 — Eliminate Heightmap Fetch in SceneManager (`client/src/lib/game/scene/SceneManager.ts`)**:
  - Remove all `fetch('/api/islands/${id}/heightmap?format=raw')` code.
  - Island meshes instantiate synchronously and render immediately without visual pop-in.
- [x] **Task C2.4 — Unit Tests (`client/src/lib/game/scene/terrain.test.ts`)**:
  - Test coastline boundary alignment, strata colors, and creased normals.

---

### Track C3: Stylized Docking Boundary Visual Renderer
*Target Files:* [`client/src/lib/game/scene/IslandMesh.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/IslandMesh.ts)

- [x] **Task C3.1 — Dotted/Dashed Docking Boundary Line**:
  - Construct closed 3D line strip from authoritative `island.boundary` polygon at $y = 0.40\text{m}$.
  - Style with pulsating nautical dashed material (`#ffca28`, dash size $4\text{m}$, gap size $3\text{m}$) using vertex shader animation.
- [x] **Task C3.2 — Harbor Pier & Moored Skiff Orientation**:
  - Place wooden pier and skiff pointing outward across the docking polygon.
- [x] **Task C3.3 — Unit Tests (`client/src/lib/game/scene/terrain.test.ts`)**:
  - Verify boundary vertices match authoritative server docking polygon.

---

### Track C4: Client-Side Predictive Collision & Sliding
*Target Files:* [`client/src/lib/game/scene/SceneManager.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/SceneManager.ts), [`client/src/lib/game/input.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/input.ts)

- [ ] **Task C4.1 — Local Collision Prediction (`client/src/lib/game/scene/SceneManager.ts`)**:
  - Implement client-side `predictIslandCollision(pos, velocity, radius)`.
  - Use identical authoritative coastline polygon from `EntityStore`.
  - Slide local camera/vessel smoothly along the coast between server ticks.
- [ ] **Task C4.2 — Server Reconciliation Smooth Blend**:
  - Softly blend client predicted position toward authoritative server snapshot without visual teleport snapping.

---

### Track C5: In-Game Interactive Debug Overlay
*Target Files:* [`client/src/lib/game/scene/CollisionDebugView.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/CollisionDebugView.ts), [`client/src/lib/game/scene/SceneManager.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/SceneManager.ts)

- [x] **Task C5.1 — Collision Debug View Module (`client/src/lib/game/scene/CollisionDebugView.ts`)**:
  - Create Three.js debug group with toggleable visibility (`F3` key).
  - Render island collision polygons in bright red (`#ef4444`).
  - Render expanded collision envelopes in translucent orange (`#f97316`).
  - Render docking area polygons in amber (`#f59e0b`).
  - Render sandbar footprint polygons in cyan (`#06b6d4`).
  - Render live contact normals (green arrows) and sliding tangents (yellow arrows) at ship contact points.
- [x] **Task C5.2 — Keyboard Shortcut & HUD Toggle**:
  - Bind `F3` key in `input.ts` to toggle debug overlay.

---

### Track C6: Client Automated Verification Suite
*Target File:* [`client/src/lib/game/scene/terrain.test.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/terrain.test.ts)

- [x] **Task C6.1 — Comprehensive Scene Tests**:
  - Verify zero console errors, zero NaN positions, and 100% clean disposal for all terrain meshes.
  - Verify all 145+ Vitest tests pass without regressions.

---

## 3. Definition of Done & Quality Gate Matrix

| Quality Gate | Requirement | Verification Method |
|---|---|---|
| **Zero Raw Heightmaps** | No 64KB heightmap HTTP requests occur. Visual islands are synthesized 100% client-side. | Network tab inspection & unit tests. |
| **Anti-Tunneling** | Ships moving at $>50\text{ knots}$ never tunnel across narrow landspits. | Go automated test `TestCollision_SweptAntiTunneling`. |
| **Continuous Sandbar Drag** | Shallow draught vessels (Sloops) cross shoals freely; deep vessels suffer progressive drag. | Go automated test `TestCollision_DraftGrounding`. |
| **No Corner Jitter** | Ships wedged into acute concave bays slide along the crease without oscillating. | Go automated test `TestCollision_ConcaveCornerResolution`. |
| **Single Manifest Call** | Client world setup completes via a single `/api/world/manifest` request. | Client automated test `entity_store.test.ts`. |
| **Debug Visibility** | Pressing `F3` displays all authoritative collision polygons and contact vectors. | Manual visual check in browser. |

