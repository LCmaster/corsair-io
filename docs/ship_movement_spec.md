# Corsair.io — Ship Movement Mechanics Specification

> **Status:** Approved Design Specification  
> **Author:** `LCmaster` (`github.com/LCmaster/corsair-io`)  
> **Source Alignment:** [implementation_plan.md](../implementation_plan.md) §D2, §D11

---

## 1. Executive Summary

This specification defines the authoritative physics, input controls, and client visual presentation for vessel movement in *Corsair.io*. It strikes a balance between **responsive arcade controls** and **tactical naval maneuvering**:
- Arcade snap-to-center steering with zero stationary rotation.
- Discrete sail notches so captains can navigate without holding `W`.
- Tactical "Battle Sails" (half-sails) offering tighter turning circles.
- Centrifugal keel slip conveying physical weight during high-speed turns.
- Wind polar curves dictating speed and tactical positioning.
- Stationary-only anchor deployment protecting trading and docking gameplay.
- Dynamic 3D hull heeling and physical collision velocity damping.

---

## 2. Sail Notches & Throttle Dynamics

Instead of continuous gas-pedal holding, the throttle operates via 6 stepped forward sail positions (range $0$ to $5$). Under no circumstances is a vessel permitted to reverse course; speed is strictly non-negative ($v \ge 0.0$):

| Notch | State | Target Speed | Description |
|---|---|---|---|
| **5** | **Full Sails (5/5)** | $25.0\text{ knots}$ ($100\%$) | Maximum linear cruising speed; standard turning radius. |
| **4** | **Fast Sails (4/5)** | $20.0\text{ knots}$ ($80\%$) | High-speed cruising and open-water navigation. |
| **3** | **Battle Sails (3/5)** | $15.0\text{ knots}$ ($60\%$) | Tactical combat notch; provides $+35\%$ angular turn rate bonus. |
| **2** | **Cruising Sails (2/5)** | $10.0\text{ knots}$ ($40\%$) | Moderate speed for maneuvering around islands and obstacles. |
| **1** | **Slow Sails (1/5)** | $5.0\text{ knots}$ ($20\%$) | Precision approach speed for docking and shallow waters. |
| **0** | **Furled Sails (0/5)** | $0.0\text{ knots}$ ($0\%$) | Hydrodynamic drag ($4.0\text{ units/s}^2$) brings vessel smoothly to a coasting stop. |

### Strict No-Reverse Policy:
- **No Reverse Course**: Ships cannot sail backwards under any condition. Negative throttle values are rejected at the protocol level.
- Tapping `W` shifts up one notch ($0 \rightarrow 1 \rightarrow 2 \rightarrow 3 \rightarrow 4 \rightarrow 5$, clamped at $5$).
- Tapping `S` shifts down one notch ($5 \rightarrow 4 \rightarrow 3 \rightarrow 2 \rightarrow 1 \rightarrow 0$, clamped at $0$).
- The client sends the current notch value in `CmdInputPayload.Throttle` (clamped in $[0, 5]$).

---

## 3. Steering & Turning Mechanics

- **Arcade Snap-to-Center**: Rudder returns to neutral ($0.0$) instantly when `A` or `D` is released.
- **Rudder Deflection Mapping**:
  - `KeyA` / `ArrowLeft`: Port rudder ($+1.0$, turns vessel port / left).
  - `KeyD` / `ArrowRight`: Starboard rudder ($-1.0$, turns vessel starboard / right).
- **Speed Scaling & Zero-Turn Rest**:
  $$\text{TurnRate} = \text{SloopMaxTurnRate} \times \left(\frac{v}{v_{\max}}\right) \times \text{Rudder} \times \text{NotchModifier}$$
  Where:
  - $\text{SloopMaxTurnRate} = 1.2\text{ rad/s}$.
  - Stationary ships ($v = 0$) cannot turn ($\text{TurnRate} = 0$).
  - $\text{NotchModifier} = 1.35$ when at Battle Sails (Notch $3$), and $1.0$ at Full Sails (Notch $5$).

---

## 4. Keel Slip & Lateral Drift (Hull Momentum)

During sharp turns at high forward speeds, water resistance against the keel allows slight outward centrifugal drift before tracking fully into the new heading:
- **Forward Momentum**: $80\%$ of speed is directed along the hull heading vector.
- **Lateral Drift**: $20\%$ of angular turning impulse creates outward lateral velocity $v_{\text{lat}}$, which decays exponentially ($8.0\text{ units/s}^2$) via keel drag:
  $$x(t + dt) = x(t) + \left(\sin(\theta) \cdot v_{\text{fwd}} + \cos(\theta) \cdot v_{\text{lat}}\right) \cdot dt$$
  $$z(t + dt) = z(t) + \left(\cos(\theta) \cdot v_{\text{fwd}} - \sin(\theta) \cdot v_{\text{lat}}\right) \cdot dt$$

---

## 5. Global Wind & Polar Speed Curve

A global wind direction vector $\vec{W} = (\sin \theta_w, \cos \theta_w)$ is broadcast in world snapshots.
The relative sailing angle $\alpha = |\text{NormalizeAngle}(\theta_{\text{ship}} - \theta_w)|$:

| Relative Angle ($\alpha$) | Sailing Point | Speed Factor |
|---|---|---|
| $150^\circ \le \alpha \le 180^\circ$ | **Running (Downwind)** | $100\%$ ($1.00$) |
| $60^\circ \le \alpha < 150^\circ$ | **Beam Reach (Crosswind)** | $85\%$ ($0.85$) |
| $0^\circ \le \alpha < 60^\circ$ | **In Irons / Tacking (Headwind)** | $40\%$ ($0.40$) |

---

## 6. Anchoring & Docking Rules

- **Stationary Only**: The anchor may only be deployed when vessel speed is below $2.0\text{ knots}$ and within an island's docking radius ($R_{\text{dock}}$).
- Underway anchor turns (handbrake drift maneuvers) are strictly prohibited, preserving deliberate tactical positioning and preventing exploit abuse.

---

## 7. Collision Velocity Damping

When a vessel collides with another ship or an island perimeter:
- Circles are separated geometrically to eliminate overlap.
- **Velocity Damping**: Current speed is immediately reduced by $40\%$ on impact:
  $$v_{\text{new}} = v \times 0.60$$
- Visual camera shake is triggered on the client.

---

## 8. Client 3D Visual Presentation

1. **Hull Heeling (Roll)**:
   - Rudder deflection and angular turn rate roll the hull outward:
     $$\text{Roll}_{\text{heel}} = \text{Rudder} \times \left(\frac{v}{v_{\max}}\right) \times 0.15\text{ rad}$$
2. **Acceleration Squat (Pitch)**:
   - Forward propulsion pitches the bow slightly upward ($+0.04\text{ rad}$); drag coasting at neutral returns the hull to natural wave level.
3. **Gerstner Wave Blend**:
   - Hull heeling and acceleration pitch are added as additive offsets on top of the Gerstner wave normal and height.

---

## 9. World Boundary & Perimeter Mechanics

The playable archipelago is enclosed by an impenetrable physical buoy line at the world extents $[0, \text{worldSize}] \times [0, \text{worldSize}]$ (origin at the south-west corner; the same frame is used by the session config, island/sandbar placement, spawns and the minimap):

1. **Physical Buoy Perimeter (Zero Damage)**:
   - Vessels take **0 collision damage** upon touching the perimeter.
   - Vessels cannot sail past the boundary under any circumstances.
2. **Hull Radius Constraint**:
   - The boundary collision plane is offset inward by the vessel's collision radius:
     $$x \in [R_{\text{ship}}, \text{worldSize} - R_{\text{ship}}], \quad z \in [R_{\text{ship}}, \text{worldSize} - R_{\text{ship}}]$$
     (where $R_{\text{ship}} = 12.0\text{ units}$ for the Sloop). This prevents the vessel's 3D bow, beam, or stern from clipping through the buoy line.
3. **Smooth Perimeter Sliding**:
   - Contact with a boundary edge cancels only the normal velocity component directed outward past the wall, preserving momentum parallel to the perimeter:
     - On East/West walls ($X$ boundary): cancel forward/lateral velocity along $X$, allowing the vessel to slide along $Z$.
     - On North/South walls ($Z$ boundary): cancel forward/lateral velocity along $Z$, allowing the vessel to slide along $X$.
   - Captains can smoothly steer, turn, and tack along the perimeter without sticking or coming to an abrupt halt.
4. **Projectiles & Crates**:
   - Cannonballs fly through the buoy line unimpeded into open sea, despawning naturally at their maximum flight distance.
   - Floating loot crates are constrained within $[R_{\text{crate}}, \text{worldSize} - R_{\text{crate}}]$.
5. **3D Visual & Minimap Representation**:
   - **3D Scene**: Floating navigational buoys with amber/red lanterns spaced every $80\text{ units}$ along all four perimeter walls, connected by floating hazard rope lines that bob dynamically with ocean waves.
   - **Minimap**: Clean solid border line with small buoy dots delineating the map perimeter, maintaining uncluttered tactical awareness without intrusive alarms.

