# Implementation Roadmap: Stationary & Furled-Sail Ship Turning

## 1. Executive Summary & Problem Context

In naval arcade simulations, vessels frequently graze static obstacles (island beaches, reefs, shallow sandbars, or world borders). When a ship's forward speed drops to zero and sails are furled (`throttle = 0`), the existing kinematics formula calculates angular turn rate proportionally to forward speed:

$$\text{turnRate} = \text{SloopMaxTurnRate} \times \left(\frac{\text{speed}}{\text{SloopMaxSpeed}}\right) \times \text{rudder}$$

Consequently, at $\text{speed} = 0$, $\text{turnRate} = 0$. Captains cannot turn their vessel while at rest. Attempting to escape by raising sails accelerates the ship directly into the obstacle, causing permanent beaching or nose-lock against terrain.

This roadmap outlines the implementation of a **40% Turn Rate Floor ($0.48\,\text{rad/s} \approx 27.5^\circ/\text{s}$)** that enables vessels to pivot on the spot when stationary or under furled sails, while preserving moored safe harbor lockouts and pure yaw pivots.

---

## 2. Mathematical Formulation & Kinematics Specification

### 2.1 Speed Ratio with Turn Rate Floor
Currently, turning responsiveness depends strictly on linear forward motion:

$$\text{speedRatio} = \frac{v}{v_{\text{max}}}$$

We define the stationary turn floor constant:
$$S_{\text{floor}} = 0.40$$

The effective turning factor $f_{\text{turn}}$ is:
$$f_{\text{turn}} = \max\left(S_{\text{floor}}, \frac{v}{v_{\text{max}}}\right)$$

Thus:
- At $\text{speed} = 0\,\text{knots}$: $f_{\text{turn}} = 0.40 \implies \text{turnRate} = 1.20 \times 0.40 \times \text{rudder} = \pm 0.48\,\text{rad/s}$ ($\sim 27.5^\circ/\text{s}$). A $180^\circ$ escape spin takes $\approx 6.5\,\text{seconds}$.
- At top speed ($25\,\text{knots}$): $f_{\text{turn}} = 1.00 \implies \text{turnRate} = \pm 1.20\,\text{rad/s}$ ($\sim 68.75^\circ/\text{s}$).
- At Battle Sails (`notch 3`, $15\,\text{knots}$): $f_{\text{turn}} = 0.60$, with $+35\%$ battle sail bonus:
  $$\text{turnRate} = 1.20 \times 0.60 \times 1.35 \times \text{rudder} = \pm 0.972\,\text{rad/s}$$

```mermaid
xychart-beta
    title "Turn Rate vs Forward Speed"
    x-axis "Speed (knots)" [0, 5, 10, 15, 20, 25]
    y-axis "Turn Rate (rad/s)" 0.0 --> 1.4
    line [0.48, 0.48, 0.48, 0.72, 0.96, 1.20]
```

### 2.2 Moored Safe Harbor Lock
When a vessel is officially moored in safe harbor:
```go
if ship.IsDocked() {
    rudder = 0
    turnRate = 0
}
```
Moored vessels remain stationary with anchor down. As soon as the captain casts off (`KeyE` or hoisting sails), helm turning unlocks immediately.

### 2.3 Keel Slip & Lateral Drift Suppression
At speed, rudder deflection produces centrifugal keel slip:
$$\Delta v_{\text{lateral}} = -(\text{turnRate} \cdot v \cdot 0.50) \cdot \Delta t$$
Because $v = 0$ at standstill, $\Delta v_{\text{lateral}} = 0$. The vessel undergoes a pure yaw rotation around its vertical axis with zero sideways sliding and zero roll heel.

### 2.4 Obstacle Contact Interaction
When a stationary vessel pivots against an island shoreline collider or world limit boundary:
1. `StepShipKinematics` updates heading $\theta \leftarrow \theta + \text{turnRate} \cdot \Delta t$.
2. `ResolveIslandCollision` and `ClampWorldBounds` check contact geometry:
   - Position is firmly projected to $R_{\text{collision}} + R_{\text{ship}}$.
   - Normal velocity is cancelled ($v_n = 0$).
   - Lateral speed is cleared to eliminate barrier stickiness.
3. The captain can freely swing the vessel bow away from the barrier, point toward open waters, and hoist sails to accelerate cleanly into the sea.

---

## 3. Fine-Grained Phase Breakdown

```mermaid
flowchart TD
    A[Phase 1: Kinematics Engine Update] --> B[Phase 2: Moored State Enforcement]
    B --> C[Phase 3: Automated Unit & Integration Tests]
    C --> D[Phase 4: Documentation & Final Verification]
```

### Phase 1: Kinematics Engine Update (Track K)
- [x] Define `SloopMinTurnFloor = float32(0.40)` in `server/internal/sim/kinematics.go`.
- [x] Refactor angular rate calculation in `StepShipKinematics(ship *ShipEntity, dt float32)`:
  - If `ship.IsDocked()`, skip turning (`turnRate = 0`).
  - Calculate `speedRatio = currentSpeed / SloopMaxSpeed`.
  - Calculate `effectiveTurnFactor = max(SloopMinTurnFloor, speedRatio)`.
  - Apply `turnRate = SloopMaxTurnRate * effectiveTurnFactor * float32(rudder) * turnBonus`.
  - Integrate new heading with angle normalization: `NormalizeAngle(heading + turnRate*dt)`.
- [x] Verify `LateralSpeed` integration remains zero when `currentSpeed == 0`.

### Phase 2: Moored State Enforcement & Undocking Transition (Track M)
- [x] Verify `StepDocking` in `server/internal/sim/dock.go`:
  - Ensure `ship.SetRudder(0)` and heading immutability while `isDocked == true`.
- [x] Verify `ToggleDock` (cast off):
  - Casting off re-enables immediate rudder input at zero speed before sails catch wind.

### Phase 3: Automated Unit & Physics Testing (Track T)
- [x] Add unit tests in `server/internal/sim/kinematics_test.go`:
  - `TestKinematics_StationaryTurning_TurnFloor`: verifies ship at $\text{speed} = 0$, $\text{throttle} = 0$, $\text{rudder} = 1$ turns at exactly $0.48\,\text{rad/s}$.
  - `TestKinematics_StationaryTurning_NoLateralDrift`: asserts $\text{LateralSpeed} = 0$ during stationary turn.
  - `TestKinematics_MooredShip_NoTurning`: asserts docked ship cannot turn while moored.
  - `TestKinematics_SpeedScaledTurning_Continuity`: asserts smooth ramp from $0.48\,\text{rad/s}$ upward once $\text{speed} > 10\,\text{knots}$ ($40\%$ of max speed).
- [x] Add collision unstuck test in `server/internal/sim/collision_test.go`:
  - `TestCollision_StationaryTurn_UnstuckFromBeach`: asserts ship grounded against island shoreline can pivot bow $180^\circ$ toward open water and sail away.
  - `TestCollision_StationaryTurn_UnstuckFromWorldLimit`: asserts ship pressed against world boundary can pivot and escape.

### Phase 4: Documentation & Final Verification (Track D)
- [x] Update `docs/game_mechanics.md`:
  - Section 1.2 (*Helm & Rudder Steering*): document the 40% stationary turn floor ($0.48\,\text{rad/s}$).
  - Section 4.3 (*Static Hazard & Island Collisions*): document uninhibited stationary pivot and obstacle unstuck recovery.
- [x] Save permanent copy of roadmap to `docs/roadmap_stationary_turning.md`.
- [x] Run full test suites:
  - Server: `cd server; go test -count=1 ./...`
  - Client: `npm --prefix client test`
  - Client check: `npm --prefix client run check`
- [x] Git commit under Conventional Commits:
  `feat(physics): enable 40% turn rate floor for stationary and furled-sail vessels`

---

## 4. Risks & Mitigations

| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| **Spin-to-Win Cannon Aiming at Standstill** | Players might drop sails and spin rapidly to aim cannons without sailing. | Turn rate at 0 speed is capped at $0.48\,\text{rad/s}$ ($27^\circ/\text{s}$), which is significantly slower than moving combat turn rate ($1.62\,\text{rad/s}$). An active sailing ship easily circles and outmaneuvers a stationary vessel. |
| **Clipping while rotating against shore** | Bow/stern could poke into the island during rotation. | Island collision boundary is placed halfway to the dock ring ($100\,\text{m}+$ water buffer from 3D terrain), giving ample clearance for the 12m ship length during full rotations. |
| **Network Desync / Snapshot Jitter** | Client prediction vs server heading. | Server remains 100% authoritative over heading; snapshots broadcast heading at 20 Hz, smoothly interpolated by client Hermite/Spherical lerp. |

---

## 5. Review & Approval

Please review this roadmap. Upon your approval, we will proceed immediately with Phase 1 through Phase 4.

