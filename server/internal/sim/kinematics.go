package sim

import (
	"math"
)

const (
	// SloopMaxSpeed is the top forward speed in knots/world units per second.
	SloopMaxSpeed float32 = 25.0
	// SloopReverseRatio is the reverse speed limit fraction (25%).
	SloopReverseRatio float32 = 0.25
	// SloopAcceleration is forward/reverse acceleration rate.
	SloopAcceleration float32 = 10.0
	// SloopDragDecay is the deceleration rate when throttle is neutral.
	SloopDragDecay float32 = 4.0
	// SloopMaxTurnRate is the maximum angular velocity in radians per second at top speed.
	SloopMaxTurnRate float32 = 1.2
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
func StepShipKinematics(ship *ShipEntity, dt float32) {
	currentSpeed := ship.Speed()
	throttle := ship.Throttle()
	rudder := ship.Rudder()

	var targetSpeed float32
	if throttle > 0 {
		targetSpeed = SloopMaxSpeed
	} else if throttle < 0 {
		targetSpeed = -SloopMaxSpeed * SloopReverseRatio
	} else {
		targetSpeed = 0.0
	}

	// Speed integration towards targetSpeed
	if currentSpeed < targetSpeed {
		currentSpeed += SloopAcceleration * dt
		if currentSpeed > targetSpeed {
			currentSpeed = targetSpeed
		}
	} else if currentSpeed > targetSpeed {
		rate := SloopDragDecay
		if throttle != 0 {
			rate = SloopAcceleration
		}
		currentSpeed -= rate * dt
		if currentSpeed < targetSpeed {
			currentSpeed = targetSpeed
		}
	}
	ship.SetSpeed(currentSpeed)

	// Speed-scaled turning rate (stationary ships cannot turn)
	speedRatio := currentSpeed / SloopMaxSpeed
	turnRate := SloopMaxTurnRate * speedRatio * float32(rudder)

	heading := NormalizeAngle(ship.Heading() + turnRate*dt)
	ship.SetHeading(heading)

	// Position integration: heading 0 points along +Z, +pi/2 along +X
	sinH := float32(math.Sin(float64(heading)))
	cosH := float32(math.Cos(float64(heading)))

	newX := ship.X() + sinH*currentSpeed*dt
	newZ := ship.Z() + cosH*currentSpeed*dt
	ship.SetPos(newX, newZ)
}
