# Implementation Plan: Organic World Generation, Navigation Geometry & Vessel Collision

Based on [`IMPROVEMENT_IDEAS.md`](file:///d:/Workspace/corsair-io/IMPROVEMENT_IDEAS.md) and the current Corsair.io codebase.

---

## 1. Executive Codebase Mapping & Gap Analysis

| Specification Section | Existing Codebase State | Action Required |
|---|---|---|
| **§4 Organic Island Generation** | [`spine.go`](file:///d:/Workspace/corsair-io/server/internal/config/spine.go), [`poisson.go`](file:///d:/Workspace/corsair-io/server/internal/config/poisson.go), [`tectonic.go`](file:///d:/Workspace/corsair-io/server/internal/config/tectonic.go) generate 32-point organic coastlines. | Retain server authoritative collision polygons; eliminate redundant 64KB heightmap transfers; reconstruct visual terrain client-side using deterministic harmonic FBM guided by the authoritative coastline. |
| **§5 Docking Area & Polygon Expansion** | [`poisson.go`](file:///d:/Workspace/corsair-io/server/internal/config/poisson.go), [`dock.go`](file:///d:/Workspace/corsair-io/server/internal/sim/dock.go) already generate `boundary` and test `PointInPolygon`. | Add formal `OffsetPolygon` validation (guarantee non-self-intersecting outward expansion around acute concave coves). |
| **§6 Sandbar Elevation & Draft Grounding** | [`sandbar_spine.go`](file:///d:/Workspace/corsair-io/server/internal/config/sandbar_spine.go) has 4 archetypes (`s_ridge`, `hook`, `crescent`, `teardrop`). [`collision.go`](file:///d:/Workspace/corsair-io/server/internal/sim/collision.go) uses a static 0.95 multiplier inside polygon. | Upgrade from binary 0.95 check to **continuous bathymetric depth profile**: calculate seabed depth $y(x, z)$ and apply speed penalty proportional to vessel draft vs. water clearance ($\text{depth} - \text{draft}$). |
| **§7 World Manifest & Data Delivery** | Client makes 4 separate async calls: `/api/config/current`, `/api/islands/:id/geometry`, `/api/sandbars/:id/geometry`, and `/api/islands/:id/heightmap`. | Implement unified `/api/world/manifest` delivering all islands (visual descriptors, collision & docking polygons) and sandbars (archetypes, footprints, depth profiles) in **one compact JSON response**. |
| **§8 & §9 Vessel Collision & Sliding** | [`collision.go`](file:///d:/Workspace/corsair-io/server/internal/sim/collision.go) does discrete point-to-polygon projection and tangential sliding. | Add **swept movement segment collision** ($[P_{\text{prev}}, P_{\text{curr}}]$ vs. expanded polygon) to prevent tunneling at high speeds across narrow spits. |
| **§10 Complex Coastlines & Corner Sticking** | Single-normal projection can cause jitter in acute concave bays. | Implement multi-contact iterative projection (max 3 iterations) to resolve simultaneous edge contacts smoothly. |
| **§16 Debug Visualization Tools** | No in-game collision debug view currently. | Add an in-game debug overlay toggle (`F3` key) rendering authoritative collision polygons, expanded boundaries, contact points, normals, and sliding vectors. |

---

## 2. Architecture & Design Principles

```mermaid
graph TD
    A["World Seed (Go Server)"] --> B["Poisson / Tectonic Generator"]
    B --> C["Authoritative Island Collision & Docking Polygons"]
    B --> D["Authoritative Sandbar Footprints & Depth Profiles"]
    C & D --> E["Compact World Manifest Endpoint: /api/world/manifest"]
    
    E --> F["Client EntityStore & SceneManager"]
    F --> G["Client-Side Procedural Terrain (Zero Heightmap Downloads)"]
    F --> H["Carta Marina & Minimap SVG Polygons"]
    
    C --> I["Server Authoritative Sim Loop (20 Hz)"]
    D --> I
    I --> J["Swept Segment Collision & Anti-Tunneling"]
    I --> K["Tangential Sliding & Heading Slew"]
    I --> L["Continuous Depth Draft Grounding Penalty"]
```

---

## 3. Implementation Phases & Fine-Grained Tasks

### Phase 1: Swept Collision Detection & Anti-Tunneling
*Goal: Prevent vessels from tunneling through narrow landspits or isthmuses at high speed ($>30\text{ knots}$) or low frame rates.*

1. **Task 1.1 — Segment-Versus-Polygon Intersection Utility ([`server/internal/sim/polygon.go`](file:///d:/Workspace/corsair-io/server/internal/sim/polygon.go)):**
   - Implement `SegmentIntersectsPolygon(p1, p2 [2]float32, poly [][2]float32) (hit bool, contactQ [2]float32, normal [2]float32, tHit float32)`.
   - Test swept movement segment from previous tick position $P_{\text{prev}}$ to proposed position $P_{\text{next}}$.
   - Return the earliest contact fraction $t \in [0, 1]$.
2. **Task 1.2 — Swept Integration in `collision.go` ([`server/internal/sim/collision.go`](file:///d:/Workspace/corsair-io/server/internal/sim/collision.go)):**
   - In `ResolveIslandCollision`, record previous tick position `ship.PrevX(), ship.PrevZ()`.
   - If segment intersects the expanded polygon, clamp position at contact point + normal separation margin.
   - Retain tangential velocity projection and momentum-based heading slew.
3. **Task 1.3 — Unit Tests ([`server/internal/sim/collision_test.go`](file:///d:/Workspace/corsair-io/server/internal/sim/collision_test.go)):**
   - Test high-speed vessel ($50\text{ knots}$) moving across a $10\text{m}$ narrow spit in a single tick. Verify ship stops outside spit without tunneling.

---

### Phase 2: Multi-Contact Corner Resolution & Anti-Jitter
*Goal: Eliminate sticking or oscillation when a vessel wedges into acute concave inlets or grazes sharp convex corners.*

1. **Task 2.1 — Multi-Contact Iterative Solver ([`server/internal/sim/collision.go`](file:///d:/Workspace/corsair-io/server/internal/sim/collision.go)):**
   - Allow up to 3 sub-iterations if the resolved sliding velocity collides with an adjacent polygon segment within the same tick.
   - If two opposing normals form an acute corner ($n_1 \cdot n_2 < -0.7$), project velocity along the corner crease vector $t_{\text{crease}} = \text{normalize}(n_1 \times n_2)$ or damp forward speed cleanly.
2. **Task 2.2 — Unit Tests:**
   - Test vessel sailing into a sharp V-shaped fjord/inlet; verify zero endless jitter or boundary oscillation.

---

### Phase 3: Continuous Sandbar Elevation Profile & Draft-Based Grounding
*Goal: Replace the flat 0.95 speed multiplier with realistic bathymetric depth queries and draft-dependent drag.*

1. **Task 3.1 — Continuous Depth Evaluation Function ([`server/internal/config/sandbar_spine.go`](file:///d:/Workspace/corsair-io/server/internal/config/sandbar_spine.go)):**
   - Implement `EvaluateSandbarDepth(px, pz float32, sb Sandbar) (depth float32, inside bool)`.
   - Calculate normalized transverse distance $t \in [0, 1]$ from sandbar spine/center to outer footprint edge.
   - Use smoothstep profile: $\text{depth} = \text{crestDepth} + (\text{seabedDepth} - \text{crestDepth}) \times \text{smoothstep}(t)$.
   - Depths range from $-0.55\text{m}$ (shallow crest) to $-12.0\text{m}$ (ambient seafloor).
2. **Task 3.2 — Draft-Based Resistance in `collision.go` ([`server/internal/sim/collision.go`](file:///d:/Workspace/corsair-io/server/internal/sim/collision.go)):**
   - Compare vessel draft ($D_{\text{Sloop}} = 1.2\text{m}$, $D_{\text{Brigantine}} = 2.4\text{m}$, $D_{\text{Galleon}} = 3.6\text{m}$) against water clearance $C = |\text{depth}| - \text{draft}$.
   - If $C \ge 0.5\text{m}$: Full speed ($1.0\times$), safe passage.
   - If $0.0 \le C < 0.5\text{m}$: Shallow drag penalty ($0.85\times - 0.95\times$).
   - If $C < 0.0\text{m}$ (grounded): Progressive hydrodynamic braking ($0.30\times - 0.60\times$) without hard brick-wall stop.
3. **Task 3.3 — Unit Tests:**
   - Verify Sloops sail smoothly across $-1.8\text{m}$ shoals while deeper vessels experience progressive drag.

---

### Phase 4: Unified World Manifest Endpoint & Heightmap Elimination
*Goal: Eliminate redundant 64KB raw heightmap downloads and multiple HTTP requests; deliver complete world geometry in one compact call.*

1. **Task 4.1 — Manifest Structs & Endpoint ([`server/internal/httpapi/manifest.go`](file:///d:/Workspace/corsair-io/server/internal/httpapi/manifest.go)):**
   - Define `WorldManifest` struct containing:
     - `Version int`
     - `WorldSeed int64`
     - `WorldSize float32`
     - `Islands []IslandManifestEntry` (`id`, `name`, `x`, `z`, `radius`, `dockRadius`, `archetype`, `seed`, `coastline`, `boundary`)
     - `Sandbars []SandbarManifestEntry` (`id`, `x`, `z`, `radius`, `archetype`, `polygon`, `crestDepth`, `edgeDepth`)
   - Implement handler `GET /api/world/manifest` with HTTP ETag / Cache-Control headers.
   - Register route in [`server/internal/httpapi/server.go`](file:///d:/Workspace/corsair-io/server/internal/httpapi/server.go).
2. **Task 4.2 — Deprecate Raw Heightmap Transfer:**
   - Mark `/api/islands/:id/heightmap` as legacy/fallback.
   - Server no longer generates or caches 128x128 float32 grids during world generation.

---

### Phase 5: Client-Side Procedural Terrain Guided by Authoritative Coastline
*Goal: Generate clean, stylized island 3D meshes on the client using the authoritative coastline polygon as the zero-contour boundary.*

1. **Task 5.1 — Client Manifest Decoder & EntityStore ([`client/src/lib/game/entity_store.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/entity_store.ts)):**
   - Update `entity_store.ts` to fetch `/api/world/manifest` upon connection/welcome.
   - Store all island coastlines, docking boundaries, and sandbar polygons synchronously in memory before 3D scene construction.
2. **Task 5.2 — Coastline-Guided Polar Island Mesh ([`client/src/lib/game/scene/IslandMesh.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/IslandMesh.ts)):**
   - Use the authoritative coastline polygon vertices to define the shoreline radius $R_{\text{shore}}(\theta)$ at sector angle $\theta$.
   - Synthesize stylized geological strata (sandstone cliffs, jungle terraces, mountain crags) using deterministic client-side math ($24\text{ rings} \times 120\text{ sectors}$) with creased normals.
   - Remove `fetch('/api/islands/:id/heightmap?format=raw')` from [`SceneManager.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/SceneManager.ts).

---

### Phase 6: In-Game Navigation & Collision Debug Overlay
*Goal: Provide instant visual verification of authoritative collision polygons, expanded boundaries, contact points, and sliding vectors.*

1. **Task 6.1 — Debug Overlay Geometry ([`client/src/lib/game/scene/CollisionDebugView.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/CollisionDebugView.ts)):**
   - Render authoritative island collision polygons in bright red (`#ef4444`).
   - Render docking area boundary polygons in golden amber (`#f59e0b`).
   - Render sandbar footprint polygons in turquoise (`#06b6d4`).
   - Toggle visibility via `F3` key or debug button.
2. **Task 6.2 — Verification & Full Test Suite:**
   - Run Go server test suite (`go test ./...`).
   - Run Vitest client suite (`npm --prefix client test`).

---

## 4. Acceptance Criteria & Definition of Done

1. **Zero Heightmap Downloads**: Client loads all island 3D geometry instantly from the World Manifest without sending HTTP heightmap requests.
2. **Anti-Tunneling**: Ships traveling at maximum speed cannot glitch or tunnel through narrow peninsulas.
3. **Draft Grounding**: Sloops navigate shallow waters with minimal drag, while deeper vessels experience progressive slowdown based on water clearance.
4. **Smooth Coastline Gliding**: Vessels colliding with concave or convex coastlines smoothly slide along the tangent without sticking or jittering.
5. **Full Test Coverage**: 100% of Go and Vitest unit tests passing.

