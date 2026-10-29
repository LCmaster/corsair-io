# Implementation Roadmap: Tangential Collision Escape & Shoreline Unstuck System

## 1. Executive Summary & Design Decisions

Players have reported their ships getting permanently stuck when colliding with island coastlines, unable to turn or sail away. Through `/grill-me`, the following 5 core mechanics have been decided:

1. **Automatic Tangential Reorientation:** Colliding with an island shoreline automatically reorients the ship along a tangential path along the island's circumference.
2. **Momentum-Driven Direction:** Reorients toward whichever tangent (Clockwise or Counter-Clockwise) is closest to the ship's incoming heading, preserving natural forward flow.
3. **Swift Smooth Slew with $5^\circ$ Outward Cant:** Headings are slewed towards the escape tangent over $0.25\,\text{s}$ with an intentional $+5^\circ$ outward cant away from the landmass, ensuring forward thrust guides the vessel into open water.
4. **Angle-Based Speed Retention:** 
   - Glancing impacts retain $80\%$ speed.
   - Head-on impacts drop to $50\%$ speed with an immediate $5.0\,\text{knot}$ ($2.5\,\text{m/s}$) forward gliding floor along the tangent.
5. **Temporary 0.5s Escape Steering Lock:** Rudder steering is temporarily locked forward along the escape tangent for $0.5\,\text{s}$ ($10$ ticks at 20 Hz), preventing panic-steering back into the rocks while clearing the surf.

---

## 2. Mathematical & Physical Formulation

### 2.1 Shoreline Normal and Tangent Vectors
For a ship at position $\mathbf{p}_s = (x_s, z_s)$ colliding with an island at $\mathbf{p}_i = (x_i, z_i)$ with collision boundary $R_{\text{coll}} = \frac{R_{\text{island}} + R_{\text{dock}}}{2}$:

$$\mathbf{d} = \mathbf{p}_s - \mathbf{p}_i, \quad r = \|\mathbf{d}\|$$
$$\hat{\mathbf{n}} = \left(\frac{x_s - x_i}{r}, \; \frac{z_s - z_i}{r}\right) = (n_x, n_z)$$

The two unit tangent vectors along the circular coast are:
$$\hat{\mathbf{t}}_{\text{cw}} = (n_z, -n_x), \quad \hat{\mathbf{t}}_{\text{ccw}} = (-n_z, n_x)$$

### 2.2 Tangent Selection via Incoming Heading
Let the ship's forward unit heading vector be $\hat{\mathbf{h}} = (\sin \theta, \cos \theta)$:

$$\text{score}_{\text{cw}} = \hat{\mathbf{h}} \cdot \hat{\mathbf{t}}_{\text{cw}} = \sin\theta \cdot n_z - \cos\theta \cdot n_x$$
$$\text{score}_{\text{ccw}} = \hat{\mathbf{h}} \cdot \hat{\mathbf{t}}_{\text{ccw}} = -\text{score}_{\text{cw}}$$

- If $\text{score}_{\text{cw}} \ge 0$, select $\hat{\mathbf{t}}_{\text{chosen}} = \hat{\mathbf{t}}_{\text{cw}}$.
- Otherwise, select $\hat{\mathbf{t}}_{\text{chosen}} = \hat{\mathbf{t}}_{\text{ccw}}$.

### 2.3 Outward Cant & Target Heading
To ensure forward propulsion moves away from the collider:
$$\theta_{\text{tangent}} = \text{atan2}(t_{x}, t_{z})$$
$$\theta_{\text{target}} = \theta_{\text{tangent}} + \text{sign} \cdot 5^\circ \cdot \left(\frac{\pi}{180^\circ}\right)$$
where the $5^\circ$ bias angles the bow directly toward open sea.

### 2.4 Angular Slew Integration
Over a time step $\Delta t = 0.05\,\text{s}$ (20 Hz):
$$\Delta \theta = \text{NormalizeAngle}(\theta_{\text{target}} - \theta)$$
$$\theta_{t+1} = \theta_t + \text{clamp}\left(\Delta \theta, \; -\omega_{\text{slew}} \Delta t, \; \omega_{\text{slew}} \Delta t\right)$$
where $\omega_{\text{slew}} \approx 4.0\,\text{rad/s}$ (completing a full $90^\circ$ alignment in $< 0.25\,\text{s}$).

### 2.5 Dynamic Speed & Gliding Floor
Let $\alpha$ be the angle of incidence between incoming heading $\hat{\mathbf{h}}$ and inward shoreline normal $-\hat{\mathbf{n}}$:
$$\cos\alpha = -(\hat{\mathbf{h}} \cdot \hat{\mathbf{n}})$$

- Glancing impact ($\cos\alpha \le 0.3$): speed retention factor $\eta = 0.80$.
- Head-on impact ($\cos\alpha \ge 0.8$): speed retention factor $\eta = 0.50$.
- Linear interpolation for intermediate angles: $\eta = 0.80 - 0.30 \left(\frac{\cos\alpha - 0.3}{0.5}\right)$.

New speed:
$$v_{\text{new}} = \max\left(5.0\,\text{knots}, \; v_{\text{old}} \cdot \eta\right)$$

---

## 3. Implementation Steps

### Phase 1: Ship Entity & Collision State Updates (`server/internal/sim/`)
- [x] Add `collisionEscapeTimer float32` to `ShipEntity`:
  - Counts down the 0.5s steering lock.
  - When $> 0$, `ship.Rudder()` is treated as 0 in kinematics turning calculation.
- [x] Refactor `ResolveIslandCollision` in `server/internal/sim/collision.go`:
  - Calculate $\hat{\mathbf{n}}$, $\hat{\mathbf{t}}_{\text{cw}}$, $\hat{\mathbf{t}}_{\text{ccw}}$.
  - Select tangent based on incoming heading dot product.
  - Apply $5^\circ$ outward cant.
  - Rapidly slew heading towards target tangent angle.
  - Apply angle-based speed retention with $5.0\,\text{knot}$ floor.
  - Set `collisionEscapeTimer = 0.5`.

### Phase 2: Kinematics & Cooldown Stepping
- [x] Update `StepShipCooldowns` and `StepShipKinematics`:
  - Step `collisionEscapeTimer -= dt`.
  - Rudder locked to 0 when `collisionEscapeTimer > 0`.

### Phase 3: Automated Testing & Verification
- [x] Add tests in `server/internal/sim/collision_test.go`:
  - `TestIslandCollision_TangentialReorientation`: Verify ship approaching head-on reorients along tangent with 5° outward cant.
  - `TestIslandCollision_AngleSpeedRetention`: Verify glancing vs head-on speed retention and 5-knot floor.
  - `TestIslandCollision_SteeringLockCountdown`: Verify rudder input is ignored during 0.5s escape window.
  - `TestIslandCollision_FullEscapeSequence`: Verify a vessel sailing into an island cleanly escapes without getting stuck over successive ticks.
- [x] Run full test suites:
  - `cd server; go test -count=1 ./...`
  - `npm --prefix client test`

### Phase 4: Documentation & Final Verification
- [x] Update `docs/game_mechanics.md` §4.5 (Static Hazard & Island Collisions).
- [x] Commit under Conventional Commits.
