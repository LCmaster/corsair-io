# Corsair.io — Visual Overhaul Roadmap (Stylized Caribbean Pirate Aesthetic)

**Source Guide:** [visual_overhaul_guide.md](../visual_overhaul_guide.md)  
**Architecture Context:** [roadmap_client_v1.md](roadmap_client_v1.md)  
**Target Benchmark:** Vibrant, stylized low-poly Caribbean pirate world (crystal shallows, tactile wooden sloops, billowing sails, black powder smoke, weathered parchment HUD).  
**Performance Budget:** Sustained 60 FPS on mid-range hardware (≤ 75 draw calls, ≤ 90k active triangles, zero GC allocations in `requestAnimationFrame` loops).

---

## Visual Roadmap Architecture

```mermaid
flowchart TD
    V1["Milestone V1: Dual-Mode Camera & Tropical Atmosphere\n(Fix C-Toggle, Chase & Tactical Modes, SkyDome, PBR Sun, ACES Filmic)"]
    V2["Milestone V2: Caribbean Ocean & Seabed Bathymetry\n(Translucent Water Shader, Seabed Sand, Corals, Specular Glint)"]
    V3["Milestone V3: Pirate Sloop & Nautical Detailing\n(Curved Tumblehome Hull, Billowing Sails, Rigging, Gunports, Bow Spray)"]
    V4["Milestone V4: Organic Archipelagos & Mangrove Flora\n(Organic Heightfields, Beach Slopes, Stilt Mangroves, Coastal Docks)"]
    V5["Milestone V5: Gunpowder Ballistics, Combat VFX & Splinters\n(Muzzle Smoke Puffs, Tracer Ribbons, Water Splash Plumes, Camera Shake)"]
    V6["Milestone V6: Tactile Pirate HUD & Nautical Diegetics\n(Weathered Parchment Panels, Ammo Wheel, Pirate Serif, Damage Numbers)"]

    V1 --> V2
    V2 --> V3
    V3 --> V4
    V4 --> V5
    V5 --> V6
```

---

## Milestone V1 — Dual-Mode Camera Rig & Tropical Atmosphere

**Goal:** Fix and deliver the dual-mode naval camera system (allowing players to toggle between low cinematic chase view and high tactical aerial view) and establish the Caribbean lighting and sky model that grounds all PBR materials.

### Tasks:
- [ ] **V1.1 Dual-Mode Camera Rig & Controls Fix (`SceneManager.ts`, `routes/play/+page.svelte`)**:
  - **Fix `KeyC` Toggle Event Pipeline**:
    - Ensure keyboard listener captures both `e.code === 'KeyC'` and `e.key.toLowerCase() === 'c'`.
    - Fix input gating so camera mode toggling works reliably regardless of focus, embarkation state, or active HUD dialogs.
    - Add clickable HUD camera mode button / pill (`🎥 Chase [C]` / `🎥 Tactical [C]`) with active visual state.
  - **Distinct Perspective Specifications**:
    - **Immersive Chase View (`chase`)**: Low stern-chase angle (distance: 34m, height: 14m, FOV: 62°), framing the ship's hull, billowing sails, bow cutwater, and the distant horizon/sky.
    - **Tactical Aerial View (`tactical`)**: High angled bird's-eye view (distance: 95m, height: 80m, FOV: 50°, steep 65° look-down), optimized for archipelago navigation and broadside aiming.
  - **Smooth Slerp / Lerp Transition**:
    - Dual spring-damped lerp between modes ($dt \times 5.0$) preventing abrupt position snapping.
  - **Orbit & Smooth Wheel Zoom**:
    - Right-click / Middle-click drag to freely orbit around vessel (`setCameraOrbit` wired to mouse events).
    - Mouse wheel zoom listener with clamped distances per mode (chase: 22–50m, tactical: 60–140m).
- [ ] **V1.2 SkyDome Shader (`client/src/lib/game/scene/SkyDome.ts`)**:
  - Replace flat background hex (`#87ceeb`) with inverted hemisphere dome ($R = 1200$).
  - Custom vertex/fragment shader: deep azure zenith (`#1565c0`) smoothly interpolating down to warm golden horizon haze (`#b2ebf2` / `#fff3e0`).
  - Add low-poly billboard/procedural cumulus cloud layer hovering just above the sea horizon (prominently visible in Chase View).
- [ ] **V1.3 Tropical PBR Lighting & Shadow Matrix (`SceneManager.ts`)**:
  - Warm directional sun light (`#fff8e7`, intensity ~1.5) pitched at $45^\circ$, casting crisp directional contact shadows (`PCFSoftShadowMap`).
  - Ocean-bounce ambient fill light (`#b3e5fc`, intensity ~0.5) to keep ship hulls and island cliffs vibrant in shadow.
  - Directional shadow frustum fitted to player ship tracking camera (avoiding giant shadow maps).
- [ ] **V1.4 Color Grading & Tone Mapping**:
  - Enable `THREE.ACESFilmicToneMapping` with exposure tuned to $1.15$ in `SceneManager.ts`.
  - Configure fog as color-matched exponential horizon haze (`THREE.FogExp2` tuned to match sky dome horizon gradient).

**Verification / Gate:** Pressing `C` (or clicking the HUD camera button) smoothly transitions between the immersive low Chase View and high Tactical View. Right-click drag orbits smoothly, mouse wheel zooms, and the Caribbean sky/lighting pops.

---

## Milestone V2 — Caribbean Ocean Translucency & Seabed Bathymetry

**Goal:** Replace the opaque blue displacement plane with clear, crystalline Caribbean water that reveals underwater sandbanks, coral reefs, and sun glitter.

### Tasks:
- [ ] **V2.1 Water Translucency & Depth Absorption (`Ocean.ts`)**:
  - Upgrade `Ocean.ts` shader material with optical absorption:
    - Light turquoise / aquamarine (`#80deea`) in shallows ($0 < \text{depth} < 4\text{m}$).
    - Deep royal navy (`#0d47a1`) in open sea trenches ($> 12\text{m}$).
  - Two-sided surface refraction or depth-fade blending against underwater geometry.
- [ ] **V2.2 Procedural Seabed Floor (`SeabedMesh.ts`)**:
  - Add a bottom seabed mesh at $Y = -6.0$ with undulating sandbanks rising near islands.
  - Procedural sand-ripple texture with subtle caustic highlight animation synchronized to Gerstner wave time.
- [ ] **V2.3 Coral Reef Formations & Marine Props**:
  - Scatter low-poly coral cluster instances near island perimeter shallows:
    - Coral branches, brain coral bulbs (colors: coral pink `#ff8a80`, lilac `#ce93d8`, seafoam `#80cbc4`).
  - Sunken anchors, seaweed fronds, and submerged rocks.
- [ ] **V2.4 Wave Specular Glint & Ship Shadows**:
  - Micro-normal perturbation in the ocean fragment shader sampling the sun vector for shimmering glitter along wave peaks.
  - Grounded ship contact shadow projected onto shallow seabed beneath vessels.

**Verification / Gate:** Looking down near islands clearly exposes the ocean floor, while open waters remain rich and deep. Frame rate remains locked at 60 FPS.

---

## Milestone V3 — Stylized Pirate Sloop & Nautical Detailing

**Goal:** Replace the rectangular box hull and flat sail with an authentic, stylized wooden sloop with carved tumblehome contours and billowing cloth.

### Tasks:
- [ ] **V3.1 Curved Wooden Hull Architecture (`SloopMesh.ts`)**:
  - Replace `THREE.BoxGeometry` with a procedural curved hull mesh:
    - Sharp cutwater stem post curving into an elevated angled bowsprit.
    - Flared tumblehome midship with visible planking color banding.
    - Elevated stern quarterdeck with a wooden helm wheel, rudder post, and brass stern lantern.
    - Dark iron gunport openings along port and starboard bulwarks.
- [ ] **V3.2 Billowing Sails & Heraldry**:
  - Main sail with quadratic curve / vertex billow displacement facing downwind.
  - Triangular jib sail extending from the mast to the bowsprit tip.
  - Canvas emblem rendering: canvas texture with pirate iconography (skull & crossed cutlasses, sea beast emblem).
- [ ] **V3.3 Standing Nautical Rigging**:
  - Forestay, backstay, and mast shrouds using clean, lightweight `THREE.LineSegments`.
  - Yardarm wooden spars supporting the sails with rope lifts.
- [ ] **V3.4 Protruding Broadside Cannons**:
  - 2–3 cast iron 6-pounder cannon barrels poking out of gunports on port and starboard sides.
- [ ] **V3.5 Dynamic Bow Wave Spray (`BowSpray.ts`)**:
  - White foam spray emitter at the vessel prow that expands outward in a V-churn, scaling with current ship speed.

**Verification / Gate:** The ship looks like a true pirate vessel from both the 3rd-person chase camera and top-down tactical angles. Wake and bow spray react smoothly to velocity.

---

## Milestone V4 — Organic Archipelago Landscapes & Mangrove Shallows

**Goal:** Replace stacked geometric cylinders with organic tropical islands featuring sand beaches, lush interior crags, and mangrove shallows.

### Tasks:
- [ ] **V4.1 Organic Low-Poly Island Heightfields (`IslandMesh.ts`)**:
  - Replace cylinder discs with procedural radial heightfields using simplex noise:
    - Underwater reef slope ($Y = -1.5$).
    - Sloping golden-white sandy beaches ($Y = 0.0 \dots 1.5$).
    - Tiered lush green grass plateaus ($Y = 1.5 \dots 8.0$).
    - Jagged weathered rock crags ($Y = 8.0 \dots 22.0$).
  - Island borders form natural bays, sand spits, and inlets.
- [ ] **V4.2 Mangrove Tree System (`MangroveGenerator.ts`)**:
  - Procedural low-poly mangrove clusters in shallow sandbar waters:
    - Exposed, arching stilt roots (`Rhizophora`) dipping into the sea.
    - Dense umbrella canopies of glossy tropical leaves.
    - Instanced rendering for zero draw call overhead.
- [ ] **V4.3 Harbor & Coastal Dressing**:
  - Rustic wooden dock piers with rope cleats and vertical pilings driven into the seabed.
  - Scattered granite boulders along shorelines with wet-rock darkening shaders at the waterline.
  - Small rowing dinghies moored near docks.

**Verification / Gate:** Islands look like lush Caribbean coves. No geometric stepping artifacts or seam glitches between beach and ocean.

---

## Milestone V5 — Gunpowder Ballistics, Combat VFX & Splinters

**Goal:** Bring naval combat to life with visceral broadside black powder smoke, ballistic tracers, splash columns, hit splinters, and camera trauma shake.

### Tasks:
- [ ] **V5.1 Broadside Black Powder Gunsmoke (`GunsmokeEmitter.ts`)**:
  - Volumetric expanding particle puff cluster spawned at gunports on cannon fire.
  - Soft light-gray smoke expanding to $3\times$ size over $1.5\text{s}$, drifting downwind before dissipating.
  - Pre-allocated particle pool (50 puffs max, 0 GC allocations).
- [ ] **V5.2 Ballistic Cannonball Smoke Tracers (`Projectiles.ts`)**:
  - Thin fading ribbon trail behind airborne cannonballs for instant broadside readability.
  - Subtle golden spark head at the leading edge of the cannonball.
- [ ] **V5.3 Water Impact Splash Plumes (`SplashEmitter.ts`)**:
  - Vertical white water spray column ($Y = 0 \dots 6$) rising rapidly on ocean impact.
  - Expanding circular surface foam ring rippling outward on the water surface.
- [ ] **V5.4 Hull Impact Splinter Sparks & Camera Trauma Shake (`CameraShake.ts`)**:
  - Flying wooden splinter shards with randomized physics trajectories upon ship hit.
  - Brief orange flash spark and directional camera trauma shake on heavy cannon impact or firing broadsides.

**Verification / Gate:** Combat feels impactful and clear. Broadside trajectories can be easily tracked across the water at combat range.

---

## Milestone V6 — Tactile Pirate HUD & Diegetic Nautical Interface

**Goal:** Replace flat dark-slate glassmorphism with weathered parchment, burnished brass fittings, and nautical iconography.

### Tasks:
- [ ] **V6.1 Parchment & Brass UI Theme (`app.css`, Svelte UI components)**:
  - Textured parchment background panels (`#fdf6e2` with subtle paper grain and burnt deckled edges).
  - Burnished dark wood borders with brass corner brackets and rivets.
  - Nautical pirate serif typography (`Cinzel` or `Pirata One` for headers, crisp serif/sans for counters).
- [ ] **V6.2 Tactile Circular Ammo Selector (`AmmoWheel.svelte`)**:
  - Circular ammo selection wheel on the bottom HUD:
    1. **Round Shot**: Standard iron cannonball.
    2. **Chain Shot**: Linked balls for demasting.
    3. **Grape Shot**: Canister pellets for anti-crew shred.
    4. **Heated Shot**: Glowing red embers for hull burning.
    5. **Powder Keg**: Droppable floating explosive barrel.
- [ ] **V6.3 Diegetic Combat Text & Rank Indicators**:
  - Floating damage numbers projected from 3D world space into screen space on hit (`-45`, `-120 CRIT!`).
  - Golden pirate skull & stars for level-up notifications (`★ RANK UP`).
- [ ] **V6.4 Compass & Minimap Overhaul**:
  - Brass-trimmed mariner's compass rose with needle indicating wind direction and ship heading.
  - Minimap rendered as a curled sea-chart with hand-drawn cartographic island silhouettes.

---

## Performance & Optimization Guidelines

1. **Geometry Instancing**: Use `THREE.InstancedMesh` for mangroves, palm trees, boulders, and coral heads.
2. **Particle Pooling**: All smoke puffs, splash plumes, and splinters must use a fixed pre-allocated `Float32Array` buffer geometry with ring-buffer cursor to ensure zero runtime GC pauses.
3. **Shader Efficiency**: Pack wave normals and depth math into vertex and fragment shaders without expensive texture lookups where procedural trig suffice.
4. **Draw Call Budget**: Keep total scene draw calls under 75 by sharing materials across props and island segments.
