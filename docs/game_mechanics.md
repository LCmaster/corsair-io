# Corsair.io — Game Mechanics & Technical Specification

> **Version:** 1.0.0 (Consolidated)  
> **Scope:** Authoritative Technical Specification of Physics, Combat, Camera, Networking, and World Systems.

---

## 1. Ship Movement & Physics Simulation

### 1.1 2D Planar Server Simulation
All physical entity movement, collision detection, and projectile trajectories are simulated strictly on the server in a 2D planar coordinate space $(x, z)$ running at **20 Hz** ($50\,\text{ms}$ ticks).
- World coordinate system: Origin $(0, 0)$ is at the South-West corner of the ocean map; world bounds span $[0, \text{worldSize}]$ on both axes.
- In Three.js client space: $X_{\text{scene}} = X_{\text{world}}$, $Z_{\text{scene}} = -Z_{\text{world}}$.

### 1.2 Ship Dynamics & Classes
Ships operate under a semi-realistic hydrodynamic model accounting for throttle acceleration, rudder turning torque, hydrodynamic linear drag, and rotational angular damping:

$$\mathbf{v}_{t+1} = \mathbf{v}_t + (\mathbf{F}_{\text{thrust}} - \mathbf{F}_{\text{drag}}) \cdot \Delta t$$
$$\theta_{t+1} = \theta_t + \omega_t \cdot \Delta t$$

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

### 3.1 360° Omnidirectional Aiming & Firing
- Players can aim and fire in any direction ($360^\circ$) independent of ship heading.
- Cannons track mouse cursor world coordinates translated into an aim angle $\theta_{\text{aim}}$ relative to the ship.
- **Aim Arc Projection:** The client projects a parabolic trajectory ribbon on the ocean surface terminating in an animated targeting reticle ring.
- **Reload Cooldown:** Cannon fire enforces a $3.0\,\text{second}$ server-validated cooldown per shot.

### 3.2 Ballistic Simulation & Hit Registration
- Cannonballs travel with parabolic vertical ballistics:
  $$x(t) = x_0 + v_x \cdot t, \quad z(t) = z_0 + v_z \cdot t, \quad y(t) = y_0 + v_y \cdot t - \frac{1}{2} g t^2$$
- Cannonball speed is $45\,\text{u}/\text{s}$; gravity $g = 9.81\,\text{u}/\text{s}^2$.
- When a cannonball intersects a ship's planar collision circle (radius $R_{\text{sloop}} = 4.2\,\text{m}$):
  1. Server confirms valid hit and deducts $25\,\text{HP}$.
  2. Spawns splinter impact particle puff on target.
  3. Updates target's health state in next broadcast snapshot.

### 3.3 Masthead Health Bar
- Rendered on a compact 3D billboard sprite ($10\,\text{m} \times 1.4\,\text{m}$) anchored at **$Y = 21.5\,\text{m}$** (hovering $2\,\text{m}$ above the $19.5\,\text{m}$ masthead).
- High-contrast bordered bar displaying percentage fill:
  - Green (`#388e3c`) when $\text{HP} > 50\%$
  - Amber (`#f57c00`) when $25\% \le \text{HP} \le 50\%$
  - Red (`#d32f2f`) when $\text{HP} < 25\%$
- Name and level text are stripped to maintain a clean crosshair field of view.

### 3.4 Grappling Hook Boarding
- Thrown hook locks onto enemy hulls within $28\,\text{m}$ range.
- Tether acts as a spring damper, equalizing relative velocities between the two vessels and allowing boarding or close-quarters cannon volleys.
- Can be severed by cutting ropes or exceeding maximum tension distance ($38\,\text{m}$).

---

## 4. World Environment, Collision & Detection

### 4.1 Fog of War & Spatial Partitioning (AOI)
- Server implements Area-of-Interest (AOI) spatial hashing with an authoritative detection radius:
  $$\text{DetectionRadius} = 500.0\,\text{units}$$
- Ships, cannonballs, and floating crates outside a player's $500\,\text{m}$ radius are stripped from their network snapshots on the server. Clients cannot bypass fog-of-war via modified memory.

### 4.2 Minimap & Full-World Nautical Chart
- **Radar Minimap:** Fixed North-Up circular radar located at the bottom-right corner displaying terrain and spotted vessels within the $500\,\text{m}$ detection bubble.
- **World Nautical Chart (`M` key):** Toggles a translucent parchment overview of the full $6000\,\text{m} \times 6000\,\text{m}$ archipelago showing named ports, sandbank shoals, and buoy perimeter without interrupting gameplay or sailing.

### 4.3 Static Hazard & Island Collisions
- Island shorelines, emergent rocks, and sandbars have circular / composite boundary colliders.
- Ships colliding with terrain experience elastic repulsion and speed reduction to prevent clipping through landmasses.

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

