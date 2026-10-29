# Visual & Aesthetic Overhaul Guide: From Prototype to Stylized Caribbean Pirate Action

This document serves as the comprehensive visual and technical reference for evolving Corsair.io from a functional 3D prototype into the rich, tactile, and vibrant Caribbean pirate game seen in the target reference benchmarks.

---

## 1. Executive Summary & Comparative Breakdown

| Visual Layer | Current Corsair.io Prototype | Target Reference Game | Primary Tech Needed |
|---|---|---|---|
| **Ship Models** | Flat green rectangular box hull, cylinder mast, flat gray plane sail. | Carved wooden hulls, curved prow, tumblehome, multiple masts, billowing sails with pirate emblems, gunports, bow wave spray. | Low-poly procedural or glTF mesh assembly (`SloopMesh.ts`, `ShipBuilder.ts`), bow wave emitter. |
| **Ocean & Water** | Vertex Gerstner displacement shader, basic color gradient, opaque surface. | Crystal-clear tropical turquoise shallows, visible submerged seabed, coral reefs, sandbars, sun specular glitter, contact shadows. | Subsurface depth shader, procedural seabed caustics, micro-normal wave map, contact shadow projection. |
| **Islands & Flora** | Stacked geometric cylinders and cones (`IslandMesh.ts`). | Organic sloping sandy spits, multi-tier plateaus, mangrove trees in shallows with stilt roots, granite boulders, wooden docks, rowboats. | Procedural heightfield / displaced low-poly island meshes, mangrove generator, rock scattering. |
| **Lighting & Sky** | Solid `#87ceeb` sky, single flat directional sun light, basic Three.js exponential fog. | Golden tropical sun, sky dome with puffy low-poly clouds, warm sun specular highlights, soft atmospheric horizon haze. | Sky dome shader (`SkyDome.ts`), warm directional PBR lighting with blue ocean bounce ambient, bloom post-processing. |
| **Combat & Ballistics** | Small dark iron spheres flying with basic parabolic arc, simple hit events. | Volumetric black powder gunsmoke lingering over water, fiery/white smoke tracer trails, tall white splash plumes on impact, splinter hit sparks. | Particle puff instancing (`SmokePuff.ts`), ballistic tracer ribbons, water splash particle columns. |
| **UI & Theme** | Flat dark-slate glassmorphism (`#0f172a`), neon cyan text, rectangular cards. | Weathered pirate parchment paper, charred dark wood borders, burnished brass accents, circular ammo wheel (Round, Chain, Grape, Heated, TNT). | SVG/Canvas parchment textures, custom nautical typography (Cinzel/Pirate serif), tactile brass icon frames. |

---

## 2. Pillar 1: Ship Modeling & Nautical Detailing

### 2.1 Hull Architecture
- **Curved Low-Poly Geometry**: Replace the rectangular box with a tapered naval sloop hull featuring:
  - Flared bow / curved stem post with an angled bowsprit.
  - Tumblehome waist (inward curve of upper hull sides).
  - Elevated quarterdeck / poop deck at the stern with a wooden helm station.
  - Wooden deck planking texture / color-blocked low-poly strips.
  - Visible black iron cannon barrels protruding from rectangular gunports along port and starboard gunwales.
- **Color & Material Palette**:
  - Weathered oak hull (`#4e342e` / `#6d4c41`), dark iron fittings (`#263238`), brass lantern accents (`#d4af37`).

### 2.2 Rigging & Billowing Sails
- **Curved Sail Meshes**: Instead of flat planes, model sails with parabolic inward billow (displacement or curved vertices) to capture the wind.
- **Sail Emblems**: Pirate heraldry (Jolly Roger, crossbones, dagger motifs) stenciled onto the main sail.
- **Rigging Details**: Low-poly standing rigging lines (forestay, shrouds) made with `THREE.LineSegments` or thin cylinders to give full nautical authenticity.

### 2.3 Bow Wave Churn & Spray
- In addition to the stern wake ribbon, vessels moving through water generate an expanding V-shaped white foam splash at the prow where the cutwater slices the sea.

---

## 3. Pillar 2: Ocean Translucency, Seabed Bathymetry & Shallows

### 3.1 Water Transparency & Subsurface Scattering
- In the reference screenshots, the water is not an opaque blue sheet; it is **translucent Caribbean water**.
- As the camera looks down into shallow areas near islands or sandbars, the sea floor is clearly visible beneath the surface.
- **Optical Absorption**: Optical depth blends water color from light crystalline turquoise (`#80deea`) in shallows to rich royal azure (`#0d47a1`) in deep ocean trenches.

### 3.2 Visible Underwater Seabed & Reefs
- **Underwater Sandbanks**: Low-lying seabed plane beneath the water with procedural sand ripple textures.
- **Coral Heads & Sea Flora**: Clustered underwater coral patches in vibrant tropical colors (coral pink `#ff8a80`, purple `#ce93d8`, seafoam green `#80cbc4`, deep orange `#ffab91`) placed deterministically near island shores.
- **Sun Specular Glint**: High-frequency normal mapping sampling the sun direction, creating sparkling light dancing across wave crests.
- **Ship Contact Shadow**: Projecting the ship's silhouette onto the shallow seabed beneath, grounding the vessel in physical 3D space.

---

## 4. Pillar 3: Organic Archipelago Landscapes & Flora

### 4.1 Island Geometry & Shore Transitions
- Replace geometric disc cylinders with organic low-poly island heightmaps:
  - Tapered golden sand beaches rising smoothly from underwater slopes ($Y = -1.0$) into dry beach banks ($Y = +1.5$).
  - Multi-tiered grassy interior highlands rising to rocky volcanic crags ($Y = 12 \dots 25$).
  - Irregular, non-circular coastlines with natural coves, sandbars, and inlets.

### 4.2 Mangrove Shallows
- As seen prominently in the reference game, shallow sandbars host **mangrove trees**:
  - Tangled stilt roots (`Rhizophora`) emerging directly out of the shallow water.
  - Glossy green umbrella leaf canopies.
  - Adds tremendous verticality and natural visual richness to otherwise flat shallows.

### 4.3 Coastal Props & Docks
- Weathered granite boulders and rock shelves scattered along the water's edge.
- Wooden harbor piers with wooden plank decks, support pilings driven into the seabed, and moored small rowing skiffs.
- Trade post signage with floating anchor/trade icons indicating safe harbors.

---

## 5. Pillar 4: Tropical Lighting, Atmosphere & Skybox

### 5.1 Caribbean Sunlight & Color Grading
- **Directional Sunlight**: Warm golden-white sunlight (`#fff8e7`, intensity 1.4) at a $45^\circ$ zenith angle, casting crisp directional shadows.
- **Ambient Fill**: Cool ocean-blue ambient bounce light (`#b3e5fc`, intensity 0.55) to prevent shadowed sides of ships and islands from becoming flat black.
- **Tone Mapping & Exposure**: ACES Filmic tone mapping with slightly increased saturation to make Caribbean colors pop.

### 5.2 Sky Dome & Cloud Layer
- Replace the flat background color with a hemisphere sky dome:
  - Zenith deep azure (`#1976d2`) blending to pale tropical horizon haze (`#b2ebf2`).
  - Distant low-poly puffy cumulus clouds hovering along the sea horizon.

---

## 6. Pillar 5: Ballistics, Gunsmoke & Combat VFX

### 6.1 Black Powder Gunsmoke
- Broadside firing should be visceral and smoky:
  - When cannons fire, spawn an expanding cluster of white/light-gray volumetric particle puffs at the gunports.
  - Smoke lingers and expands over the water for $1.5\text{ seconds}$, slowly drifting with the ocean wind before dissipating.

### 6.2 Cannonball Tracers & Splash Plumes
- **Ballistic Tracers**: Cannonballs in flight trail a fading white smoke ribbon, allowing players and opponents to clearly track the trajectory and origin of broadsides.
- **Water Impact Plume**: Cannonballs that strike the sea trigger an upward vertical splash column of white water spray and an expanding circular surface ripple wave.
- **Hull Impact Splinters**: Solid cannon hits produce dynamic wooden splinter particles, flash sparks, and camera impulse shake.

---

## 7. Pillar 6: Tactile Pirate HUD & Diegetics

### 7.1 Parchment & Brass Aesthetics
- Replace modern flat slate panels with tactile nautical artifacts:
  - **Parchment Paper**: Textured cream/tan background (`#fdf6e2` / `#f4ecd8`) with weathered, deckled edges.
  - **Dark Weathered Wood & Brass Trims**: Ornate corner brackets, copper rivets, and pirate skull emblems.
  - **Typography**: Classical pirate serif headers (`Cinzel`, `Pirata One`, or `Georgia`) with legible modern numerals for combat timers.

### 7.2 Diegetic Combat Controls
- **Circular Ammo Selector**:
  - Circular icons along the bottom HUD for different ammunition types:
    1. **Round Shot**: Standard iron hull damage.
    2. **Chain Shot**: Demasting sails and reducing target top speed.
    3. **Grape Shot**: Anti-crew / resource looting.
    4. **Heated Shot**: Setting enemy hulls ablaze.
    5. **Explosive / TNT Barrels**: Droppable naval mines.
- **Overhead Floating Combat Text**:
  - Golden stars for level ups (`★ LEVEL 2`).
  - Floating damage numbers showing cannon impact severity.

---

## 8. Phased Execution Roadmap

```mermaid
flowchart TD
    M1["Phase 1: Ship 3D Model Overhaul (Curved Wooden Hull, Billowing Sails, Gunports, Rigging)"]
    M2["Phase 2: Ocean Translucency & Underwater Detailing (Seabed, Coral Reefs, Specular Glint)"]
    M3["Phase 3: Organic Islands & Mangrove Flora (Sloping Beaches, Tangled Mangroves, Boulders)"]
    M4["Phase 4: Combat VFX & Gunpowder Smoke (Muzzle Puffs, Ballistic Tracers, Splash Plumes)"]
    M5["Phase 5: Tactile Parchment & Brass HUD (Parchment Panels, Ammo Wheel, Pirate Serif Fonts)"]

    M1 --> M2 --> M3 --> M4 --> M5
```

### Next Actionable Slices:
1. **Model the Stylized Pirate Sloop (`SloopMesh.ts`)**: Replace the placeholder green box with a modular procedural wooden hull, billowing cloth sails, stern lantern, and gunports.
2. **Upgrade `Ocean.ts` with Seabed Detailing**: Add seabed floor mesh with sand ripples and scattered coral heads beneath the turquoise water shader.
3. **Add Cannonball Tracers & Splash VFX**: Give broadsides visible white smoke trails and upward water plumes on landing.

