# Corsair.io — Game Mechanics & Technical Specification

> **Version:** 1.0.0 (Consolidated)  
> **Scope:** Authoritative Technical Specification of Physics, Combat, Camera, Networking, and World Systems.

---

## 1. Ship Movement & Physics Simulation

### 1.1 2D Planar Server Simulation
All physical entity movement, collision detection, and projectile trajectories are simulated strictly on the server in a 2D planar coordinate space $(x, z)$ running at **20 Hz** ($50\,\text{ms}$ ticks).
- World coordinate system: Origin $(0, 0)$ is at the South-West corner of the ocean map; world bounds span $[0, \text{worldSize}]$ on both axes.
- In Three.js client space: $X_{\text{scene}} = X_{\text{world}}$, $Z_{\text{scene}} = -Z_{\text{world}}$.

### 1.2 Ship Dynamics & Turning Mechanics
Ships operate under a semi-realistic hydrodynamic model accounting for throttle acceleration, rudder turning torque, hydrodynamic linear drag, and rotational angular damping:

$$\mathbf{v}_{t+1} = \mathbf{v}_t + (\mathbf{F}_{\text{thrust}} - \mathbf{F}_{\text{drag}}) \cdot \Delta t$$
$$\theta_{t+1} = \theta_t + \omega_t \cdot \Delta t$$

- **Stationary Turning Floor ($40\%$ floor, $0.48\,\text{rad/s} \approx 27.5^\circ/\text{s}$):** When forward speed drops to zero or sails are furled (`notch 0`), the vessel retains a minimum turn rate factor ($S_{\text{floor}} = 0.40$), enabling captains to pivot on the spot and steer their bow away from obstacles (islands, sandbars, or world borders).
- **Speed-Scaled Turning & Battle Sails:** Above $10\,\text{knots}$ ($40\%$ speed), turn rate scales linearly with velocity up to $1.20\,\text{rad/s}$ at top speed ($25\,\text{knots}$), with a $+35\%$ agility bonus at Battle Sails (`notch 3`, $15\,\text{knots}$).
- **Moored Safe Harbor Turning Lock:** While officially docked in safe harbor (`isDocked == true`), the ship is anchored and rudder turning is locked. Turning unlocks immediately upon casting off (`KeyE` or hoisting sails).
- **Pure Yaw Pivot at Standstill:** Stationary turns produce zero lateral drift and zero roll tilt, rotating cleanly around the vessel's vertical axis.

| Ship Class | Base Hull HP | Top Speed ($u/\text{s}$) | Turn Rate ($\text{rad}/\text{s}$) | Drag Coefficient | Cannons (Port/Stbd) | Occupancy Max |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Sloop** | 100 | $14.0$ | $1.8$ | $0.85$ | $1 / 1$ (2 total) | 2 (1 Helm + 1 Cannon) |
| **Brigantine** | 220 | $12.0$ | $1.3$ | $0.90$ | $2 / 2$ (4 total) | 3 (1 Helm + 2 Cannons) |
| **Galleon** | 450 | $10.0$ | $0.9$ | $0.95$ | $4 / 4$ (8 total) | 5 (1 Helm + 4 Cannons) |

### 1.3 4-Harmonic Gerstner Waves & Buoyancy
Visual 3D wave displacement and hull bobbing are calculated via a synchronized 4-harmonic Gerstner wave spectrum. All harmonics propagate within a **$42^\circ$ wind dispersion fan** centered along heading $\approx 28^\circ$, eliminating orthogonal/checkered interference:

$$y(x, z, t) = \sum_{i=1}^{4} A_i \sin\left(\mathbf{k}_i \cdot \mathbf{x} + \omega_i t\right)$$
$$\mathbf{n}(x, z, t) = \text{normalize}\left(-\sum_{i=1}^{4} A_i k_{i,x} \cos(\phi_i), \; 1.0, \; -\sum_{i=1}^{4} A_i k_{i,z} \cos(\phi_i)\right)$$

| Harmonic | Wavelength ($\lambda$) | Amplitude ($A$) | Phase Speed ($c$) | Direction $\mathbf{d}$ | Heading Angle |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Harmonic 1 (Primary swell)** | $58.0\,\text{m}$ | $0.42\,\text{m}$ | $1.00\,\text{m}/\text{s}$ | $(0.883, 0.469)$ | $+28^\circ$ |
| **Harmonic 2 (Secondary swell)** | $41.0\,\text{m}$ | $0.22\,\text{m}$ | $1.35\,\text{m}/\text{s}$ | $(0.719, 0.695)$ | $+44^\circ$ ($+16^\circ$ offset) |
| **Harmonic 3 (Surface ripple)** | $19.0\,\text{m}$ | $0.09\,\text{m}$ | $2.10\,\text{m}/\text{s}$ | $(0.985, 0.174)$ | $+10^\circ$ ($-18^\circ$ offset) |
| **Harmonic 4 (Capillary wavelet)**| $11.0\,\text{m}$ | $0.04\,\text{m}$ | $2.70\,\text{m}/\text{s}$ | $(0.616, 0.788)$ | $+52^\circ$ ($+24^\circ$ offset) |

- **CPU-GPU Synchronization:** [`sampleWaveHeight(worldX, worldZ, time)`](file:///d:/Workspace/corsair-io/client/src/lib/game/scene/Ocean.ts#L30) matches the vertex shader output to the millimeter, ensuring the ship hull, buoys, and wake ribbons physically ride the wave crests.
- **High-Poly Radial Geometry:** Ocean mesh uses a continuous cubic radial density curve ($c_1=0.06, c_2=0.24, c_3=0.70$) giving ultra-dense $1.5\,\text{m}$ vertex spacing near the ship and smoothly tapering to $65\,\text{m}$ spacing at the $2500\,\text{m}$ horizon.

---

## 2. Camera System & Visibility

### 2.1 Fixed-Pitch Chase Camera
- **Orbital Mode:** Chase camera orbits the player's ship with free $360^\circ$ horizontal azimuth control controlled via mouse drag.
- **Fixed Elevation:** Pitch elevation is locked to a fixed incline of **$0.38\,\text{rad} \approx 21.8^\circ$** above the water plane. This prevents disorienting vertical flips and gives optimal horizon perspective.
- **Camera Distance & Smoothing:** Orbit distance is fixed at $42\,\text{m}$ with critical damping ($T_{\text{smooth}} = 0.15\,\text{s}$).

### 2.2 Dynamic Angular Sail Fading
To solve forward visibility obstruction when looking ahead from behind the stern:
- The sail mesh material dynamically calculates the viewing angle $\alpha$ between the chase camera vector and the ship's forward heading.
- When the camera looks forward over the stern (within $\pm 35^\circ$ of the ship's forward axis), sail opacity smoothly fades from $1.0$ down to **$0.25$** (semi-transparent ghost canvas).
- Crosshairs, enemy ships, and hazards directly ahead remain completely unobstructed.

---

## 3. Combat, Ballistics & Tactical Systems

### 3.1 360° Omnidirectional Aiming & Unified Control
- Unified single-action control: Left-Click (or single-tap touch) is the universal trigger for both Cannons and Salvage Hook.
- **Active Mode Toggle:** Hotkeys `[1]` (Cannons) and `[2]` (Salvage Hook) plus a prominent HUD toggle pill allow seamless switching.
- Cannons track cursor world coordinates translated into an aim angle $\theta_{\text{aim}}$ ($360^\circ$ coverage).
- **Aim Arc Projection:** The client projects a distance-scaled parabolic trajectory ribbon terminating in an animated targeting reticle ring.
- **Reload Cooldown:** Cannon fire enforces a **$2.0\,\text{second}$ base** server-validated cooldown per shot (scales faster with ship upgrades).
- **Ship Cannons Visual Sugar:** Hull-mounted cannons are cosmetic visual sugar; upon firing, the nearest barrel emits a muzzle flash sprite while the projectile launches along the aim vector.

### 3.2 Ballistic Simulation, Damage & Hit Registration
- **Base Range & Trajectory:** Cannonballs have an authoritative base maximum range of **$75\,\text{m}$** (halved from $150\,\text{m}$ for tighter, tactical naval dogfighting). Trajectories follow distance-scaled parabolic vertical ballistics (peak $\approx 3\,\text{m}$ on close shots, up to $\approx 12\,\text{m}$ at $75\,\text{m}$ max range).
- Visual asset is a matte charcoal-black cast-iron sphere with a stylized white specular highlight dot (Wind Waker style) and subtle white tracer ribbon.
- **Base Damage:** Each confirmed hit deducts **$10\,\text{HP}$ base damage** (can increase with ship cannon upgrades). A standard $100\,\text{HP}$ Sloop takes 10 base hits to sink.
- Ships sink immediately upon reaching $0\,\text{HP}$.
- **Impact Feedback:** Direct ship strikes produce an instantaneous hit flash; misses in water produce a subtle plunge puff with a minimal flat splash ring.

### 3.3 Masthead Health Bar
- Rendered on a compact 3D billboard sprite ($10\,\text{m} \times 1.4\,\text{m}$) anchored at **$Y = 21.5\,\text{m}$** (hovering $2\,\text{m}$ above the $19.5\,\text{m}$ masthead).
- High-contrast bordered bar displaying percentage fill:
  - Green (`#388e3c`) when $\text{HP} > 50\%$
  - Amber (`#f57c00`) when $25\% \le \text{HP} \le 50\%$
  - Red (`#d32f2f`) when $\text{HP} < 25\%$
- Name and level text are stripped to maintain a clean crosshair field of view.

### 3.4 Salvage Grappling Hook
- Dedicated salvage tool for retrieving floating loot crates, barrels, and sunken treasure at range (max range $70\,\text{m}$, doubled from $35\,\text{m}$).
- **Visual Model:** Giant single sea fishing hook forged from tempered naval iron, featuring a top burnished brass eyelet ring tied to a 0.44m thick braided golden hemp hawser, a heavy vertical shank, a sweeping 180° curved U-bend/throat, a rising point arm with a needle-sharp polished steel tip, and an inward-facing barb.
- **Launch Origin:** Midships / centered deck position, ensuring clean $360^\circ$ throwing without hull clipping.
- **Dynamic Reticle:** In Hook mode, reticle displays a $70\,\text{m}$ range ring with snap-highlighting over valid salvage targets.
- **Hit & Reel:** On hit, an instant snag line connects to the crate, which rapidly slides into the hull over $0.3\,\text{s}$ with a catch sound and floating loot popup (`+X Gold`).
- **Miss & Zip-Back:** If no target is struck, the hook flies to the cursor (up to $70\,\text{m}$), creates a subtle plunge puff, and rapidly zips back ($0.2\,\text{s}$), triggering the $2.0\,\text{s}$ cooldown.
- **Hold-to-Throw Auto-Repeat:** Holding Left-Click (or Spacebar) in Hook mode continuously shoots another hook the instant the $2.0\,\text{s}$ cooldown completes, matching the cannon broadside auto-fire behavior.

---

## 4. World Environment, Collision & Detection

### 4.1 Dynamic Open-Sea Safe Spawning & Nursery Clearance
- **Map-Wide Rejection Sampling:** New player sloops spawn dynamically across the open ocean within world bounds $[400\,\text{m}, \text{worldSize} - 400\,\text{m}]$, eliminating predictable spawn camping in fixed corners.
- **Inter-Ship Safe Buffer ($\ge 600\,\text{m}$):** Authoritative candidate sampling enforces a minimum distance of $600\,\text{m}$ from all currently active vessels:
  $$\forall \text{active ship } s, \quad \|\mathbf{p}_{\text{spawn}} - \mathbf{p}_s\| \ge 600.0\,\text{m}$$
  If the world is heavily populated, the candidate maximizing separation from the closest vessel is selected.
- **Port Harbor Clearance ($> R_{\text{dock}} + 150\,\text{m}$):** Vessels never spawn inside island collision terrain or within safe harbor docking zones:
  $$\forall \text{island } i, \quad \|\mathbf{p}_{\text{spawn}} - \mathbf{p}_i\| > R_{\text{dock}, i} + 150.0\,\text{m}$$
- **Post-Spawn Damage Immunity:** Freshly spawned vessels receive $5.0\,\text{seconds}$ of absolute damage immunity (`spawnProtected`), ensuring ample time to orient sails and adjust headings.

### 4.2 Tectonic Arc Archipelago & Submerged Ridge Saddles
- **Curved Tectonic Ridges (Cubic Bézier Splines):** Island placement is governed by oceanic curved ridges modeled after real-world subduction chains (e.g. the Antilles, Aleutians, and Cyclades), replacing cell-based Voronoi partitioning with natural, sweeping island chains.
- **Dual-Arc Geography + Lone Deep-Sea Outpost (7 Islands):**
  - **Grand Outer Arc (4 Islands):** Sweeping primary ridge curve spanning across the northern and eastern oceanic perimeter.
  - **Inner Crescent Chain (2 Islands):** Secondary tighter curved ridge framing central archipelago waters.
  - **Lone Deep-Sea Outpost (1 Island):** Solitary pirate haven island situated in the vast, deep-water oceanic gulf, maintaining $\ge 1600\,\text{m}$ clearance from all other ports.
- **Organic Spline Jitter:** Islands are positioned along the splines with non-uniform intervals and $\pm 300\,\text{m}$ lateral perpendicular jitter, preventing artificial bead-on-a-string alignment while maintaining pairwise trade corridors ($d \ge R_{\text{dock}, A} + R_{\text{dock}, B} + 220\,\text{m}$).
- **Submerged Ridge Saddles (3 to 5 Sandbars):** Tactical shallow-water shoals ($R \in [100\,\text{m}, 135\,\text{m}]$) are generated along the arc spline at saddle midpoints between adjacent islands, forming authentic coastal straits while leaving the open gulf 100% deep and clear.
- **South-West Starter Waters Nursery:** The South-West quadrant ($[0, 2250\,\text{m}] \times [0, 2150\,\text{m}]$) is preserved as an open-sea expanse free of major landmasses, providing calm sailing room for newly spawned vessels.
- **Dynamic Config Lore:** Island names and commodities are loaded dynamically from [`server/config/island_names.txt`](file:///d:/Workspace/corsair-io/server/config/island_names.txt) and [`server/config/commodities.txt`](file:///d:/Workspace/corsair-io/server/config/commodities.txt), with 100% unique names and $\pm 30\%$ local price variance creating natural trade arbitrage.

### 4.3 Fog of War & Spatial Partitioning (AOI)
- Server implements Area-of-Interest (AOI) spatial hashing with an authoritative detection radius:
  $$\text{DetectionRadius} = 500.0\,\text{units}$$
- Ships, cannonballs, and floating crates outside a player's $500\,\text{m}$ radius are stripped from their network snapshots on the server. Clients cannot bypass fog-of-war via modified memory.

### 4.4 Minimap & Full-World Nautical Chart
- **Radar Minimap:** Fixed North-Up circular radar located at the bottom-right corner displaying terrain and spotted vessels within the $500\,\text{m}$ detection bubble.
- **World Nautical Chart (`M` key):** Toggles a translucent parchment overview of the full $6000\,\text{m} \times 6000\,\text{m}$ archipelago showing named ports, sandbank shoals, and buoy perimeter without interrupting gameplay or sailing.

### 4.5 Static Hazard & Island Collisions
- **Halfway Shoreline Collision Boundary:** Island hard colliders are authoritatively positioned halfway between the island terrain radius and the safe harbor docking ring:
  $$R_{\text{collision}} = \frac{R_{\text{island}} + R_{\text{dock}}}{2}$$
  - **Inner Shore Buffer ($R_{\text{island}} \text{ to } R_{\text{collision}}$):** Shields rocky crags, shallows, and pier structures from ship penetration or visual clipping.
  - **Mooring Basin ($R_{\text{collision}} \text{ to } R_{\text{dock}}$):** Navigable water channel where vessels maneuver, drop anchor, and dock safely without triggering collision dampening.
- **Inter-Island Distance & Trade Route Integrity:** To encourage genuine open-water trading routes and protect newcomers from port-camping griefers, islands maintain strict pairwise separation:
  $$\text{Distance}(A, B) \ge \text{DockRadius}_A + \text{DockRadius}_B + \text{TradeCorridor}$$
  This guarantees spacious open-sea channels between ports, preventing high-tier combat ships from blockading adjacent harbors simultaneously.
- **Automatic Tangential Collision Reorientation:** Contact with an island shoreline automatically aligns the vessel along the circular shoreline's tangent. Momentum-driven dot product selection picks whichever tangent (clockwise or counter-clockwise) is closest to the ship's incoming velocity vector, preserving natural forward flow.
- **Outward Escape Cant ($+5^\circ$) & Smooth Slew:** The escape heading incorporates an intentional $+5^\circ$ outward cant away from the landmass into open water. Headings slew rapidly toward this target angle over $\approx 0.25\,\text{s}$ ($4.0\,\text{rad/s}$), ensuring forward thrust guides the vessel out of the collision zone.
- **Angle-Based Speed Retention & 5-Knot Gliding Floor:** Speed dampening scales with angle of incidence: glancing collisions retain $80\%$ speed, while head-on collisions drop to $50\%$ speed with an immediate $5.0\,\text{knot}$ ($2.5\,\text{m/s}$) forward gliding floor along the escape tangent.
- **Temporary 0.5s Escape Steering Lock:** Rudder steering is temporarily locked forward along the escape tangent for $0.5\,\text{s}$ ($10$ ticks at 20 Hz), preventing panic-steering back into the rocks while clearing the surf before player steering resumes.
- **Unrestricted Pivot & Obstacle Unstuck:** Captains grounded or pressed against an island shoreline or world boundary limit can freely turn the rudder at zero speed ($0.48\,\text{rad/s}$ stationary turn floor) to pivot their bow toward open waters. The authoritative collision resolver keeps the hull projected outside the obstacle perimeter throughout rotation, allowing clean acceleration into the open sea without nose-locking.

### 4.6 Atmospheric Horizon Visibility & Distance Culling
- **Atmospheric Visibility Envelope ($380\text{m}\text{--}800\text{m}$):** Tropical sea fog follows a progressive linear ramp: terrain features are crisp and uninhibited up to $380\,\text{m}$, smoothly blend into the pale tropical sea haze (`#b2ebf2`) between $380\,\text{m}$ and $800\,\text{m}$, and reach $100\%$ opacity at $800\,\text{m}$.
- **Silhouette Elimination (Distance Culling):** All island and sandbar meshes beyond $800\,\text{m} + \text{radius}$ are culled (`visible = false`), completely eliminating distant dark silhouettes from poking through the sky dome or clouds.
- **Seamless Horizon Melt:** The ocean surface shader and SkyDome horizon haze share identical linear fog parameters, melting the water line into the sky at $800\,\text{m}$ without visible seam lines or geometry pop-in.
- **Cartographic Preservation:** The World Nautical Chart (`M` key) preserves the full antique cartography of all known archipelago ports, while the 3D first-person world and circular radar enforce local atmospheric horizon limits.

### 4.7 Safe Harbor & Docking System
- **Docking Perimeter:** Every port island defines an authoritative safe harbor perimeter (`dockRadius`). Entering this zone surfaces the interactive docking prompt.
- **Immediate Safe Harbor Entry:** Upon entering the island's dock ring, players can initiate docking immediately without any combat waiting period or lockout delay.
- **Interactive 5-Second Anchor Drop Countdown:** Pressing `KeyE` or choosing "Dock at Port" initiates a $5.0\,\text{second}$ channeling sequence (`⚓ Dropping Anchor... 5.0s`) with an animated circular progress meter in the center of the screen. Sails automatically furl to notch 0, allowing the ship to glide to a stop. Hoisting sails or leaving the island perimeter cancels the sequence.
- **Moored State & Protection:**
  - Upon countdown completion, the vessel transitions to Moored status.
  - While docked, throttle, speed, rudder, and lateral drift are clamped to 0 (sails furled, anchor dropped).
  - **Translucent Shield Visuals:** Moored ships smoothly fade from $1.0$ to $0.65\,\text{opacity}$, providing an unmistakable ethereal visual cue that safe harbor protection is active.
  - Moored ships are invulnerable to hostile cannonballs inside safe harbor (projectiles are absorbed with zero damage).
  - **Offensive Weapons & Tools Disabled:** Cannons and the salvage grappling hook are strictly disabled while docked, with visual "Weapons Secured" badges on the HUD.
- **Casting Off:** Pressing `KeyE`, clicking "Cast Off", or raising sails forward (`KeyW`) smoothly undocks the vessel, re-enables weapons, restores propulsion, returns ship opacity to $1.0$, and resumes active sailing.

---

## 5. Networking Architecture & Synchronization

```mermaid
sequenceDiagram
    autonumber
    participant C as Svelte / Three.js Client
    participant S as Go Server (20 Hz)
    
    C->>S: WebSocket Connect (/ws)
    S-->>C: MsgWelcome (Session ID, World Size, Static Islands, Sandbars)
    
    loop Every 50ms Tick (20 Hz)
        C->>S: MsgInput (Throttle, Rudder, Aim Angle, Fire Request, Seq #)
        S->>S: Authoritative Physics & Ballistic Sim
        S-->>C: MsgSnapshot (Server Tick, Own Ship State, Proximate Entities)
        C->>C: Client-Side Prediction Reconciliation & Entity Interpolation
    end
```

### 5.1 Protocol & Binary Packing
- Messages are binary-packed over WebSockets to minimize bandwidth:
  - Header: 1-byte OpCode + 2-byte Sequence Number.
  - Snapshots: Position $(x, z)$ packed as 16-bit fixed-point, heading packed as 16-bit angle, health packed as uint8 percentage.
- Snapshot buffer maintains a 100ms interpolation delay ($2 \times \text{tick interval}$) ensuring silky smooth remote ship motion even during jitter.

### 5.2 Disconnect Persistence & Crew Succession
- **Hulk Timer:** Disconnected ships remain in the world as an idle target for $30\,\text{seconds}$ (extended to $60\,\text{seconds}$ if in combat).
- **Captaincy Succession:** If the Captain disconnects permanently while crew members remain on the ship, the crew member with the highest tenure is automatically promoted to Captain.

