# Corsair.io — Island Generator Repository Audit & Technical Design

**Date:** 2026-11-02  
**Scope:** Milestone 0 Repository Audit, Data Contract Verification & Milestone 1 Architecture  

---

## 1. Existing Server-to-Client Island Data Flow

### 1.1 Server Authoritative Endpoints & Payloads

The Go server serves island and world geometry through two primary HTTP routes:

1. **Unified World Manifest:** `GET /api/world/manifest` ([`server/internal/httpapi/manifest.go`](file:///d:/Workspace/corsair-io/server/internal/httpapi/manifest.go))
   * Consumed on game boot by [`entity_store.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/entity_store.ts).
   * Schema:
     ```json
     {
       "version": 1,
       "worldSeed": 42,
       "worldSize": 8000.0,
       "generatorVersion": 1,
       "islands": [
         {
           "id": 1,
           "name": "Tortuga",
           "x": 1200.0,
           "z": 3400.0,
           "radius": 200.0,
           "dockRadius": 350.0,
           "archetype": "Crescent",
           "seed": 10007,
           "coastline": [[195.4, 0.0], [182.1, 42.3], ...],
           "boundary": [[345.0, 0.0], [330.2, 75.1], ...]
         }
       ],
       "sandbars": [ ... ]
     }
     ```

2. **Per-Island Resource Fallback:** `GET /api/islands/{id}/geometry` ([`server/internal/httpapi/islands.go`](file:///d:/Workspace/corsair-io/server/internal/httpapi/islands.go))
   * Returns `IslandGeometryResponse` containing `id`, `name`, `x`, `z`, `radius`, `dockRadius`, `coastline`, `boundary`.

3. **Gameplay Heightmap (Internal Server Authoritative):** `GET /api/islands/{id}/heightmap?format=raw`
   * Serves a $128 \times 128$ `Float32Array` elevation grid.
   * **Mandate:** In strict adherence to Section 1.3 of the specification, **this gameplay heightmap is never consumed by the visual terrain generator**. Visual terrain is generated client-side from the authoritative coastline polygon, deterministic generation identity, archetype, and visual profiles.

---

## 2. Actual Coastline Data Schema & Coordinate Conventions

### 2.1 Coordinate Space & Winding
* **Coordinates:** 2D array of 2-tuples: `[][2]float32` representing $[lx, lz]$.
* **Origin:** Local offset in meters relative to the island world center $(X, Z)$.
* **Coordinate Mapping:**
  * Server / 2D World Space: $+X$ is East, $+Z$ is North.
  * Three.js Scene Space: $+X$ is East, $+Y$ is Up, $-Z$ is North (`worldToScene(x, z) => { x, z: -z }`).
  * Inside an island Three.js group positioned at `worldToScene(island.x, island.z)`:
    $$\text{sceneX} = lx, \quad \text{sceneZ} = -lz$$
* **Ring Closure:** Open ring convention (the first vertex is NOT duplicated at the end). Array length equals sector count (e.g. 32 vertices).
* **Winding Order:** Counter-Clockwise (CCW) in standard 2D Cartesian plane $(+X, +Z)$, corresponding to angle $\theta$ increasing from $0$ to $2\pi$.
* **Topology Guarantees:**
  * Generated on server by ray-marching outer zero-crossings across $N$ angular sectors from the center.
  * Simple, non-self-intersecting, single-component polygon without holes.
  * Client shape ingestion will nonetheless validate against degenerate edges, collinear points, and self-intersections defensively.

---

## 3. Existing Client Island Rendering & Loading Pipeline

* **Data Ingestion:** [`EntityStore`](file:///d:/Workspace/corsair-io/client/src/lib/game/entity_store.ts) fetches `/api/world/manifest` and populates `IslandConfig` records.
* **Scene Graph Integration:** [`WorldEnvironment.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/WorldEnvironment.ts) receives the entity store and instantiates `new IslandMesh(island)` for each island, adding `mesh.group` to the Three.js scene.
* **Legacy Implementation:** [`IslandMesh.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/IslandMesh.ts) currently generates a polar radial heightfield ($40 \text{ rings} \times 120 \text{ sectors}$) by ray-marching or angular sampling.
* **Replacement Strategy:**
  * Create a modular generator under `client/src/lib/game/terrain/`.
  * Ensure the new generator exports a clean mesh container (`ProceduralIslandMesh` or drop-in enhanced `IslandMesh`) with identical lifecycle (`group`, `dispose()`) so [`WorldEnvironment.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/WorldEnvironment.ts) and all existing gameplay test suites require zero breaking changes.

---

## 4. Dependency Assessment

1. **Constrained Triangulation:**
   * Delaunator is unconstrained. Earcut is polygon ear-clipping without arbitrary interior edge constraints.
   * `cdt2d`: Evaluated for robust 2D Constrained Delaunay Triangulation. Provides exact arithmetic predicates and clean edge constraint support.
   * Adapter layer `ConstrainedTriangulator` will wrap the CDT solver to decouple client code from library internals.
2. **Math & Geometry:**
   * Three.js (`three` ^0.186.1) for vector math, buffers, and matrix calculations.
   * Vitest for automated unit and invariant testing.

---

## 5. Milestone 1 Module Structure & Design

The initial Milestone 1 implementation is organized under `client/src/lib/game/terrain/`:

```
client/src/lib/game/terrain/
├── core/
│   ├── types.ts                     # Core geometry & profile interfaces
│   ├── generation-identity.ts       # Deterministic seed derivation & versioning
│   └── random.ts                    # Mulberry32 / PCG deterministic PRNG
├── shape/
│   ├── polygon-validation.ts        # Ingestion, winding, closure & self-intersection checks
│   ├── canonical-coastline.ts       # Immutable original + resampled visual boundary
│   ├── spatial-index.ts             # 2D bounding grid & point-in-polygon queries
│   └── signed-distance.ts           # Exact 2D point-to-polygon signed distance field
└── topology/
    ├── cdt-adapter.ts               # CDT solver adapter (cdt2d / robust fallback)
    ├── interior-sampler.ts          # Deterministic seeded interior point distribution
    ├── base-mesh-builder.ts         # Triangulated 2D base mesh generation
    └── topology-validation.ts       # Degenerate face, sliver & boundary invariant checks
```

---

## 6. Milestone 1 Acceptance Criteria & Invariants

1. **Containment Invariant:** $\text{VisualLandDomain} \subseteq \text{ServerIslandPolygon}$. Every vertex and triangle edge lies within the authoritative polygon.
2. **Boundary Preservation:** Resampling adds vertices strictly along existing polygon segments. Maximum boundary deviation $= 0.0\text{m}$.
3. **Topological Validity:**
   * Zero degenerate triangles ($\text{area} < 10^{-6}$).
   * Zero inverted faces.
   * All boundary constraint edges preserved.
   * Total mesh surface area equals polygon area within $0.1\%$ numerical tolerance.
4. **Determinism:** Identical `(islandId, seed)` inputs produce bit-identical vertex coordinates and triangle index buffers.
