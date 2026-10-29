# Implementation Plan: Visual Polish — Layered Cloud Billboards, Water Surface Fidelity & Masthead Health Bars

> **Context:** Directly addressing the visual defects identified in user gameplay:
> 1. Replacing potato-shaped 3D dodecahedron clouds with soft, stylized layered billboard clouds.
> 2. Eliminating the harsh orthogonal checkered/grid specular artifact on the ocean shader and replacing it with organic multi-directional water surface specular and subsurface scattering.
> 3. Removing the player name/level text from the in-world billboard and elevating the health bar above the masthead ($Y \approx 21.5\,\text{m}$) so it never clips through the sail or yardarms.

---

## 1. Problem Diagnosis & Root Causes

### Issue A: Checkered Grid / Moiré Pattern on Ocean
- **Root Cause:** In [`Ocean.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/Ocean.ts):
  ```glsl
  float microWave = sin(vWorldPos.x * 0.8 + uTime * 2.2) * cos(vWorldPos.z * 0.8 - uTime * 2.0);
  vec3 perturbedNormal = normalize(vNormal + vec3(microWave * 0.06, 0.0, microWave * 0.06));
  float specularGlint = pow(NdotH, 64.0) * 0.85;
  ```
  The product `sin(x * 0.8) * cos(z * 0.8)` creates a rigid $7.85\,\text{m}$ square coordinate lattice. Combined with `pow(NdotH, 64.0)` and low-angle oblique camera viewing, it produces an intense diamond/checkerboard moiré alias across the water surface.
- **Solution:**
  1. Remove the orthogonal `sin(x)*cos(z)` normal perturbation.
  2. Implement an organic, non-orthogonal 3-wave ripple derivative gradient using non-harmonic directions ($\approx 23^\circ, 67^\circ, 119^\circ$).
  3. Distance-damp high-frequency micro-normals beyond $150\,\text{m}$ to prevent specular moiré aliasing at the horizon.

---

### Issue B: Low-Poly Mesh Clouds
- **Root Cause:** In [`SkyDome.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/SkyDome.ts), `buildHorizonClouds` instantiated clusters of 3D `DodecahedronGeometry` meshes. From low camera angles, they appeared as chunky floating grey polyhedrons ("potatoes") rather than soft, majestic cumulus clouds.
- **Solution:**
  1. Generate procedural stylized cumulus cloud textures on an HTML5 canvas with soft gaussian radial alpha falloff, warm sunlit tops, and shaded ambient undersides.
  2. Replace dodecahedron meshes with **layered billboard sprites** (`THREE.Sprite`) arranged in 2 concentric altitude tiers ($Y = 65\text{--}140\,\text{m}$, radii $850\text{--}1300\,\text{m}$).
  3. Add gentle wind drift across the sky in the `update()` loop.

---

### Issue C: Health Bar & Name Billboard Clipping Through Sail
- **Root Cause:** In [`ShipBillboard.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/ShipBillboard.ts), `sprite.position.y` was set to $13.5\,\text{m}$.
  In [`SloopMesh.ts`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/SloopMesh.ts), the sail spans from $Y = 5.2\,\text{m}$ to $17.5\,\text{m}$, and the masthead reaches $Y = 19.5\,\text{m}$.
  As a result, the billboard was anchored right in the middle of the canvas sail. Additionally, the text `"YOU [LV 1]"` cluttered the forward crosshair view.
- **Solution:**
  1. Remove name and level text rendering from `ShipBillboard.ts`.
  2. Redesign the canvas to render a sleek, nautical health bar with a dark border and rounded corners.
  3. Elevate `sprite.position.y` to $21.5\,\text{m}$ (clearing the $19.5\,\text{m}$ masthead).
  4. Resize the billboard sprite dimensions to a compact, non-intrusive scale ($10\,\text{m} \times 1.4\,\text{m}$).

---

## 2. Bundles & Implemented Commits

- **Commit `6f9afd1`**: `feat(client): position health bar billboard above masthead and remove name text`
  - Position elevated to $Y = 21.5\,\text{m}$.
  - Player name and level removed from floating 3D world billboard.
  - Sleek health bar with dark bordered frame and health gradient.
  - Tests updated and passing.
- **Commit `691895f`**: `feat(graphics): eliminate ocean checkerboard specular with organic multi-angle ripples`
  - 3 non-orthogonal directional waves with analytical 2D ripple gradient.
  - Distance attenuation on specular lobe preventing far-field shimmering.
  - Dual-lobe specular (broad sheen + crisp glint).
  - Shoreline foam noise decoupled from orthogonal axis.
  - Tests updated and passing.
- **Commit `fe1a1db`**: `feat(graphics): replace polygon clouds with layered billboard cloud sprites`
  - Procedural soft stylized cumulus texture canvas generator.
  - Concentric 2-tier billboard sprite cloud formation (`THREE.Sprite`).
  - Wind rotation drift around Y axis.
  - Tests updated and passing.

