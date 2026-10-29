# Implementation Roadmap: Voronoi Archipelago Generation & Dynamic Safe Spawning

## 1. Executive Summary & Problem Context

The existing world generation in `server/internal/config/generator.go` relies on unguided rejection sampling across a bounding box, backed by a fallback circle. This occasionally produces clustered islands, narrow chokepoints, or underutilized oceanic quadrants. Furthermore, player spawning is locked to a legacy rectangular box in the South-West corner (`[400, 1600) x [400, 1480)` in `sim/session.go`), creating predictable spawn camping and artificial crowding.

This roadmap outlines the complete overhaul of world terrain generation and player spawning:
1. **Voronoi Sector Partitioning:** Partitioning the $8000 \times 8000$ ocean map into **7 to 9 major Voronoi sectors** using Lloyd's relaxation, placing islands at organically jittered centroids.
2. **Boundary Hazards (Sandbars & Reefs):** Procedurally positioning 1 to 2 shallow sandbars along the Voronoi boundary edges between neighboring sectors, establishing natural nautical straits and trade chokepoints.
3. **Dynamic Open-Sea Safe Spawning:** Replacing the legacy South-West spawn box with map-wide safe spawning that guarantees $\ge 600\,\text{m}$ separation from other ships and full clearance from island safe harbor perimeters.

---

## 2. Mathematical Formulation & Algorithmic Design

### 2.1 Voronoi Sector Partitioning & Centroid Jitter
Let the world domain be $\Omega = [M, L - M] \times [M, L - M]$, where $L = 8000\,\text{m}$ and $M = 600\,\text{m}$ (buoy margin).

1. **Seed Initialization:** Generate $N \in [7, 9]$ initial seed points $\mathbf{S} = \{\mathbf{s}_1, \dots, \mathbf{s}_N\}$ using stratified rejection sampling with a minimum seed distance $d_{\text{seed}} \ge 1800\,\text{m}$.
2. **Lloyd's Relaxation (1–2 Iterations):**
   - For each seed $\mathbf{s}_i$, compute its Voronoi cell $V_i = \{\mathbf{x} \in \Omega : \|\mathbf{x} - \mathbf{s}_i\| \le \|\mathbf{x} - \mathbf{s}_j\| \; \forall j \ne i\}$.
   - Compute cell centroid $\mathbf{c}_i = \frac{1}{\text{Area}(V_i)} \iint_{V_i} \mathbf{x} \, dA$.
   - Relax seed: $\mathbf{s}'_i \leftarrow \mathbf{c}_i$.
3. **Island Centroid Jitter:**
   To prevent artificial geometric perfection, apply an organic polar jitter:
   $$\mathbf{p}_{\text{island}, i} = \mathbf{s}'_i + (r_{\text{jitter}} \cos \theta, \; r_{\text{jitter}} \sin \theta)$$
   where $r_{\text{jitter}} \in [0, 0.20 \times \bar{R}_{\text{cell}}]$ and $\theta \in [0, 2\pi)$.

```mermaid
flowchart TD
    InitSeeds["1. Stratified Seed Generation<br/>(7-9 Seeds in [600, 7400], d >= 1800m)"] --> Lloyd["2. Lloyd's Relaxation<br/>(Smooth Voronoi Cell Polygons)"]
    Lloyd --> Jitter["3. Centroid Jitter & Island Placement<br/>(Organic Offset in Inner 50% of Cell)"]
    Jitter --> Edges["4. Voronoi Edge Extraction<br/>(Compute Inter-Island Bisectors)"]
    Edges --> Hazards["5. Border Hazard Placement<br/>(1-2 Sandbars on Midpoints with Channels)"]
```

### 2.2 Boundary Hazards (Sandbars & Shoals)
For each pair of adjacent Voronoi cells $(V_i, V_j)$ sharing an edge:
1. Identify the boundary midpoint $\mathbf{m}_{ij} = \frac{\mathbf{p}_i + \mathbf{p}_j}{2}$.
2. Along the perpendicular bisector segment connecting the Voronoi vertices, sample a position $\mathbf{p}_{\text{sandbar}} = \mathbf{m}_{ij} + \hat{\mathbf{u}}_{\text{edge}} \cdot \delta$, where $\delta$ is an offset leaving at least $400\,\text{m}$ of navigable deep water between the sandbar edge and the island dock rings.
3. Assign sandbar radius $R_{\text{sandbar}} \in [100, 160]\,\text{m}$.

### 2.3 Dynamic Safe Player Spawning
When a player embarks or respawns, `SessionManager.SpawnShip()` executes candidate sampling:
1. Sample candidate $\mathbf{p}_{\text{cand}} \in [600, L - 600] \times [600, L - 600]$.
2. **Island Clearance Condition:**
   $$\forall \text{island } i, \quad \|\mathbf{p}_{\text{cand}} - \mathbf{p}_{\text{island}, i}\| > R_{\text{dock}, i} + 150\,\text{m}$$
3. **Player Separation Condition:**
   $$\forall \text{active ship } s, \quad \|\mathbf{p}_{\text{cand}} - \mathbf{p}_s\| \ge 600\,\text{m}$$
4. Rejection sampling with up to 100 attempts. If the server is crowded, pick the candidate that maximizes $\min_{s} \|\mathbf{p}_{\text{cand}} - \mathbf{p}_s\|$.
5. Grant standard 5.0-second spawn damage immunity upon entity creation.

---

## 3. Fine-Grained Phase Breakdown

### Phase 1: Voronoi Generator Implementation (`server/internal/config/`)
- [x] Create `voronoi.go` in `server/internal/config/`:
  - Implement 2D Voronoi / Delaunay seed relaxation.
  - Implement centroid calculation and bounded organic jitter.
  - Implement edge extraction for adjacent cells.
- [x] Refactor `generator.go`:
  - Replace naive rejection loop with `GenerateVoronoiArchipelago(seed int64, worldSize float32)`.
  - Place 7 to 9 islands with randomized pirate names, pricing, and radii ($R \in [180, 260]$, $\text{DockRadius} \in R + [150, 220]$).
  - Place 3 to 6 sandbars along Voronoi border edges ensuring navigable deep-water passes.
  - Remove legacy `hitsSpawnZone` checks and SW rectangle bounding.

### Phase 2: Dynamic Safe Player Spawning (`server/internal/sim/`)
- [x] Update `server/internal/sim/session.go`:
  - Refactor `spawnNewSloop(captain string)` in `SessionManager`:
    - Query world islands and active ships.
    - Implement safe open-sea candidate generator ($\ge 600\,\text{m}$ ship separation, $> \text{DockRadius} + 150\,\text{m}$ island clearance).
    - Remove hardcoded South-West coordinates `400 + (nextSpawnIndex * 120) % 1200`.

### Phase 3: Automated Testing & Verification
- [x] Update `server/internal/config/generator_test.go`:
  - Verify deterministic generation (same seed yields identical Voronoi layout).
  - Verify 1,000 seeds pass all `config.Validate()` rules with zero errors.
  - Assert all islands maintain $\ge 1400\,\text{m}$ pairwise separation across all seeds.
  - Assert sandbars do not overlap island safe harbor rings.
- [x] Update `server/internal/sim/session_test.go`:
  - Test concurrent player spawns: verify no two players spawn within $600\,\text{m}$ of each other.
  - Verify no player spawns inside an island dock ring or on an island beach.

### Phase 4: Documentation & Final Verification
- [x] Update `docs/game_mechanics.md`:
  - Update §4.1 (Dynamic World Spawning & Safe Buffers).
  - Update §4.3 (Voronoi Archipelago Layout & Border Shoals).
- [x] Save permanent copy of roadmap to `docs/roadmap_voronoi_island_generation.md`.
- [x] Run full test suites:
  - Server: `cd server; go test -count=1 ./...`
  - Client: `npm --prefix client test`
  - Svelte check: `npm --prefix client run check`
- [x] Git commit under Conventional Commits.
