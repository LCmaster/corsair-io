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

Instead of continuous gas-pedal holding, the throttle operates via 4 stepped sail positions:

| Notch | State | Target Speed | Description |
|---|---|---|---|
| **+2** | **Full Sails** | $25.0\text{ knots}$ ($100\%$) | Maximum linear cruising speed; wider turning radius. |
| **+1** | **Battle Sails** | $15.0\text{ knots}$ ($60\%$) | Half-sails; provides $+35\%$ angular turn rate bonus for tactical maneuvers. |
| **0** | **Furled Sails** | $0.0\text{ knots}$ ($0\%$) | Hydrodynamic drag ($4.0\text{ units/s}^2$) brings vessel smoothly to a coasting stop. |
| **-1** | **Backing Sails** | $-6.25\text{ knots}$ ($-25\%$) | Slow reverse for backing out of shallow channels or collisions. |

### Input Mapping:
- Tapping `W` shifts up one notch: $\text{Reverse} \rightarrow \text{Furled} \rightarrow \text{Battle} \rightarrow \text{Full}$.
- Tapping `S` shifts down one notch: $\text{Full} \rightarrow \text{Battle} \rightarrow \text{Furled} \rightarrow \text{Reverse}$.
- The client sends the current notch value in `CmdInputPayload.Throttle` (clamped in $[-1, 2]$).

---

## 3. Steering & Turning Mechanics

- **Arcade Snap-to-Center**: Rudder returns to neutral ($0.0$) instantly when `A` or `D` is released.
- **Speed Scaling & Zero-Turn Rest**:
  $$\text{TurnRate} = \text{SloopMaxTurnRate} \times \left(\frac{v}{v_{\max}}\right) \times \text{Rudder} \times \text{NotchModifier}$$
  Where:
  - $\text{SloopMaxTurnRate} = 1.2\text{ rad/s}$.
  - Stationary ships ($v = 0$) cannot turn ($\text{TurnRate} = 0$).
  - $\text{NotchModifier} = 1.35$ when at Battle Sails (Notch $+1$), and $1.0$ at Full Sails.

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
     $$\text{Roll}_{\text{heel}} = -\text{Rudder} \times \left(\frac{v}{v_{\max}}\right) \times 0.15\text{ rad}$$
2. **Acceleration Squat (Pitch)**:
   - Positive acceleration pitches the bow slightly upward ($+0.05\text{ rad}$); reverse or drag braking pitches the bow down ($-0.04\text{ rad}$).
3. **Gerstner Wave Blend**:
   - Hull heeling and acceleration pitch are added as additive offsets on top of the Gerstner wave normal and height.
