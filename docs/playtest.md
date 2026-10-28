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
- [ ] **Stepped Sail Notches & Reverse (`W` / `S`):**
  - Tap `W` once: shifts from Furled ($0.0\text{ knots}$) to **Battle Sails** ($15.0\text{ knots}$, green badge). Speedometer updates.
  - Tap `W` again: shifts to **Full Sails** ($25.0\text{ knots}$, amber badge). Vessel cruises continuously without needing to hold `W`.
  - Tap `S`: steps down through Battle Sails $\rightarrow$ Furled (coasting to a smooth stop).
  - Hold `S` (or press `S` while stopped): engages **Backing Sails** ($6.25\text{ knots}$ reverse, rose badge). The ship backs up smoothly.
  - Release `S` from reverse: vessel automatically returns to **Furled Sails** ($0.0\text{ knots}$) and stops backing up.
  - Tap `W` while in reverse: immediately cancels reverse and returns to Furled ($0.0\text{ knots}$).
  - Hold `S` while cruising: decelerates the vessel smoothly to a stop, then seamlessly engages reverse once stopped.
- [ ] **Arcade Snap-to-Center Rudder (`A` / `D`):**
  - Hold `A`: port rudder ($+1.0$) turns the vessel to the left (port); Speedometer HUD indicates `Port ◄`.
  - Hold `D`: starboard rudder ($-1.0$) turns the vessel to the right (starboard); Speedometer HUD indicates `► Starboard`.
  - Release key: rudder snaps back to center ($0.0$) instantly.
- [ ] **Stationary Rudder Check:** At $0.0\text{ knots}$ (Furled and stopped), press `A` or `D`. Vessel does not turn while stationary.
- [ ] **Battle Sails Tactical Turn Advantage:** Compare turning circle at Battle Sails (notch 1) vs Full Sails (notch 2). Verify $+35\%$ faster angular turn rate at Battle Sails.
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

### Step 3: Broadside Aiming & Cannons
- [ ] **Aim Raycaster & Broadside Cones:** Move mouse pointer across the water.
  - [ ] Port/Starboard beams: Green cone overlays highlight active broadside firing sectors ($\pm 50^\circ$ around $90^\circ$ beam).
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

