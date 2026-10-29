# Corsair.io — Visual Overhaul Task List & Implementation Tracker

> **Source Guide:** [visual_overhaul_guide.md](../visual_overhaul_guide.md)  
> **Master Architecture:** [roadmap_visual_overhaul.md](../roadmap_visual_overhaul.md)  
> **Client Framework:** SvelteKit + TypeScript + Three.js

---

## Phase V1: Dual-Mode Camera Rig & Tropical Atmosphere

- [x] **V1.1 (Red): Camera Mode Controller Tests** (`client/src/lib/game/scene/camera_controller.test.ts`)
  - Test mode toggle logic: `'tactical' <-> 'chase'`.
  - Test distance/height target clamp values and ratio calculations.
  - Test zoom in/out with min/max distance clamping.
  - Test orbit delta angle wrapping.
- [x] **V1.2 (Green): Implement `CameraController`** (`client/src/lib/game/scene/CameraController.ts`)
  - Pure TypeScript state machine and math helper for camera targets.
  - Distinct perspectives:
    - `chase`: distance 34, height 14, pitch ~22°, FOV 62°.
    - `tactical`: distance 95, height 80, pitch ~65°, FOV 50°.
  - Smooth spring-damped lerp.
  - Orbit yaw offset and zoom scaling.
- [x] **V1.3: Integrate Camera Controller into `SceneManager.ts` & HUD Controls**
  - Connect `CameraController` to `SceneManager`.
  - Wire mouse wheel zoom (`wheel` event on canvas).
  - Wire right-click / Alt+left-click drag orbit (`pointerdown`/`pointermove`).
  - Wire keyboard listener in `routes/play/+page.svelte` (`e.code === 'KeyC' || e.key.toLowerCase() === 'c'`).
  - Add clickable HUD camera mode pill (`🎥 Chase [C]` / `🎥 Tactical [C]`).
- [x] **V1.4: SkyDome Shader & Low-Poly Cumulus Clouds** (`client/src/lib/game/scene/SkyDome.ts`)
  - Inverted hemisphere dome ($R = 1200$) with deep azure zenith (`#1565c0`) to warm horizon haze (`#b2ebf2` / `#fff3e0`).
  - Procedural low-poly horizon cloud ring visible in low chase view.
- [x] **V1.5: PBR Tropical Lighting & ACES Filmic Tone Mapping** (`SceneManager.ts`)
  - Warm golden directional sunlight (`#fff8e7`, intensity 1.5) at $45^\circ$ with `PCFSoftShadowMap`.
  - Cool ocean-bounce ambient fill (`#b3e5fc`, intensity 0.55).
  - Enable `THREE.ACESFilmicToneMapping` (exposure 1.15) and matching `THREE.FogExp2`.
- [x] **Commit V1:** `feat(graphics): dual-mode naval camera rig, tropical sky dome, and PBR lighting`

---

## Phase V2: Caribbean Ocean Translucency & Seabed Bathymetry

- [x] **V2.1 (Red): Seabed & Bathymetry Math Tests** (`client/src/lib/game/scene/seabed.test.ts`)
  - Test optical depth color gradient interpolation.
  - Test seabed plane vertex height offset calculation around islands.
- [x] **V2.2 (Green): Translucent Water Shader with Depth Absorption** (`client/src/lib/game/scene/Ocean.ts`)
  - Fragment shader optical absorption: crystalline turquoise (`#80deea`) shallows to deep royal navy (`#0d47a1`).
  - Wave normal perturbation for sparkling sun specular glints.
- [x] **V2.3: Procedural Seabed Floor Mesh** (`client/src/lib/game/scene/SeabedMesh.ts`)
  - Seabed ground plane at $Y = -6.0$ with undulating sandbanks.
  - Sand ripple texture with animated caustics synchronized with wave time.
- [x] **V2.4: Coral Reefs & Marine Flora Instancing** (`client/src/lib/game/scene/CoralReefs.ts`)
  - Instanced coral heads and sea flora in island shallows (`THREE.InstancedMesh`).
  - Ship contact shadow projection onto shallow seabed.
- [x] **Commit V2:** `feat(graphics): translucent caribbean water, procedural seabed, coral reefs, and sun glint`

---

## Phase V3: Stylized Pirate Sloop & Nautical Artistry

- [ ] **V3.1 (Red): Sloop Geometry & Rigging Tests** (`client/src/lib/game/scene/sloop_mesh.test.ts`)
  - Verify hull parts hierarchy and material assignment.
  - Verify billow vertex displacement calculations.
- [ ] **V3.2 (Green): Curved Wooden Hull Architecture** (`client/src/lib/game/scene/SloopMesh.ts`)
  - Tapered cutwater bow stem post with angled bowsprit.
  - Inward tumblehome hull waist with wooden deck planking strips.
  - Elevated poop deck stern castle with helm wheel and brass stern lantern.
  - Dark iron gunport openings along bulwarks.
- [ ] **V3.3: Billowing Sails with Canvas Heraldry & Rigging**
  - Parabolic curved billowing main sail and triangular jib.
  - Canvas emblem rendering with pirate heraldry (skull & crossed cutlasses).
  - Standing rigging lines (`THREE.LineSegments`) and wooden yardarms.
  - Visible cast-iron 6-pounder cannon barrels.
- [ ] **V3.4: Dynamic V-Churn Bow Wave Spray** (`client/src/lib/game/scene/BowSpray.ts`)
  - Particle spray emitter at ship prow scaling with speed.
- [ ] **Commit V3:** `feat(graphics): stylized curved wooden sloop, billowing sails, standing rigging, and bow spray`

---

## Phase V4: Organic Archipelago Landscapes & Mangrove Flora

- [ ] **V4.1 (Red): Island Heightfield & Slope Tests** (`client/src/lib/game/scene/island_heightfield.test.ts`)
  - Test radial falloff and height tier categorization (submerged, beach, grass plateau, rock crag).
- [ ] **V4.2 (Green): Organic Low-Poly Island Heightfields** (`client/src/lib/game/scene/IslandMesh.ts`)
  - Procedural radial simplex-noise heightfields with natural coves, sandbars, and rocky peaks.
  - Smooth beach-to-water gradient transition.
- [ ] **V4.3: Mangrove Tree Generator & Coastal Dressing** (`client/src/lib/game/scene/MangroveMesh.ts`)
  - Procedural low-poly mangrove clusters with arching stilt roots (`Rhizophora`) in shallows.
  - Wooden harbor piers with rope cleats and pilings.
  - Scattered granite boulders along shorelines.
- [ ] **Commit V4:** `feat(graphics): organic archipelago heightfields, stilt-rooted mangroves, and harbor piers`

---

## Phase V5: Gunpowder Ballistics, Combat VFX & Splinters

- [ ] **V5.1 (Red): Particle Pool & Emitter Tests** (`client/src/lib/game/scene/particle_pool.test.ts`)
  - Test fixed pre-allocated buffer geometry ring-buffer cursor (0 GC allocations).
- [ ] **V5.2 (Green): Broadside Black Powder Gunsmoke** (`client/src/lib/game/scene/GunsmokeEmitter.ts`)
  - Expanding particle puffs at gunports lingering and drifting downwind.
- [ ] **V5.3: Ballistic Smoke Tracers & Splash Plumes** (`client/src/lib/game/scene/CombatVFX.ts`)
  - Fading white smoke ribbon trail behind airborne cannonballs.
  - Vertical white water splash columns and expanding circular surface foam rings on sea impact.
- [ ] **V5.4: Hull Hit Splinters & Camera Trauma Shake** (`client/src/lib/game/scene/CameraShake.ts`)
  - Flying wooden splinter shards and orange flash sparks.
  - Camera trauma shake impulse on broadside discharge and damage hits.
- [ ] **Commit V5:** `feat(graphics): gunpowder gunsmoke, ballistic tracers, splash columns, and hit splinters`

---

## Phase V6: Tactile Pirate HUD & Nautical Diegetics

- [ ] **V6.1: Aged Parchment & Brass UI Overhaul** (`client/src/app.css`, Svelte components)
  - Textured parchment background panels with burnt deckled borders.
  - Burnished wood frames with brass rivets and pirate typography (`Cinzel`, `Pirata One`).
- [ ] **V6.2: Tactile Circular Ammo Wheel** (`client/src/lib/components/game/AmmoWheel.svelte`)
  - Circular ammo selector for Round Shot, Chain Shot, Grape Shot, Heated Shot, and Powder Keg.
- [ ] **V6.3: Floating Screen-Space Combat Text** (`client/src/lib/components/game/FloatingCombatText.svelte`)
  - Projected damage numbers (`-45`) and golden rank-up stars (`★ RANK UP`).
- [ ] **V6.4: Antique Cartographic Minimap & Compass**
  - Brass-trimmed gimbal compass with wind needle.
  - Hand-drawn cartographic sea chart minimap.
- [ ] **Commit V6:** `feat(ui): tactile parchment and brass HUD, circular ammo wheel, and combat text`
