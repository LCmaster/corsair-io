# Implementation Roadmap: Living Seas & Visual Juice (Phase 7)

## 1. Executive Summary & Design Overview

This roadmap defines the fine-grained engineering implementation plan for **Phase 7: Living Seas & Visual Juice** of `Corsair.io`. 

Based on gameplay evaluation and architectural alignment, the world simulation is technically robust (procedural heightmaps, 20 Hz planar kinematics, and balanced commodity pricing are operational), but open-water sailing currently feels visually stark and ecologically quiet.

The implementation is structured into two sequential phases:
* **Phase A: Visual Polish & Sailing Juice (Milestones 7.1 – 7.3):**
  1. **Dynamic Soft Foaming Wake & Bow Spray:** Replacing the harsh rectangular debug strip with an expanding V-wake ribbon, age/edge smoothstep opacity falloffs, procedural foam noise, and dual bow spray ripples.
  2. **Organic Shoreline Water Shader & Beach Surf:** Replacing circular approximation math in `Ocean.ts` with true organic island distance evaluation, producing seamless shallow-water color transitions and an animated white surf foam contour lapping against sandbars and beaches.
  3. **Carta Marina Organic Coastline Rendering:** Updating `WorldChart.svelte` to render authentic SVG polygon coastlines and organic harbor boundaries directly on the vintage parchment map.
* **Phase B: Living World & AI Trade Lane Convoys (Milestones 7.4 – 7.6):**
  4. **Trade Lane NavGraph & Inter-Island Shipping Arteries:** Constructing a persistent navigation graph along the most profitable commercial routes and neighbor straits connecting the 8 archipelago markets.
  5. **Autonomous AI Convoy Behaviors:** Deploying AI merchant galleons sailing commercial routes, corsair privateers lurking in straits, and naval patrols guarding harbor waters.
  6. **Convoy Combat & Classic Looting:** Ensuring AI ships integrate seamlessly with existing broadside ballistics and drop standard cargo/gold shipwreck crates upon sinking.

---

## 2. Mathematical, Architectural & Visual Specifications

### 2.1 Soft Foaming Wake Ribbon Dynamics
In `WakeRibbon.ts`, ship movement currently leaves a flat, constant-width quad strip that abruptly cuts off.

The new model implements an expanding hydro-acoustic wake:
* **Width Expansion:** As a recorded wake sample ages ($t_{\text{age}} \in [0, T_{\text{life}}]$, with $T_{\text{life}} = 4.0\,\text{s}$), the half-width $W(t)$ expands quadratically:
  $$W(t_{\text{age}}) = W_{\text{stern}} \cdot \left(1.0 + 3.8 \cdot \left(\frac{t_{\text{age}}}{T_{\text{life}}}\right)^{1.2}\right)$$
  where $W_{\text{stern}} = 2.2\,\text{m}$ for Sloop, scaling with ship beam width.
* **Double-Crest V-Wake Profile:** Instead of uniform brightness, the cross-wake profile $u \in [0, 1]$ models the dual Kelvin wake crests with a depression in the middle:
  $$\alpha_{\text{lateral}}(u) = \exp\left(-\frac{(u - 0.15)^2}{2\sigma^2}\right) + \exp\left(-\frac{(u - 0.85)^2}{2\sigma^2}\right) + 0.35 \cdot (1 - |2u - 1|)$$
* **Temporal Alpha Fade:**
  $$\alpha_{\text{age}}(t) = (1.0 - t_{\text{age}} / T_{\text{life}})^{1.4}$$
* **Foam Breakup:** Modulated with high-frequency procedural hash noise in GLSL to simulate aerated whitecaps and bubble dissipation.
* **Bow Wave Spray:** At velocities $v > 12\,\text{knots}$, lateral bow vertices emit synchronized spray particles.

### 2.2 Organic Shoreline Water Shader
In `Ocean.ts`, the shader evaluates distance to shore using:
$$\text{dist} = \|\mathbf{x} - \mathbf{c}_i\| - R_i$$
which assumes circular islands and clashes with the organic heightmap geometry.

* **Convex Hull / Polygon Distance Field:** The client passes island boundary and coastline centroids/radii or sampled polygon hulls into shader uniforms `uIslandBounds[8]`.
* **Dynamic Shore Foam:** For pixels within distance $d \in [0, 25\,\text{m}]$ of emergent land:
  $$\text{Foam}(d, t) = \text{smoothstep}(20.0, 0.0, d) \cdot \max\left(0, \sin(0.8 \cdot d - 3.2 \cdot t) \cdot 0.8 + 0.2\right)$$
  producing rhythmic wave lapping against the shore.
* **Optical Shallows:** Seamless Wind Waker color gradient:
  - $d < 15\,\text{m}$: Ultra-clear pale cyan (`#a7f3d0` to `#6ee7b7`) with transparency $\alpha \approx 0.25$, revealing golden seabed.
  - $15\,\text{m} \le d \le 120\,\text{m}$: Tropical turquoise (`#06b6d4` to `#0284c7`).
  - $d > 120\,\text{m}$: Deep oceanic nautical navy (`#0c4a6e`).

### 2.3 Carta Marina Organic Coastline Rendering
In `WorldChart.svelte`, the `<circle>` tags are replaced with `<path>` elements:
* Polygon coordinates $(X_w, Z_w)$ from `isle.coastline` are projected through `worldToChart`:
  $$x_c = \frac{X_w}{W} \cdot S_{\text{chart}}, \quad y_c = \left(1 - \frac{Z_w}{W}\right) \cdot S_{\text{chart}}$$
* Rendered with aged copper-green fill (`#4d7c0f` / `#365314`), subtle relief drop-shadow, and a vintage dashed harbor boundary ring (`#0284c7` at $30\%$ opacity).

### 2.4 Trade Lane NavGraph & Autonomous Convoys
* **NavGraph Waypoints:** The server precalculates deep-water spline waypoints between adjacent islands (Delaunay edges cleared of island collision hulls).
* **Bot Role Allocation (Target 32 Autonomous Vessels):**
  - **40% Traders (Merchant Convoys):** Sail along scheduled inter-island trade routes. When entering safe harbor, they dock for 20s before embarking on the next leg.
  - **35% Coastal Patrols:** Circumnavigate island dock boundaries, engaging pirates within 80m.
  - **25% Corsair Raiders:** Patrol high-traffic straits (e.g. between Tobago and Emerald Crown) and hunt lone merchant vessels.
* **Combat & Drops:** Sinking an AI ship triggers standard `SpawnShipwreckCrates`, maintaining 100% compatibility with existing salvaging mechanics.

---

## 3. Step-by-Step Implementation Roadmap

### Phase 7A: Visual Polish & Sailing Juice

- [ ] **Milestone 7.1: Soft Foaming Wake Ribbon & Bow Spray**
  - [ ] 7.1.1: Refactor `WakeRibbon.ts` vertex generator with quadratic width expansion $W(t)$ and dual Kelvin wake crests.
  - [ ] 7.1.2: Update `WakeRibbon` GLSL fragment shader with smoothstep lateral alpha, exponential age dissipation, and high-frequency foam noise.
  - [ ] 7.1.3: Add speed-dependent bow spray ribbons in `SloopMesh.ts` triggering above $12\,\text{knots}$.
  - [ ] 7.1.4: Update unit tests in `wake_ribbon.test.ts` and verify visual behavior.

- [ ] **Milestone 7.2: Organic Shoreline Water Shader & Surf Line**
  - [ ] 7.2.1: Update `SceneManager.ts` and `Ocean.ts` to receive organic island polygon hulls/bounds.
  - [ ] 7.2.2: Implement polygon-aware distance falloff in `Ocean.ts` vertex/fragment shaders.
  - [ ] 7.2.3: Add animated beach surf foam equation in `Ocean.ts`.
  - [ ] 7.2.4: Verify tests in `ocean.test.ts`.

- [ ] **Milestone 7.3: Carta Marina Organic Coastline Rendering**
  - [ ] 7.3.1: Update `WorldChart.svelte` to read `isle.coastline` and `isle.dockBoundary`.
  - [ ] 7.3.2: Generate smooth closed SVG path strings with vintage styling.
  - [ ] 7.3.3: Verify chart rendering in client and ensure unit tests pass.

---

### Phase 7B: Living World & AI Trade Lane Convoys

- [ ] **Milestone 7.4: Trade Lane Navigation Corridors**
  - [ ] 7.4.1: Implement inter-island navigable trade corridor waypoints in `server/internal/config/navgraph.go`.
  - [ ] 7.4.2: Ensure all waypoints clear island collision polygons with at least $150\,\text{m}$ sea room.
  - [ ] 7.4.3: Add unit tests validating corridor paths between all 8 islands.

- [ ] **Milestone 7.5: Autonomous Convoy & Strait Ambush AI**
  - [ ] 7.5.1: Extend `server/internal/sim/bot.go` with waypoint-following state machine for `BotArchetypeTrader`.
  - [ ] 7.5.2: Implement strait loitering behavior for `BotArchetypeCorsair`.
  - [ ] 7.5.3: Implement island perimeter patrol circles for `BotArchetypePatrol`.
  - [ ] 7.5.4: Add unit tests in `bot_test.go`.

- [ ] **Milestone 7.6: Verification & End-to-End Playtesting**
  - [ ] 7.6.1: Run full server test suite `go test ./...`.
  - [ ] 7.6.2: Run full client test suite `npm test`.
  - [ ] 7.6.3: Verify live gameplay in browser: sailing wake aesthetics, beach foam, Carta Marina polygons, and encountering active AI trade convoys.
