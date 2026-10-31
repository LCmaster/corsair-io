# Roadmap: Organic Procedural Sandbars & Submerged Tidal Shoals

## 1. Executive Summary & Design Alignment

Following the `/grill-me` design alignment, sandbars are upgraded from generic low-poly circular cones into **server-authoritative organic elongated tidal bars and shoals**:
1. **100% Submerged Shoals**: Depths strictly between $-0.55\text{m}$ (crest plateau) and $-2.5\text{m}$ (shelf edge). Small vessels (Sloops) sail across without hard collision stop, making it intuitive that shoals are shallow water hazards rather than impassable land.
2. **4 Distinct Morphological Archetypes**:
   - `s_ridge`: Sinuous double-harmonic serpentine bar stretching between close parallel islands.
   - `hook`: J-crook barrier spit with a rounded bulb shoulder curling into a hooked tail at open-ocean capes.
   - `crescent`: Boomerang dune with smooth rounded horns curving along arching straits.
   - `teardrop`: Broad asymmetric platform with a wide bulbous head and gentle tapering tail at open deep saddles.
3. **Rounded Bullnose Extremities**: Super-elliptic profile width ($w \propto (1 - |u|^{2.4})^{0.45}$) completely eliminates razor needle points, replacing them with natural blunt parabolic extremities.
4. **Solid Sunlit Plateau & No Holes**: Central plateau ($normR \le 0.55$) maintains a shallow $-0.55\text{m}$ crest across the entire body, colored solid sunlit golden sand (`#f5dfa2`). Turquoise and deep seabed sand appear only along the peripheral bathymetric drop-off ($-1.5\text{m}$ to $-2.5\text{m}$).
5. **Clear Tropical Water (No Milky Halos)**: Ocean shader separates island crashing surf from submerged sandbars, rendering clear tropical turquoise water over shoals so the golden sandbar mesh shines through cleanly with zero artificial circular hollows or holes.
6. **Carta Marina & Minimap**: Organic SVG `<polygon>` with translucent turquoise wash and nautical dashed depth contour border (`stroke-dasharray: 4,3`), with **no text labels or names**.

---

## 2. Component Architecture

```mermaid
graph TD
    A["Island Saddle Coordinates in Poisson / Tectonic"] --> B["GenerateSandbarSpine(isleA, isleB, seed)"]
    B --> C["Parametric Tidal Bar: Angle, Aspect, Harmonic Meander"]
    C --> D["SampleOrganicSandbarPolygon(32 points)"]
    D --> E["server/internal/httpapi: /api/sandbars/:id/geometry"]
    D --> F["server/internal/sim: Oriented Collision / Draft Slowdown"]
    E --> G["client/src/lib/game/entity_store: loadSandbarGeometries()"]
    G --> H["SandbarMesh.ts: Velvety Smooth 3D Mesh"]
    G --> I["WorldChart.svelte: Anonymous Organic SVG Polygon"]
    G --> J["Minimap.svelte: Organic Minimap Polygon"]
```

---

## 3. Fine-Grained Implementation Roadmap

### Phase 1: Server Parametric Tidal Bar Generator & Geometry API
- [x] **Task 1.1 — Parametric Tidal Bar Generator (`server/internal/config/sandbar_spine.go`)**:
  - Implement `GenerateSandbarSpine(isleA, isleB config.Island, seed int64) SandbarSpineProfile`.
  - Calculate major axis orientation $\theta$ pointing along the strait between the two host islands.
  - Set aspect ratio $L/W \in [2.5, 4.0]$ and length $L \in [140\text{m}, 260\text{m}]$.
  - Apply 3-octave harmonic sinusoidal meandering to the spine:
    $$\Delta x_{\text{spine}}(u) = A_1 \sin(2\pi u) + A_2 \cos(4\pi u)$$
  - Generate a 32-point closed organic perimeter polygon.
- [x] **Task 1.2 — Server Config & Poisson/Tectonic Integration**:
  - Update `config.Sandbar` struct with `Polygon [][2]float32`.
  - Update `poisson.go` and `tectonic.go` to attach organic polygons to generated sandbars.
- [x] **Task 1.3 — Sandbar Geometry HTTP Endpoint (`server/internal/httpapi/sandbars.go`)**:
  - Expose `GET /api/sandbars/{id}/geometry` returning `{ id, x, z, radius, polygon }`.
  - Register route in `server/internal/httpapi/server.go`.
- [x] **Task 1.4 — Oriented Collision Check (`server/internal/sim/collision.go`)**:
  - Update `CalculateSandbarModifier`: check oriented bounding box or point-in-polygon of the tidal bar instead of raw circle.
- [x] **Task 1.5 — Server Tests**:
  - Add unit tests in `sandbar_spine_test.go` and `sandbars_api_test.go`.

---

### Phase 2: Client Entity Store & Carta Marina / Minimap
- [x] **Task 2.1 — Entity Store Streaming (`client/src/lib/game/entity_store.ts`)**:
  - Add `polygon?: [number, number][]` to `SandbarData`.
  - Extend `loadSandbarGeometries()` to fetch `/api/sandbars/{id}/geometry`.
- [x] **Task 2.2 — Carta Marina Organic SVG (`WorldChart.svelte`)**:
  - Replace `<circle>` with `<polygon points="...">`.
  - Style with soft turquoise wash (`fill="#80cbc4" fill-opacity="0.28"`), nautical dashed stroke (`stroke="#4db6ac" stroke-dasharray="4,3"`).
  - Remove all text labels (anonymous hazard).
- [x] **Task 2.3 — Minimap Organic SVG (`Minimap.svelte`)**:
  - Render transformed organic polygon on minimap radar without labels.

---

### Phase 3: Velvety Smooth 3D Sandbar Mesh
- [x] **Task 3.1 — Radial / Spine Organic Geometry (`SandbarMesh.ts`)**:
  - Replace low-poly circular grid with high-density polar/spine grid ($24\text{ rings} \times 64\text{ sectors}$).
  - Sample the server-authoritative polygon to shape the perimeter.
  - Crest depth at center $y = -0.55\text{m}$, smoothly tapering parabolically down to $-2.5\text{m}$ at perimeter.
- [x] **Task 3.2 — Velvety Smooth Shading & Gradient Material**:
  - Set `flatShading: false`, `roughness: 0.82`, `metalness: 0.05`.
  - Apply shared vertex normals (`computeVertexNormals()`).
  - Vertex colors: sunlit golden crest `#f5dfa2` ($y > -0.8\text{m}$) $\to$ clear Caribbean turquoise `#80cbc4` ($y \in [-0.8, -1.8\text{m}]$) $\to$ deep seabed sand `#4a7c79` ($y \le -2.0\text{m}$).
- [x] **Task 3.3 — Dynamic Heightmap / Polygon Update**:
  - Add `applyPolygon(polygon: [number, number][])` to `SandbarMesh`.
  - Update `SceneManager.ts` to stream sandbar geometry on load.

---

### Phase 4: Automated Verification & Integration
- [x] **Task 4.1 — Client Unit Tests (`terrain.test.ts`)**:
  - Verify smooth front normals (+Y > 0), vertex color gradients, and polygon application.
- [x] **Task 4.2 — Full Test Run**:
  - Run full server Go suite (`go test ./...`) and client suite (`npm --prefix client test`).
- [x] **Task 4.3 — Git Commit & Documentation**:
  - Commit all changes cleanly on `main`.

