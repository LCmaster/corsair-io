# Corsair.io — Milestone 1 Playtest Guide & Verification Checklist

> **Target Milestone:** Milestone 1 — Sailing, Cannon & Hook  
> **Author:** `LCmaster` (`github.com/LCmaster/corsair-io`)

---

## 1. Quickstart Launch

To start the local stack for manual playtesting:

### Terminal 1: Authoritative Go Server
```powershell
powershell -File .\dev.ps1 run
```
*Listens on `http://localhost:8080` (HTTP API & WebSocket gateway).*

### Terminal 2: SvelteKit Frontend
```powershell
powershell -File .\dev.ps1 client:dev
```
*Listens on `http://localhost:5173` (Vite dev server).*

---

## 2. Two-Player Manual Playtest Checklist

Open two browser windows side-by-side (e.g. Chrome and Firefox, or Chrome regular and Incognito).

### Step 1: Embark & Captain Name Selection
1. In Window 1, navigate to [http://localhost:5173/play](http://localhost:5173/play).
2. Enter Captain Name: `Captain Blackbeard` and click **"Set Sail & Embark"**.
   - [ ] Verify HTTP `POST /api/auth/guest` issues signed JWT token.
   - [ ] Verify WebSocket connects, sends binary `CmdAuth`, and receives `MsgWelcome` with assigned Ship ID.
   - [ ] Verify Three.js viewport initializes with procedural low-poly Sloop bobbing on the Gerstner ocean.
   - [ ] Verify HUD overlays appear: Speedometer (0.0 knots), Compass Rose, Captain Badge (`Captain Blackbeard`), Cooldown meters, and Minimap radar.
3. In Window 2, navigate to [http://localhost:5173/play](http://localhost:5173/play).
4. Enter Captain Name: `Anne Bonny` and click **"Set Sail & Embark"**.
   - [ ] Verify independent session spawns with unique Ship ID and badge `Anne Bonny`.

---

### Step 2: Sloop Kinematics & Controls (Window 1)
- [ ] **Stepped Forward Sail Notches ($0$ to $5$) & No Reverse (`W` / `S`):**
  - Tap `W`: steps up sequentially: Furled ($0.0\text{ kts}$) $\rightarrow$ Slow ($5.0\text{ kts}$, 1/5) $\rightarrow$ Cruising ($10.0\text{ kts}$, 2/5) $\rightarrow$ **Battle Sails** ($15.0\text{ kts}$, 3/5, green badge) $\rightarrow$ Fast ($20.0\text{ kts}$, 4/5) $\rightarrow$ **Full Sails** ($25.0\text{ kts}$, 5/5, amber badge).
  - Tap `W` at notch 5: clamps at Full Sails (notch 5).
  - Tap `S`: steps down sequentially through notches back to Furled ($0.0\text{ kts}$, 0/5).
  - Press or hold `S` while at Furled or stopped: vessel clamps at $0.0\text{ knots}$ and **never reverses course**.
  - Hold `S` while cruising: decelerates the vessel smoothly to a stop ($0.0\text{ knots}$) and stays stopped.
- [ ] **Arcade Snap-to-Center Rudder (`A` / `D`):**
  - Hold `A`: port rudder ($+1.0$) turns the vessel to the left (port); Speedometer HUD indicates `Port ◄`.
  - Hold `D`: starboard rudder ($-1.0$) turns the vessel to the right (starboard); Speedometer HUD indicates `► Starboard`.
  - Release key: rudder snaps back to center ($0.0$) instantly.
- [ ] **Stationary Rudder Check:** At $0.0\text{ knots}$ (Furled and stopped), press `A` or `D`. Vessel does not turn while stationary.
- [ ] **Battle Sails Tactical Turn Advantage:** Compare turning circle at Battle Sails (notch 3) vs Full Sails (notch 5). Verify $+35\%$ faster angular turn rate at Battle Sails.
- [ ] **Dynamic 3D Hull Heeling & Squat:**
  - In 3D view, observe the hull rolling outward into sharp turns proportional to rudder and speed.
  - Observe slight bow squat when shifting to Full Sails.
- [ ] **Compass Sync:** Observe Compass Rose rotating in sync with ship yaw.
- [ ] **World Boundary Buoy Perimeter:**
  - Navigate toward any edge of the map.
  - Observe floating red/amber navigational buoys with lanterns and connecting hazard rope lines spaced every $80\text{ units}$.
  - Sail directly into the buoy line: verify vessel cannot pass through the boundary, takes $0$ damage, and slides smoothly along the edge when steering along the perimeter.
  - Fire cannons across the boundary: verify cannonballs fly through the buoy line into open sea before despawning.
  - On the Minimap, verify the clean solid border outline with buoy markers.

---

### Step 2.5: Minimap, World Chart (`M`), 3D Terrain & Viewport Alignment
- [ ] **Handedness Alignment (3D Viewport vs Minimap):**
  - Sail North along the West buoy perimeter line ($X \approx 200$, heading $0^\circ$):
  - Verify buoy hazard line appears on vessel's Port (Left) side in **both** the 3D viewport and on the North-up Minimap.
  - Turn Starboard (Right, `D` key): vessel bow visibly turns toward screen right in 3D and turns clockwise on Minimap; buoys remain on Port side.
  - Heading increases from $0^\circ \to 90^\circ$ on the Compass.
- [ ] **3D Island & Sandbar Terrain Rendering:**
  - Locate an island disc on the Minimap radar and sail toward it.
  - Verify stylized 3D landmass appears directly ahead in the 3D viewport matching radar bearing:
    - Sandy warm beach shoreline ring rising out of the water.
    - Central lush tropical green canopy mound and weathered rocky peak.
    - Low-poly palm trees along the shore.
    - Burnished brass dotted mooring perimeter line and floating barrels at `dockRadius`.
  - Sail near a sandbar: verify shallow submerged sandbank with glowing turquoise surf foam rim.
- [ ] **North-Up Local Radar:**
  - Verify minimap in upper-right corner is fixed north-up (`N` indicator at the top).
  - Verify ship icon in center rotates according to current heading.
  - Verify nearby islands render as green landmasses, sandbars as dashed yellow shallows, and world border as red perimeter.
- [ ] **Authoritative Fog of War:**
  - Vessels beyond detection radius ($500\text{ units}$) do not appear on the minimap or in the 3D viewport.
  - When closing distance to $< 500\text{ units}$, other vessels appear as red blips on the radar and smoothly interpolate in 3D.
- [ ] **Full-World Sea Chart Overlay (`M`):**
  - Press `M`: verify semi-transparent Carta Marina overlay opens over the center of the screen while gameplay continues in real-time.
  - Verify all islands are displayed with names and dashed docking circles.
  - Verify player vessel arrow reflects current position and heading in `[0, worldSize]` coordinate space.
  - Verify aiming and firing continue to work with chart open (`pointer-events: none`).
  - Press `M` again: chart closes smoothly.

---

### Step 2.6: Visual Atmosphere & Tactical Perspective
- [ ] **Tropical Ocean Depth & Shorelines:**
  - In open water: observe deep royal azure ocean water with atmospheric fog fading smoothly into the horizon.
  - Approach an island or sandbar: observe the water seamlessly blend from deep ocean into bright, sunlit crystal turquoise shallows, revealing animated seabed caustics.
  - Near the shoreline: observe the animated frothy white surf foam ring contouring the island edge.
- [ ] **Dynamic Curving Wake Ribbon:**
  - Accelerate the vessel with `W`: observe crisp foaming white wake trails trailing from the stern.
  - Execute a sharp turn with `A` or `D`: verify wake ribbon curves smoothly along the historical trajectory of the vessel.
  - Stop the vessel: observe wake trails naturally expand, fade, and dissipate over $3.5\text{ seconds}$.
- [ ] **Dual Camera Mode (`C` Key):**
  - Press `C`: verify camera smoothly transitions between **Tactical Aerial View** ($D=90, H=70$, steep $\sim 50^\circ$ pitch for wide tactical overview) and **Chase View** ($D=45, H=22$, close behind-the-mast sailing).
  - Use mouse scroll wheel: verify smooth zoom adjustment in both camera modes.
  - Drag right mouse button: verify smooth camera orbit around vessel yaw.
- [ ] **Water-Surface Aim Reticle:**
  - Move cursor across water: observe glowing concentric targeting rings sitting on the water surface at cursor impact point.
  - When cursor is inside Port or Starboard broadside sector: reticle glows bright cyan.
  - When cursor moves into Bow or Stern deadzone: reticle turns warning red.
- [ ] **Floating 3D Ship Nameplates & Health Bars:**
  - Observe overhead billboard floating above vessel mast.
  - Verify Captain Name, vessel rating, and live health bar with dynamic green-to-red gradient fill based on hull integrity.

---

### Step 3: Broadside Aiming & Cannons
- [ ] **Aim Raycaster & Broadside Cones:** Move mouse pointer across the water.
  - [ ] Port/Starboard beams: Green cone overlays highlight active broadside firing sectors ($\pm 50^\circ$ around $90^\circ$ beam).
  - [ ] Aiming to Starboard (screen right when facing bow): triggers Starboard broadside firing arc.
  - [ ] Aiming to Port (screen left when facing bow): triggers Port broadside firing arc.
  - [ ] Bow / Stern deadzones: Cones turn red or disappear when aiming into bow ($0^\circ \pm 40^\circ$) or stern ($180^\circ \pm 40^\circ$).
- [ ] **Firing (`Left Click` / `Q` / `E`):**
  - [ ] Broadside fires with muzzle flash and smoke particle puff.
  - [ ] Cannonball follows 3D parabolic trajectory towards reticle landing spot.
  - [ ] Water splash VFX triggers upon impact.
  - [ ] 3.0s cannon reload cooldown bar depletes and refills before next shot is permitted.

---

### Step 4: Grappling Hook & Floating Crates
- [ ] **Crate Sighting:** Look for golden crate blips on the 2D Minimap radar and floating wooden crate meshes on the ocean.
- [ ] **Range Indicator:** Move cursor near crate. Verify 180 unit hook range circle indicator.
- [ ] **Launch Hook (`F` / `Right Click`):**
  - [ ] Dynamic catenary rope extends from bow to target crate.
  - [ ] Crate is pulled smoothly towards vessel over 0.5s reel duration.
  - [ ] Upon arrival, collection sparkle VFX triggers, crate despawns, and hold cargo increases.
  - [ ] 3.0s hook cooldown activates on HUD.

---

### Step 5: Multi-Player Interaction & Collisions
- [ ] **Mutual Visibility:** Navigate Window 1 and Window 2 toward each other. Verify both vessels appear in each other's 3D viewports and on the Minimap radar with smooth snapshot interpolation.
- [ ] **Hull Collision:** Gently ram vessels into each other. Verify circle-circle collision solver smoothly resolves hull overlap without clipping or destabilizing simulation.
- [ ] **Combat Event Synchronization:** Fire broadside from Window 1 toward Window 2. Verify cannonball trajectory, splash, and combat events render on Window 2.

---

### Step 6: Disconnect & Hulk State
- [ ] Close Window 2 tab.
- [ ] In Window 1, observe Anne Bonny's vessel transition to unpiloted `Hulk` state for 30 seconds.
- [ ] Within 30 seconds, reopen [http://localhost:5173/play](http://localhost:5173/play) in Window 2 and log in with the same name. Verify control re-attaches to the vessel seamlessly.

