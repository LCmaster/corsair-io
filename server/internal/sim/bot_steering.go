package sim

import "math"

// steerTowards sets rudder and throttle to steer a ship toward target world coordinates (targetX, targetZ).
func (bm *BotManager) steerTowards(ship *ShipEntity, targetX, targetZ float32, throttle int8) {
	dx := targetX - ship.X()
	dz := targetZ - ship.Z()
	desiredHeading := float32(math.Atan2(float64(dx), float64(dz)))
	bm.steerAngle(ship, desiredHeading, throttle)
}

// steerAngle turns the ship toward a desired heading in radians.
func (bm *BotManager) steerAngle(ship *ShipEntity, desiredHeading float32, throttle int8) {
	angleDiff := NormalizeAngle(desiredHeading - ship.Heading())

	if angleDiff > 0.08 {
		ship.SetRudder(1)
	} else if angleDiff < -0.08 {
		ship.SetRudder(-1)
	} else {
		ship.SetRudder(0)
	}
	ship.SetThrottle(throttle)
}

