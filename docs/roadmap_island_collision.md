# Implementation Roadmap: Island Shoreline Collision & Tangential Sliding

## 1. Executive Summary

This roadmap defines the implementation steps to resolve ships penetrating landmasses ("sailing inside islands"). The authoritative server already defined `ResolveIslandCollision`, but it was never invoked during the simulation tick in `manager.go`. We will enhance the collision resolution to provide an arcade-smooth tangential sliding response with outward heading assist, integrate it into the 20 Hz simulation loop, verify with automated tests, and document the mechanics.

---

## 2. Technical Architecture & Physics Formulas

### 2.1 Contact Geometry & Overlap Resolution
For a ship at position $\mathbf{p}_{\text{ship}} = (x_s, z_s)$ and an island at $\mathbf{p}_{\text{isle}} = (x_i, z_i)$ with terrain landmass radius $R_i$, docking perimeter ring $R_{\text{dock}}$, and ship radius $R_s = 12.0\,\text{m}$:

The hard collision boundary is placed halfway between the island terrain radius and the docking ring:
$$R_{\text{collision}} = \frac{R_i + R_{\text{dock}}}{2}$$

$$\mathbf{d} = \mathbf{p}_{\text{ship}} - \mathbf{p}_{\text{isle}} = (dx, dz)$$

$$\text{dist} = \|\mathbf{d}\| = \sqrt{dx^2 + dz^2}$$

$$\text{minDist} = R_{\text{collision}} + R_s$$

If $\text{dist} < \text{minDist}$, collision occurs:
$$\hat{\mathbf{n}} = \frac{\mathbf{d}}{\text{dist}} = (nx, nz) \quad (\text{outward normal from island center})$$

The ship's position is firmly projected to the contact perimeter:
$$\mathbf{p}'_{\text{ship}} = \mathbf{p}_{\text{isle}} + \hat{\mathbf{n}} \cdot \text{minDist}$$

### 2.2 Trade Route Integrity & Inter-Island Spacing
To ensure genuine open-water trading routes and prevent strong players from camping adjacent ports and bullying newcomers:
- Pairwise island spacing requires:
  $$\text{dist}(A, B) \ge \text{DockRadius}_A + \text{DockRadius}_B + \text{TradeCorridor}$$
- The procedural generator guarantees $\ge 500\,\text{m}$ of open water between safe harbors, scattering ports across the map.

### 2.3 Tangential Sliding & Velocity Projection
The ship's forward velocity heading unit vector is:
$$\hat{\mathbf{v}} = (\sin(\theta_{\text{heading}}), \cos(\theta_{\text{heading}}))$$

The inward normal velocity component is:
$$v_n = \hat{\mathbf{v}} \cdot \hat{\mathbf{n}}$$

If the ship is moving into the land ($v_n < 0$):
- Decompose forward velocity into normal and tangential components.
- Cancel the penetrating normal velocity.
- Apply a $40\%$ tangential speed damping factor ($v' = v \cdot 0.60$), allowing the captain to glide along the coastline.

### 2.4 Outward Heading Deflection Assist
To prevent vessels from becoming nose-locked into the beach:
- Determine which side of the shoreline normal the ship is angled towards.
- Calculate cross product: $C = \hat{\mathbf{n}}_x \hat{\mathbf{v}}_z - \hat{\mathbf{n}}_z \hat{\mathbf{v}}_x$.
- Nudge the ship heading $\theta$ towards the tangent direction by a gentle angular correction factor $\Delta \theta = 0.08\,\text{rad}$ per tick, naturally steering the bow back out to open waters.

---

## 3. Fine-Grained Phase Breakdown

### Phase 1: Enhanced Collision Mathematics & Halfway Boundary (Track C)
- [x] Update `ResolveIslandCollision(ship *ShipEntity, island config.Island)` in `server/internal/sim/collision.go`:
  - Calculate collision boundary halfway between island and dock ring: $R_{\text{collision}} = (R_i + R_{\text{dock}}) / 2$.
  - Calculate outward normal $\hat{\mathbf{n}}$.
  - Project position to $\text{minDist} = R_{\text{collision}} + R_s$.
  - Cancel penetrating normal velocity while preserving tangential slide.
  - Apply outward heading deflection assist.
  - Dampen linear speed by $40\%$.

### Phase 2: Authoritative Sim Integration & Inter-Island Trade Spacing (Track M)
- [x] Update `Manager.step()` in `server/internal/sim/manager.go`:
  - Retrieve `m.world.Islands()`.
  - In kinematics loop or collision step, iterate over all ships and all islands.
  - Invoke `ResolveIslandCollisions(ships, islands)`.
  - Ensure moored ships already stationary remain unaffected.
- [x] Update `server/internal/config/config.go` & `generator.go`:
  - Enforce non-overlapping dock perimeters with open-water trade corridor buffers ($\ge 500\,\text{m}$ in generator, $\ge 200\,\text{m}$ in validation).
  - Protect newcomers against port griefing and create authentic trading voyages.

### Phase 3: Unit Testing & Physics Verification (Track T)
- [x] Add comprehensive tests in `server/internal/sim/collision_test.go`:
  - `TestCollision_IslandPushout`: asserts ship moving directly towards center is stopped at `minDist`.
  - `TestCollision_IslandGlancingDeflection`: asserts diagonal approach preserves tangential movement and deflects heading outward.
  - `TestCollision_IslandDockPerimeterFreeSailing`: asserts vessel can safely sail in the $(R_{\text{collision}}, \text{DockRadius})$ water band.
  - `TestCollision_ResolveIslandCollisions_SkipsDocked`: asserts docked vessels remain unaffected.
- [x] Run full test suites:
  - `cd server; go test -count=1 ./...`
  - `npm --prefix client test`
  - `npm --prefix client run check`

### Phase 4: Documentation & Final Verification (Track D)
- [x] Update `docs/game_mechanics.md` (§4.3 Static Hazard & Island Collisions, Halfway Shoreline, Inter-Island Distance).
- [x] Update roadmap checkboxes and commit changes.

