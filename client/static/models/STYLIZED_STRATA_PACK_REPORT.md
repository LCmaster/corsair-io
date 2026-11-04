# 🏔️ Stylized Low-Poly Stitchable Exterior Shell Strata Pack (v8)

A 10-piece **low-poly, open-shell stitchable island plateau & cliff strata kitbash pack** in **[island_assets.blend](file:///home/luizv/Workspace/corsair-io/client/static/models/island_assets.blend)** (`Stylized_Strata_Pack` collection), engineered specifically for real-time WebGL/WebGPU browser rendering (~**242 to 286 triangles per piece**, **zero wasted interior/back/bottom faces**).

![Stylized Low-Poly Stitchable Strata Pack Catalog](stylized_strata_pack_render.png)

### 🧩 Seamless 1:1 Boundary-Stitched Island Plateau Demo
Below is a 15-piece island plateau assembled by stitching the open-shell cliff sides, $90^\circ$ outer corners, terraced ascent ramp, and top plateau surface shells together along their canonical boundary edges (`0.000mm` seam tolerance, **zero internal polygons**, ~`4,100` triangles for the entire landmass):

![Assembled Low-Poly Stitched Strata Plateau](stylized_strata_assembled_demo.png)

---

## ✨ Low-Poly Open-Shell Architecture & Web Performance

1. **Exterior-Only Open Shells (Zero Wasted Interior Geometry)**:
   - Every module is a **single open surface skin** with **no back walls, no bottom faces, and no internal side end-caps**.
   - Each module is only **242 – 286 triangles** (`144 – 168` vertices), reducing triangle count by **~99%** compared to closed multi-boulder meshes while eliminating overdraw and unseen interior polygons inside the plateau.
2. **Exact 1:1 Boundary Vertex Welding (`0.000mm` Seam Tolerance)**:
   - **Cliff Cross-Section Boundary (`CANONICAL_PROFILE`)**: The left (`X = -2.00m`) and right (`X = +2.00m`) boundary edges of every `Side`, `Ramp`, `Outer Corner`, and `Inner Corner` shell share the exact same 14-vertex cross-section profile ($s \in [-0.90\text{m}, +0.85\text{m}], z \in [0.00\text{m}, 2.50\text{m}]$).
   - **Plateau Rim Inner Stitch Edge (`s = +0.85m, Z = 2.50m`)**: The top inner boundary of every cliff module has 11 span subdivisions (`SPAN_U`) pinned strictly at $Z = 2.50\text{m}$, welding vertex-for-vertex to the `4.0m × 4.0m` `Strata_Top_*` surface shells placed at $Z = 2.50\text{m}$.
3. **Flowy Low-Poly Chiseled Silhouettes + Multi-Material Vertex Colors**:
   - **Chiseled Rock Bays & T-Junction Bedding (`mat_idx = 0`, `M_Stylized_Rock`)**: Flat-shaded low-poly rock planes with narrow 1-segment bevel chamfers, corbeled overhangs, and staggered vertical fracture creases baked into `RockMask`.
   - **Draped Overhanging Turf Lips (`mat_idx = 1`, `M_Stylized_Grass`)**: Smoothly shaded, scalloped grassy rims and walkable ramp treads baked into `GrassMask`.

---

## 📦 Asset Catalog & Polygon Budget (`Stylized_Strata_Pack`)

| # | Asset Name | Category | Verts | Tris | Studio Location | Description |
| :- | :--- | :--- | :-: | :-: | :--- | :--- |
| 1 | `Strata_Side_Grassy_01` | Cliff Side Shell (Grassy A) | `168` | `286` | `(-10.0, 20.0, 0.0)` | Open-shell 2-tier chiseled cliff wall with flowy S-curve silhouette and overhanging grassy rim |
| 2 | `Strata_Side_Grassy_02` | Cliff Side Shell (Grassy B) | `168` | `286` | `(-5.0, 20.0, 0.0)` | Open-shell cliff wall with central jutting headland prow and deep scalloped turf lip |
| 3 | `Strata_Side_Rocky_01` | Cliff Side Shell (Rocky) | `168` | `286` | `(0.0, 20.0, 0.0)` | Open-shell angular stepped crag cliff wall with bare fractured limestone rim |
| 4 | `Strata_Side_Ramp_01` | Terraced Ascent Ramp Shell | `168` | `286` | `(5.0, 20.0, 0.0)` | Open-shell stepped ramp with 3 deep (`0.60m`) walkable grassy treads nested between stone ramp cheeks |
| 5 | `Strata_Corner_Outer_Grassy_01` | $90^\circ$ Outer Corner Shell (Grassy) | `157` | `275` | `(10.0, 20.0, 0.0)` | Open-shell $90^\circ$ convex headland corner (`-X, -Y`) with sweeping strata ledges and turf cap |
| 6 | `Strata_Corner_Outer_Rocky_02` | $90^\circ$ Outer Corner Shell (Rocky) | `157` | `275` | `(-10.0, 26.5, 0.0)` | Open-shell $90^\circ$ convex rocky promontory prow with cantilevered caprock ledges |
| 7 | `Strata_Corner_Inner_Grassy_01` | $90^\circ$ Inner Corner Shell (Concave) | `168` | `286` | `(-5.0, 26.5, 0.0)` | Open-shell $90^\circ$ concave cove amphitheater wrapping an L-shaped grassy rim around a recessed cliff bay |
| 8 | `Strata_Top_Grassy_01` | Top Plateau Shell (Grassy) | `144` | `242` | `(0.0, 26.5, 0.0)` | Open-bottom `4m × 4m` low-poly grassy meadow surface shell with emerged chiseled stone outcrop |
| 9 | `Strata_Top_Rocky_01` | Top Plateau Shell (Rocky) | `144` | `242` | `(5.0, 26.5, 0.0)` | Open-bottom `4m × 4m` stepped bedrock tableland surface shell with diagonal fracture grooves |
| 10 | `Strata_Top_Transition_01` | Top Plateau Shell (Transition) | `144` | `242` | `(10.0, 26.5, 0.0)` | Open-bottom `4m × 4m` biome transition surface shell (`-X` lush turf lip draping onto `+X` bedrock) |
| **Total** | **All 10 Modules Combined** | **Open Exterior Shells** | **1,586** | **2,706** | — | **Avg: `270` tris/module (`0` interior/wasted polygons)** |

---

## 🚀 Runtime Procedural Engine Integration (Slice 1 Complete)

The stylized strata pack is fully integrated into the client procedural terrain pipeline:

1. **GLTF Binary Export (`island_assets.glb`)**: Headless export baked with material indices and vertex normal preservation.
2. **`strata-kit.ts`**: Asynchronously loads and normalizes glTF primitives into CPU `StrataPieceData` dictionaries with sub-mesh material group segregation (`rock` vs `grass`).
3. **`terrace-profile.ts` & `terraced-field.ts`**: Computes seeded coastal cliff affinity ($<0.30$ Beach, $0.30–0.70$ Mixed, $\ge 0.70$ Cliffy) and remaps continuous terrain heights into discrete $2.5\text{m}$ stacked tiers with seeded stepping ledges ($0.6\text{m}–2.5\text{m}$).
4. **`contours.ts`**: Sub-segment Marching Squares extracting smooth closed/open tier contours with outward downhill surface normals.
5. **`piece-planner.ts` & `strata-assembler.ts`**: Places strata side and corner pieces along isolines, deforms vertices along quadratic Bezier curves matching island topography, and merges all pieces into a single draw-call `BufferGeometry`.
6. **`/debug/island-cdt`**: Interactive visual inspector featuring live strata terrace toggles, contour curve overlays, and real-time generation metrics.

