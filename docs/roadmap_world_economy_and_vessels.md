# Implementation Roadmap: World, Economy & Vessel Architecture

## 1. Executive Summary & Design Overview

This roadmap defines the comprehensive engineering implementation plan reconciling `IMPROVEMENT_IDEAS.md` with the `Corsair.io` codebase. 

The implementation establishes:
1. **Poisson-Disc / Blue-Noise World Generator (8 Default Islands):** Replaces the tectonic spline generator with blue-noise minimum distance sampling, whole-layout scoring, and clearance enforcement over an $8,000 \times 8,000$ world.
2. **Economic Archetypes & 10-Commodity Catalogs:** Exactly 10 distinct commodities per island (80 total catalog entries across 8 islands) driven by 8 designer-authored economic archetypes, adhering to archipelago rarity quotas (Common: 4–5 ports, Regional: 3 ports, Rare: 2 ports).
3. **Strict Base-Price Floor & Dumping Rules:** All catalog prices are strictly greater than global base price ($catalogPrice > basePrice$). Unlisted cargo can be dumped (sold only) for exactly $1.0\times basePrice$ with zero arbitrage exploit risk.
4. **Internal Navigation Graph & Horizon Validation:** A server-internal graph (Delaunay/RNG) computing kinematic sailing travel times to validate that all 25 commodities have profitable Short-haul (1 hop), Regional (2–3 hops), and Long-haul trade routes.
5. **Vessel Progression & Upgrades (Phase 1):** Sloop Variants (Standard, Reinforced, Raider) and 3 upgrade trees (Hull, Sails, Cannons) with server-authoritative derived stats.

---

## 2. Mathematical & Algorithmic Formulation

### 2.1 Poisson-Disc World Placement & Candidate Layout Scoring
The world map is an $8,000 \times 8,000$ unit ocean plane bounded with a $500\,\text{m}$ edge margin and South-West starter sanctuary clearance $[0, 2250] \times [0, 2150]$.

* **Candidate Sampling:** Blue-noise / Poisson-disc candidate points sampled with minimum center distance $d_{\min} \in [1500\,\text{m}, 1600\,\text{m}]$ and soft maximum nearest-neighbor distance $d_{\max} \le 3500\,\text{m}$.
* **Pairwise Water Clearance:**
  $$\|\mathbf{p}_i - \mathbf{p}_j\| \ge R_{\text{dock}, i} + R_{\text{dock}, j} + 500\,\text{m}$$
* **Whole-Layout Scoring:**
  Generate $K = 64$ candidate complete layouts using seeded RNG and select the highest scoring layout:
  $$S_{\text{layout}} = 0.30 \cdot S_{\text{spacing}} + 0.25 \cdot S_{\text{navigation}} + 0.25 \cdot S_{\text{coverage}} + 0.20 \cdot S_{\text{openOcean}}$$
  where:
  - $S_{\text{spacing}}$ penalizes clustered island centers ($d_{ij} < 1800\,\text{m}$).
  - $S_{\text{navigation}}$ rewards balanced nearest-neighbor distances between $2000\,\text{m}$ and $2800\,\text{m}$.
  - $S_{\text{coverage}}$ rewards spatial dispersion across quadrant bounds without forcing a rigid grid.
  - $S_{\text{openOcean}}$ rewards maintaining continuous navigable open-water corridors.

### 2.2 The 8 Designer-Authored Economic Archetypes
Each of the 8 islands is assigned one of 8 distinct archetypes:

| ID | Archetype | Signature Exports (3–4) | Supporting Goods (3) | Primary Imports (3–4) |
|:---|:---|:---|:---|:---|
| 1 | **Agricultural Heartland** | Corn, Rice, Wheat, Honey | Sugar, Coffee, Cocoa | Meat, Ale, Molasses |
| 2 | **Provisioning Island** | Meat, Corn, Rice, Wheat | Honey, Leather, Wool | Ale, Sugar, Charcoal |
| 3 | **Distillery & Tavern Port** | Rum, Molasses, Sugar, Honey | Coffee, Cocoa, Tobacco | Ale, Wine, Spices |
| 4 | **Textile & Craft Center** | Cotton, Silk, Wool, Carpet | Leather, Gems, Perfume | Incense, Honey, Tobacco |
| 5 | **Spice & Exotic Goods** | Spices, Vanilla, Coffee, Cocoa | Sugar, Tobacco, Incense | Perfume, Gems, Rice |
| 6 | **Grand Merchant Port** | Silk, Carpet, Coffee, Wine | Rum, Tobacco, Spices | Gems, Perfume, Leather |
| 7 | **Maritime Supply Port** | Charcoal, Leather, Wool, Meat | Cotton, Sugar, Corn | Rum, Honey, Ale |
| 8 | **Exotic Freeport** | Ivory, Gems, Vanilla, Perfume | Incense, Silk, Carpet | Spices, Coffee, Rum |

### 2.3 Rarity Quotas (80 Total Catalog Slots)
* **Common (9 commodities):** Corn, Rice, Wheat, Meat, Honey, Ale, Charcoal, Leather, Wool $\rightarrow$ appear in **4 to 5 island catalogs** each ($\approx 37$ slots).
* **Regional (11 commodities):** Sugar, Coffee, Cocoa, Tobacco, Rum, Wine, Molasses, Cotton, Spices, Silk, Carpet $\rightarrow$ appear in **3 island catalogs** each ($33$ slots).
* **Rare (5 commodities):** Vanilla, Ivory, Perfume, Incense, Gems $\rightarrow$ appear in **2 island catalogs** each ($10$ slots).
* **Total slots across 8 islands:** $37 + 33 + 10 = \mathbf{80 \text{ slots strictly}}$ (exactly 10 per island).

### 2.4 Strict Base Floor Pricing & Distance Premiums
Let $P_{\text{base}}(c)$ be the global base price of commodity $c$.
For any island $i$ where $c \in \text{Catalog}_i$:
$$P_{\text{catalog}}(i, c) = \text{round}\Big(P_{\text{base}}(c) \cdot \big(1 + \pi(i, c)\big)\Big)$$
where the price premium $\pi(i, c) > 0$:
* **Signature Exports:** $\pi_{\text{export}} \in [0.05, 0.15]$ (Producer price: $+5\%$ to $+15\%$ above base).
* **Supporting Goods:** $\pi_{\text{supporting}} \in [0.25, 0.40]$ ($+25\%$ to $+40\%$ above base).
* **Consumer Imports:** $\pi_{\text{import}} = \pi_{\text{base\_import}} + \pi_{\text{distance}}$
  - $\pi_{\text{base\_import}} \in [0.50, 0.85]$
  - $\pi_{\text{distance}} = \min\left(0.15, \; 0.15 \cdot \frac{T_{\text{sail}}(i, \text{nearest\_producer})}{T_{\max}}\right)$
* **Non-Catalog Dumping Price:**
  $$P_{\text{dump}}(c) = P_{\text{base}}(c) \quad (\text{Sell-only, no purchases permitted})$$
Because all catalog purchase prices $> P_{\text{base}}(c)$ and dumping is strictly $= P_{\text{base}}(c)$, buying cargo and dumping it anywhere yields a guaranteed loss, eliminating all dumping arbitrage exploits.

### 2.5 Internal Navigation Graph & Kinematic Travel Times
* Graph $G = (V, E)$ where vertices $V$ are the 8 island centers.
* Edges $E$ are built via Relative Neighborhood Graph (RNG) / Delaunay triangulation, ensuring no disconnected nodes and reflecting natural maritime neighbor routes.
* Edge weight $T_{\text{sail}}(u, v) = \frac{\|\mathbf{p}_u - \mathbf{p}_v\|}{v_{\text{cruise}}}$, where cruising speed $v_{\text{cruise}} = 35\,\text{knots} \approx 18.0\,\text{m/s}$.
* **Trade Horizon Categories:**
  - **Short-Haul:** 1 hop in $G$ ($T_{\text{sail}} \le 120\,\text{s}$). Quick capital turnover, low voyage risk.
  - **Regional:** 2 to 3 hops in $G$ ($150\,\text{s} \le T_{\text{sail}} \le 300\,\text{s}$). Multi-island voyage with higher profit margin.
  - **Long-Haul:** Distant specialist connection ($T_{\text{sail}} > 300\,\text{s}$). Premium payoff across the map.

---

## 3. Fine-Grained Implementation Phases

```mermaid
flowchart TD
    P1["Phase 1: Poisson-Disc World Gen & 8 Islands<br/>(Poisson sampling, layout scorer, sandbars, tests)"] --> P2["Phase 2: Economic Archetypes & 10-Item Catalogs<br/>(8 archetypes, rarity quotas, pricing > base, dumping)"]
    P2 --> P3["Phase 3: Internal Navigation Graph & Horizon Validator<br/>(RNG graph, kinematic travel time, horizon validation)"]
    P3 --> P4["Phase 4: Port Dumping & UI Integration<br/>(Server dump tx handler, Svelte Port Dock dump button)"]
    P4 --> P5["Phase 5: Sloop Variants & Upgrade System<br/>(Standard/Reinforced/Raider, Hull/Sail/Cannon trees)"]
```

### Phase 1: Poisson-Disc World Generator & 8 Default Islands
- [ ] **1.1 Algorithm Implementation:**
  - File: `server/internal/config/poisson.go` (or `generator.go`)
  - Implement blue-noise sampling with minimum center distance $d_{\min} = 1550\,\text{m}$, edge margin $500\,\text{m}$, and starter nursery clearance $[0, 2250] \times [0, 2150]$.
  - Generate candidate sets for $N = 8$ islands (configurable for $N \in \{7, 8, 9\}$ in test harnesses).
- [ ] **1.2 Layout Evaluation & Selection:**
  - Score candidate layouts across spacing, navigation openness, quadrant coverage, and water clearance.
  - Position 3 to 5 Sandbars in navigable straits between neighbor islands with clearance verification.
- [ ] **1.3 Tests & Verification:**
  - File: `server/internal/config/generator_test.go`
  - Run 1,000 deterministic seed tests validating all placement constraints, footprint clearances, and 100% same-seed reproducibility.

### Phase 2: 10-Item Catalogs, Economic Archetypes & Strict Base Pricing
- [ ] **2.1 Archetype Definitions & Structs:**
  - File: `server/internal/config/archetypes.go`
  - Define `EconomicArchetype` struct with Signature, Supporting, and Import commodity IDs.
  - Implement the 8 designer-authored archetypes.
- [ ] **2.2 Catalog Builder & Rarity Allocation:**
  - File: `server/internal/config/economy.go`
  - Deterministically shuffle archetypes $1\text{-to-}1$ to the 8 selected island names per seed.
  - Allocate exactly 10 distinct commodities per island (3–4 Signature Exports + 6–7 Imports/Supporting).
  - Guarantee rarity quotas: Common (4–5 ports), Regional (3 ports), Rare (2 ports).
- [x] **2.3 Pricing Engine with Strict Floor:**
  - Apply $+5\% - 15\%$ for exports, $+25\% - 40\%$ for supporting, $+50\% - 85\%$ for imports.
  - Set non-catalog dumping price strictly to $1.0\times basePrice$.
- [x] **2.4 Tests & Validation:**
  - File: `server/internal/config/economy_test.go`
  - Validate: 80 total slots, all 25 commodities traded, every commodity has a profitable destination, all catalog prices $> basePrice$.

### Phase 3: Internal Navigation Graph & Trade Horizon Validation
- [x] **3.1 Graph Construction:**
  - File: `server/internal/config/navgraph.go`
  - Build Relative Neighborhood Graph (RNG) / Delaunay graph between island centers.
  - Compute edge weights as estimated travel times based on $35\,\text{knot}$ cruising speed.
- [x] **3.2 Distance Premium Integration:**
  - Modulate import price premiums with up to $+15\%$ distance markup from nearest producer.
- [x] **3.3 Trade Horizon Validator:**
  - File: `server/internal/config/trade_validator.go` / `server/internal/config/economy.go`
  - Verify that each generated world contains an active mix of Short-haul, Regional, and Long-haul routes.
  - Verify no single island monopolizes trade.

### Phase 4: Port Dumping & UI Integration
- [x] **4.1 Server Authoritative Dumping Handler:**
  - Files: `server/internal/sim/port.go`
  - Permit selling non-catalog commodities at exactly $1.0\times basePrice$. Disallow purchases of non-catalog goods.
- [x] **4.2 Client Port Dock Interface Update:**
  - Files: `client/src/lib/components/game/port/MarketTab.svelte` & `port_constants.ts`
  - Display the 10 catalog goods cleanly with single price and Buy/Sell controls.
  - If ship cargo contains unlisted commodities, display a "Dump for $X" button with base-price payout.
- [x] **4.3 Integration Tests:**
  - File: `server/internal/sim/port_test.go` and client Vitest tests.

### Phase 5: Sloop Variants & Equipment Upgrades (Phase 1)
- [x] **5.1 Variant Model & Stats:**
  - Files: `server/internal/sim/world.go`, `kinematics.go` & `client/src/lib/game/constants.ts`
  - Implement Standard (100 HP, 35 kt, 6 cargo), Reinforced (130 HP, 30 kt, 8 cargo), and Raider (85 HP, 40 kt, 4 cargo).
- [x] **5.2 Dynamic Kinematics & Upgrade Scaling:**
  - `ShipEntity.MaxSpeed()` dynamically integrates base variant max speed and sail rigging upgrades (+1.5 kt, +3.5 kt, +6.0 kt).
  - Wired into `StepShipKinematics` and verified with unit tests.
- [ ] **5.3 Visual Representation:**
  - In `SloopMesh.ts`, reflect variant hulls/trim on the GLTF ship model.
- [ ] **5.4 Full Suite Verification:**
  - End-to-end tests for combat, kinematics, trading, and progression.

---

### Phase 6: Organic Procedural Island Generation & Shape-Aware Territory
*Full technical architecture specification: [`docs/organic_island_generation_spec.md`](file:///d:/Workspace/corsair-io/docs/organic_island_generation_spec.md)*

- [x] **6.1 Parametric Spine Profiles & Heightmap Generator (Server):**
  - Implement 5 structural spine archetypes (Crescent, Elongated, Twin-Peak, Deep Bay, Multi-Peninsula) in `server/internal/config/spine.go`.
  - Domain-warped Simplex noise elevation grid synthesis ($128 \times 128$) in `server/internal/config/heightmap.go`.
- [x] **6.2 Contour Extraction & Territory Polygon Buffering (Server):**
  - Extract $h=0$ coastline contour and compute outward-buffered ($+150\text{--}250\,\text{m}$) territory polygon in `server/internal/config/contour.go`.
  - Non-breaking extension to `Island` struct with `Coastline` and `Boundary` polygon coordinate arrays.
- [x] **6.3 HTTP Heightmap Endpoints & Session Integration:**
  - Expose `/api/islands/:id/heightmap` and `/api/islands/:id/geometry` in `server/internal/httpapi/server.go`.
  - Enforce polygon-to-polygon navigable water clearance ($\ge 500\text{--}600\,\text{m}$) in `server/internal/config/poisson.go`.
- [x] **6.4 Server Point-in-Polygon Docking & Hull Sliding Collision:**
  - Ray-casting point-in-polygon docking validation in `server/internal/sim/dock.go`.
  - 2D coastline edge collision sliding with $12\,\text{m}$ ship radius in `server/internal/sim/collision.go`.
- [x] **6.5 Client 3D Heightmap Mesh & Vector Territory Ribbon:**
  - `PlaneGeometry` vertex displacement with multi-tier shading in `client/src/lib/game/scene/IslandMesh.ts`.
  - 3D territory floating ribbon spline replacing `RingGeometry`.
  - SVG `<polygon>` rendering on `WorldChart.svelte`, `Minimap`, and `MapCanvas.svelte`.
- [x] **6.6 Full Suite Verification & Regression Testing:**
  - Unit tests for determinism, closed polygon validity, collision avoidance, and docking boundaries.

