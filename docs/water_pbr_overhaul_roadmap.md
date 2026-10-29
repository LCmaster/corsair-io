# Implementation Roadmap: Water PBR Overhaul & Baked Textures

> **Goal:** Elevate the Corsair ocean rendering to match the reference screenshots: crystal-clear Caribbean turquoise shallows revealing underwater reefs and sandbars, animated Voronoi sunlight caustics, dual-scrolling PBR normal maps for authentic fluid surface micro-geometry, and stylized cellular seafoam.
> **Key Requirement:** All PBR textures are pre-baked into static assets (`client/static/textures/water/`) so there is zero startup runtime overhead or repeated generation.

---

## 1. Reference Analysis & Visual Objectives

From the reference screenshots (`media_1793249214539_964364bb.jpg`, `media_1793249214654_695fea30.jpg`, `media_1793249214723_8ac15b3b.jpg`):

1. **Crystal Shallow Clarity**: Water near shores and sandbars has high optical transparency ($\alpha \approx 0.55\text{--}0.75$), revealing white sand, corals (red, purple, orange polyps), and submerged hazards.
2. **Sunlight Caustic Web**: A shimmering Voronoi cellular network dancing across shallow reefs, sandbars, and the ocean surface.
3. **Dual Normal Wavelets**: Two overlapping, scrolling normal maps at different spatial frequencies ($24\,\text{m}$ and $6\,\text{m}$) creating lively liquid surface distortion.
4. **Cellular Seafoam**: Stylized organic bubble clusters along wave crests, island shorelines, and ship wakes.
5. **Physical Fresnel & Specular**: Glancing angles reflect sky haze and sunlight, while top-down viewing transmits light down to the seabed.

---

## 2. Technical Roadmap & Execution Bundles

### Bundle 1: Texture Baking Pipeline (`scripts/bake_water_textures.py`)
- Write an offline Python generator utilizing NumPy & Pillow to bake seamless, tileable textures into `client/static/textures/water/`:
  1. `water_normal.png` ($1024 \times 1024$ RGBA): Periodic toroidal wave heightfield derivative map encoded into tangent-space RGB.
  2. `water_caustic.png` ($512 \times 512$ L/RGBA): Seamless 2-octave Voronoi/Worley cellular caustic network with sharp sunlight filaments.
  3. `water_foam.png` ($512 \times 512$ RGBA): Cellular bubble cluster foam mask with antialiased borders.
- Document and commit the script and baked texture assets.

---

### Bundle 2: Ocean Shader PBR & Dual Normal Integration
- Update `client/src/lib/game/scene/Ocean.ts`:
  - Load baked textures with `THREE.TextureLoader` (`wrapS = wrapT = THREE.RepeatWrapping`).
  - Pass uniforms: `uNormalMap`, `uCausticMap`, `uFoamMap`.
  - In Fragment Shader:
    - Sample normal map twice with different UV scales ($0.04$ and $0.14$) and non-parallel drift directions.
    - Blend using Reoriented Normal Mapping (RNM).
    - Apply Schlick Fresnel factor: $F = F_0 + (1 - F_0)(1 - \max(0, \mathbf{N}\cdot\mathbf{V}))^5$.
    - Modulate shallow transparency ($\alpha = 0.60$ at shores $\rightarrow 0.96$ at deep sea) to expose underwater features.
    - Project scrolling caustic web in shallow regions.
    - Sample cellular foam map on wave peaks and shore breaklines.
- Update `ocean.test.ts`.
- Document and commit.

---

### Bundle 3: Seabed & Underwater Coral Caustic Integration
- Update `client/src/lib/game/scene/SeabedMesh.ts`:
  - Sample `water_caustic.png` in seabed shader to cast shimmering sunlight webs directly onto underwater sandbanks and rocky seabed.
- Ensure underwater corals and sandbars in `SandbarMesh.ts`, `ReefMesh.ts`, and `CoralReefs.ts` pop vibrantly through the transparent shallows.
- Run tests and commit.

---

### Bundle 4: Verification, Quality Assurance & Documentation
- Run full client unit test suite (`npm --prefix client test`).
- Run `npm --prefix client run check` for 0 TypeScript errors.
- Run server tests (`cd server; go test ./...`).
- Update visual documentation in `docs/`.

