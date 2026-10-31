# Organic Procedural Island Generation & Shape-Aware Territory Specification

**Status:** Approved Architecture  
**Target:** Corsair.io World Generation, Kinematics, Collision, and Rendering  
**Aligned with:** `IMPROVEMENT_IDEAS.md`, Poisson Blue-Noise Archipelago, and 8 Economic Archetypes

---

## 1. Executive Architecture Summary

This specification reconciles the organic island generation requirements in `IMPROVEMENT_IDEAS.md` with the existing server-authoritative Go engine and SvelteKit/Three.js client.

```mermaid
flowchart TD
    subgraph Server ["Server (Go Engine)"]
        Seed["World Seed + Island Index"] --> Spines["Parametric Spine Profiles\n(Crescent, Elongated, Twin-Peak, Deep Bay, Multi-Peninsula)"]
        Spines --> FBM["Domain-Warped Simplex Noise Elevation Grid (128x128)"]
        FBM --> IsoContour["Shoreline Contour Extraction (h = 0)"]
        IsoContour --> CoastPoly["Coastline 2D Polygon (24-32 Vertices)"]
        CoastPoly --> BufPoly["Buffer & Smooth Outward (+150-250m)"]
        BufPoly --> TerrPoly["Territory 2D Boundary Polygon (32-48 Vertices)"]
        
        TerrPoly --> PoissonClearance["Poisson World Spacing\n(Polygon Separation >= 500-600m)"]
        TerrPoly --> DockValidation["Server Authoritative Docking\n(Point-in-Polygon Check)"]
        CoastPoly --> HullCollision["Server Hull Collision\n(Edge Distance + Outward Slide Normal)"]
        FBM --> BinaryEndpoint["HTTP /api/islands/:id/heightmap\n(16-bit Grayscale PNG or Raw Float32 Grid)"]
    end

    subgraph Network ["Network Protocol & HTTP"]
        BinaryEndpoint --> HTTPFetch["Client HTTP Heightmap Download"]
        TerrPoly --> SessionMeta["Session Config / Join Payload\n(Coastline & Boundary Polygons)"]
    end

    subgraph Client ["Client (Three.js & SvelteKit)"]
        HTTPFetch --> TerrainMesh["PlaneGeometry Vertex Displacement\n(Multi-tiered Beach, Jungle, Crag Coloring)"]
        SessionMeta --> Ribbon3D["3D Territory Floating Ribbon Spline"]
        SessionMeta --> SVG2D["Minimap & WorldChart SVG <polygon>"]
    end
```

---

## 2. Core Architectural Decisions

### 2.1 Heightmap Generation & Delivery
1. **Server Procedural Synthesis:**
   - Server synthesizes a high-precision elevation grid ($128 \times 128$ or $256 \times 256$ cells per island).
   - Base shape: Authored structural spine archetypes (**Elongated**, **Crescent Arc**, **Twin-Peak / Dumbbell**, **Deep Horseshoe Bay**, and **Multi-Peninsula Star**).
   - Multi-scale variation: Domain-warping with 3-octave Simplex noise to generate rocky headlands, coves, and uneven coastal slopes.
2. **Binary Delivery:**
   - Server exposes an HTTP endpoint `/api/islands/:id/heightmap` delivering the elevation grid.
   - Keeps WebSocket login/join payloads small and fast while downloading terrain asynchronously during scene setup.

### 2.2 Territory Boundary & Docking Validation
1. **Exact Contour Offsetting:**
   - The server extracts the sea-level contour ($h = 0$) from the generated heightmap.
   - Offsets the contour outward by a configurable water buffer ($150\text{–}250\,\text{m}$ based on island scale) and smooths it using Chaikin / spline decimation into a closed 2D polygon with 32–48 vertices.
2. **One Boundary, Shared Responsibility:**
   - **Gameplay:** Server executes a ray-casting point-in-polygon test whenever a ship requests docking or enters territorial waters.
   - **Visuals:** Client renders the identical polygon vertices as a floating 3D ribbon in `IslandMesh.ts` and as an SVG `<polygon>` in `WorldChart.svelte` and `Minimap`. Zero drift between visuals and gameplay eligibility.
   - **Freedom of Docking:** No predefined docking points; docking can be initiated anywhere inside the boundary.

### 2.3 Server-Authoritative Hull Collision
1. **2D Coastline Polygon Collision:**
   - Evaluated against the simplified 24–32 vertex coastline polygon (with ship radius $R_{ship} = 12\,\text{m}$).
   - Computes minimum distance to polygon line segments. If penetrating or within $12\,\text{m}$, pushes the ship outward along the segment's outward normal, preventing ships from clipping into land or getting trapped in open bays.

### 2.4 World Spacing & Poisson-Disc Placement
1. **Navigation Corridors:**
   - Poisson candidate scoring filters islands via conservative outer bounding radius, followed by an exact polygon-to-polygon minimum distance test.
   - Guarantees $\ge 500\text{–}600\,\text{m}$ of open navigable ocean between all island territories in the 8-island production world.

### 2.5 Non-Breaking Protocol & Data Evolution
1. **Backward Compatibility:**
   - `Island` maintains `Radius` and `DockRadius` as conservative bounding circles for legacy tools and quick culling.
   - Adds `Coastline [][2]float32` and `Boundary [][2]float32` (relative to island center `(X, Z)`) in the Session JSON and HTTP API.

---

## 3. Milestones & Implementation Roadmap

- [ ] **Milestone 1 — Parametric Spine Profiles & Heightmap Generator (Server)**
  - Implement `server/internal/config/spine.go` with 5 organic spine archetypes.
  - Implement `server/internal/config/heightmap.go` with domain-warped noise, elevation grading (submerged shelf, beach, plateau, peak), and binary PNG/raw export.
  - Unit tests verifying determinism, bounds, and silhouette diversity across 1,000 seeds.

- [ ] **Milestone 2 — Contour Extraction & Territory Polygon Buffering (Server)**
  - Implement `server/internal/config/contour.go` extracting $h = 0$ coastline and buffered $+150\text{–}250\,\text{m}$ territory polygon.
  - Update `Island` data structures with `Coastline` and `Boundary` polygon slices.
  - Unit tests for closed, non-self-intersecting polygons and buffer tolerances.

- [ ] **Milestone 3 — Server HTTP Heightmap Endpoints & Session Integration**
  - Expose `/api/islands/:id/heightmap` and `/api/islands/:id/geometry` in `server/internal/httpapi/server.go`.
  - Wire heightmap and polygon generation into `PoissonGenerator` in `server/internal/config/poisson.go`.
  - Validate minimum water clearance between actual polygon boundaries.

- [ ] **Milestone 4 — Server-Authoritative Point-in-Polygon Docking & Collision**
  - Implement `PointInPolygon` and `SegmentDistance` in `server/internal/sim/polygon.go`.
  - Update `server/internal/sim/dock.go` to use `isle.Boundary` point-in-polygon check.
  - Update `server/internal/sim/collision.go` to test ship hulls against `isle.Coastline` segments with outward sliding response.
  - Unit tests for docking anywhere inside boundary and smooth sliding collision.

- [ ] **Milestone 5 — Client Heightmap Mesh & 3D Territory Ribbon (Client)**
  - Update `IslandMesh.ts` to construct `PlaneGeometry` vertex displacement from downloaded heightmap buffer.
  - Replace circular `RingGeometry` with a 3D closed spline/ribbon tube following the territory boundary polygon.
  - Update `WorldChart.svelte`, `Minimap`, and `MapCanvas.svelte` to render SVG `<polygon>` elements.

- [ ] **Milestone 6 — Full Suite Verification & Regression Testing**
  - End-to-end tests across all server packages and Vitest client suites.
  - Visual verification in browser.

