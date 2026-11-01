package physics

import (
	"math"

	"github.com/LCmaster/corsair-io/server/internal/sim/entity"
)

const (
	// SloopMaxSpeed is the top forward speed in knots/world units per second at Full Sails (notch 5).
	// Increased from 25.0 to 35.0 (+40%) for punchier sailing across the archipelago.
	SloopMaxSpeed float32 = 35.0
	// SloopBattleSpeed is the target forward speed in knots at Battle Sails (notch 3).
	SloopBattleSpeed float32 = 21.0
	// SloopAcceleration is forward acceleration rate (increased from 10.0 to 16.0 for responsive throttle).
	SloopAcceleration float32 = 16.0
	// SloopDragDecay is the deceleration rate when throttle is neutral.
	SloopDragDecay float32 = 4.0
	// SloopKeelDragDecay is the decay rate for lateral keel drift.
	SloopKeelDragDecay float32 = 8.0
	// SloopMaxTurnRate is the maximum angular velocity in radians per second at top speed.
	SloopMaxTurnRate float32 = 1.2
	// SloopMinTurnFloor is the minimum turn rate multiplier (40%) when stationary or under furled sails,
	// allowing vessels to pivot on the spot and unstuck from obstacles.
	SloopMinTurnFloor float32 = 0.40
	// SloopBattleTurnBonus is the turn rate multiplier when at Battle Sails (+35%).
	SloopBattleTurnBonus float32 = 1.35
)

// NormalizeAngle wraps an angle in radians to the range [-pi, pi].
func NormalizeAngle(angle float32) float32 {
	const twoPi = float32(2 * math.Pi)
	const pi = float32(math.Pi)

	a := float32(math.Mod(float64(angle), float64(twoPi)))
	if a > pi {
		a -= twoPi
	} else if a < -pi {
		a += twoPi
	}
	return a
}

// StepShipKinematics integrates ship speed, heading, and position over dt.
func StepShipKinematics(ship *entity.ShipEntity, dt float32) {
	// Record previous position for continuous swept collision detection
	ship.SetPrevPos(ship.X(), ship.Z())

	currentSpeed := ship.Speed()
	if currentSpeed < 0 {
		currentSpeed = 0
	}
	throttle := ship.Throttle()
	if throttle < 0 {
		throttle = 0
	} else if throttle > 5 {
		throttle = 5
	}
	rudder := ship.Rudder()
	if ship.CollisionEscapeTimer() > 0 {
		rudder = 0
	}

	maxSpeed := ship.MaxSpeed()
	if maxSpeed <= 0 {
		maxSpeed = SloopMaxSpeed
	}

	targetSpeed := (maxSpeed / 5.0) * float32(throttle)

	// Speed integration towards targetSpeed
	if currentSpeed < targetSpeed {
		currentSpeed += SloopAcceleration * dt
		if currentSpeed > targetSpeed {
			currentSpeed = targetSpeed
		}
	} else if currentSpeed > targetSpeed {
		rate := SloopDragDecay
		if throttle > 0 {
			rate = SloopAcceleration
		}
		currentSpeed -= rate * dt
		if currentSpeed < targetSpeed {
			currentSpeed = targetSpeed
		}
	}
	if currentSpeed < 0 {
		currentSpeed = 0
	}
	ship.SetSpeed(currentSpeed)

	// Speed-scaled turning rate with 40% floor for stationary/furled maneuverability
	// (Moored ships are anchored and locked against turning)
	turnRate := float32(0.0)
	if !ship.IsDocked() && rudder != 0 {
		speedRatio := currentSpeed / maxSpeed
		turnFactor := speedRatio
		if turnFactor < SloopMinTurnFloor {
			turnFactor = SloopMinTurnFloor
		}

		turnBonus := float32(1.0)
		if throttle == 3 {
			turnBonus = SloopBattleTurnBonus
		}

		turnRate = SloopMaxTurnRate * turnFactor * float32(rudder) * turnBonus
	}

	heading := NormalizeAngle(ship.Heading() + turnRate*dt)
	ship.SetHeading(heading)

	// Keel slip / lateral drift: sharp turns at speed produce outward lateral velocity
	lateralSpeed := ship.LateralSpeed()
	if currentSpeed > 0 && rudder != 0 {
		latImpulse := turnRate * currentSpeed * 0.50
		lateralSpeed -= latImpulse * dt
	}

	// Hydrodynamic keel drag decay (smooth exponential decay)
	lateralSpeed -= lateralSpeed * SloopKeelDragDecay * dt
	if math.Abs(float64(lateralSpeed)) < 0.001 {
		lateralSpeed = 0
	}
	ship.SetLateralSpeed(lateralSpeed)

	// Position integration: forward vector (sinH, cosH) + lateral normal (cosH, -sinH)
	sinH := float32(math.Sin(float64(heading)))
	cosH := float32(math.Cos(float64(heading)))

	newX := ship.X() + (sinH*currentSpeed+cosH*lateralSpeed)*dt
	newZ := ship.Z() + (cosH*currentSpeed-sinH*lateralSpeed)*dt
	ship.SetPos(newX, newZ)
}
