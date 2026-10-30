# Implementation Roadmap: Tectonic Arc & Island Chain Archipelago Generator

## 1. Executive Summary & Design Overview

Through the `/grill-me` design interview, we established that Voronoi partitioning—even with relaxation and empty cells—inherently produces convex, cellular spatial clusters that lack the natural geographic beauty of real-world island archipelagos. 

We replaced Voronoi with a **Tectonic Arc & Island Chain** generator inspired by real maritime island arcs (e.g. the Antilles, Aleutians, and Cyclades):
1. **Grand Outer Arc (4 Islands):** A sweeping primary oceanic ridge curve spanning across the map.
2. **Inner Crescent Chain (2 Islands):** A secondary tighter curved ridge framing central waters.
3. **Lone Deep-Sea Outpost (1 Island):** A solitary pirate haven situated in the vast, deep open-sea gulf.
4. **Submerged Ridge Saddles (3–5 Sandbars):** Tactical shallow-water shoals placed along the arc spline at saddle midpoints between neighboring islands, forming authentic coastal straits while leaving the open gulf 100% deep and clear.
5. **High Seed Variation:** Arc endpoints, apex depth, curvature, and orientation dynamically vary per seed (diagonal sweeps, horseshoe bays, lateral arcs).

---

## 2. Mathematical Formulation & Algorithmic Design

### 2.1 Cubic Bézier Arc Splines
Each island chain is defined by a cubic Bézier curve $\mathbf{B}(t)$ parameterized by $t \in [0, 1]$:

$$\mathbf{B}(t) = (1-t)^3 \mathbf{P}_0 + 3(1-t)^2 t \mathbf{P}_1 + 3(1-t) t^2 \mathbf{P}_2 + t^3 \mathbf{P}_3$$

The tangent vector $\mathbf{B}'(t)$ and perpendicular normal $\hat{\mathbf{u}}_\perp(t)$ at any point along the curve are:
$$\mathbf{B}'(t) = 3(1-t)^2(\mathbf{P}_1 - \mathbf{P}_0) + 6(1-t)t(\mathbf{P}_2 - \mathbf{P}_1) + 3t^2(\mathbf{P}_3 - \mathbf{P}_2)$$
$$\hat{\mathbf{u}}_\perp(t) = \left(\frac{-B'_z}{\|\mathbf{B}'\|}, \; \frac{B'_x}{\|\mathbf{B}'\|}\right)$$

```mermaid
flowchart TD
    Seeds["Seed Initialization & Arc Archetype Selection<br/>(Diagonal Sweep, Horseshoe, Outer Rim)"] --> Bezier["Sample Control Points P0, P1, P2, P3<br/>(Bounded [1000, 7000] with nursery clearance)"]
    Bezier --> OuterArc["Generate Outer Arc Islands (4)<br/>(Non-uniform t, +/-300m lateral jitter)"]
    Bezier --> InnerArc["Generate Inner Crescent Islands (2)<br/>(Secondary arc, tight radius)"]
    OuterArc --> LoneOutpost["Place Lone Deep-Sea Outpost (1)<br/>(Open gulf rejection sampling)"]
    InnerArc --> LoneOutpost
    LoneOutpost --> Sandbars["Place Submerged Ridge Saddles (3-5)<br/>(Arc midpoint t_mid with navigable pass clearance)"]
    Sandbars --> Validate["Config Validation (1000 Seeds)<br/>(Pairwise separation >= dockA + dockB + 220m)"]
```

### 2.2 Island Placement & Lateral Jitter
For an island at parameter $t_k \in (0, 1)$:
$$\mathbf{p}_{\text{island}} = \mathbf{B}(t_k) + \delta_\perp \cdot \hat{\mathbf{u}}_\perp(t_k)$$
where lateral offset $\delta_\perp \in [-300\,\text{m}, +300\,\text{m}]$, and intervals $t_{k+1} - t_k$ vary non-uniformly (e.g. $0.15 \le \Delta t \le 0.35$).

### 2.3 Submerged Ridge Saddle Hazards (Sandbars)
For adjacent islands along an arc at parameters $t_k$ and $t_{k+1}$:
1. Compute midpoint parameter $t_{\text{mid}} = \frac{t_k + t_{k+1}}{2}$.
2. Position candidate: $\mathbf{p}_{\text{sandbar}} = \mathbf{B}(t_{\text{mid}}) + \delta_{\text{sb}} \cdot \hat{\mathbf{u}}_\perp(t_{\text{mid}})$.
3. Sandbar radius: $R_{\text{sandbar}} \in [100\,\text{m}, 135\,\text{m}]$.
4. Enforce deep-water navigation clearances:
   $$\|\mathbf{p}_{\text{sandbar}} - \mathbf{p}_{\text{island}, k}\| > R_{\text{dock}, k} + R_{\text{sandbar}} + 100\,\text{m}$$

### 2.4 Lone Deep-Sea Outpost Placement
Sample a candidate position $\mathbf{p}_{\text{outpost}}$ in the open oceanic gulf:
- Bounds: $[2200\,\text{m}, 5800\,\text{m}] \times [2200\,\text{m}, 5800\,\text{m}]$.
- Nursery clearance: outside $[0, 2250] \times [0, 2150]$.
- Minimum distance to all arc islands: $\|\mathbf{p}_{\text{outpost}} - \mathbf{p}_i\| \ge 1600\,\text{m}$.

---

## 3. Implementation Steps

### Phase 1: Tectonic Arc Generator Implementation (`server/internal/config/`)
- [x] Create `tectonic.go` in `server/internal/config/`:
  - Implement cubic Bézier evaluation ($\mathbf{B}(t)$ and $\hat{\mathbf{u}}_\perp(t)$).
  - Implement arc archetype control point generators (Horseshoe, Diagonal Arc, Crescent Rim).
  - Implement Outer Arc island placement (4 islands) with non-uniform spacing and lateral jitter.
  - Implement Inner Crescent island placement (2 islands).
  - Implement Lone Deep-Sea Outpost placement in the open gulf.
  - Implement Submerged Ridge Saddle sandbars (3–5 shoals) along inter-island arc segments.
  - Pull island names from `GetIslandNames()` and commodities from `GetCommodities()`.
- [x] Update `server/internal/config/generator.go`:
  - Replace `GenerateVoronoiSectors` call with `GenerateTectonicArchipelago`.
  - Remove deprecated `voronoi.go`.

### Phase 2: Automated Testing & Verification
- [x] Update `server/internal/config/generator_test.go`:
  - Verify determinism (identical seed yields identical tectonic archipelago).
  - Verify 1,000 seeds pass all `config.Validate()` rules with 100% success rate.
  - Assert 7 total islands per session (4 Outer + 2 Inner + 1 Outpost).
  - Assert 100% unique island names.
  - Assert all islands maintain $\ge \text{dock}_A + \text{dock}_B + 220\,\text{m}$ clearance.
  - Assert sandbars never overlap island dock rings or player spawn zone.
- [x] Run full server and client test suites:
  - `cd server; go test -count=1 ./...`
  - `npm --prefix client test`
  - `npm --prefix client run check`

### Phase 3: Documentation & Final Verification
- [x] Update `docs/game_mechanics.md` §4.2 (Tectonic Arc Archipelago & Ridge Saddles).
- [x] Save permanent copy of roadmap to `docs/roadmap_tectonic_arc_archipelago.md`.
- [x] Commit under Conventional Commits.

