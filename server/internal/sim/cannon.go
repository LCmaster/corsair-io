package sim

import (
	"errors"
	"math"

	"github.com/LCmaster/corsair-io/server/internal/protocol"
)

const (
	SidePort      uint8 = 1
	SideStarboard uint8 = 2

	CannonMaxRange          float32 = 150.0
	CannonSpeed             float32 = 60.0
	CannonReloadCooldownSec float32 = 3.0
	BroadsideArcHalfAngle   float32 = float32(50.0 * math.Pi / 180.0) // 50 degrees in radians
)

var (
	ErrCannonReloading = errors.New("cannons are currently reloading")
	ErrInvalidAimArc   = errors.New("aim direction is outside broadside firing arc")
)

// ValidateBroadsideShot checks if aimYaw falls within +/- 50 deg of port or starboard beam.
func ValidateBroadsideShot(shipHeading, aimYaw float32) (bool, uint8) {
	const halfPi = float32(math.Pi / 2.0)

	portBeam := NormalizeAngle(shipHeading - halfPi)
	stbdBeam := NormalizeAngle(shipHeading + halfPi)

	diffPort := float32(math.Abs(float64(NormalizeAngle(aimYaw - portBeam))))
	diffStbd := float32(math.Abs(float64(NormalizeAngle(aimYaw - stbdBeam))))

	if diffStbd <= BroadsideArcHalfAngle {
		return true, SideStarboard
	}
	if diffPort <= BroadsideArcHalfAngle {
		return true, SidePort
	}
	return false, 0
}

// FireBroadside spawns a cannonball projectile if the shot is valid and ship is off cooldown.
func FireBroadside(world *World, ship *ShipEntity, aimYaw, aimPitchDist float32) (*ProjectileEntity, error) {
	if ship.ReloadCooldownSec() > 0 {
		return nil, ErrCannonReloading
	}

	valid, _ := ValidateBroadsideShot(ship.Heading(), aimYaw)
	if !valid {
		return nil, ErrInvalidAimArc
	}

	dist := aimPitchDist
	if dist > CannonMaxRange {
		dist = CannonMaxRange
	}
	if dist < 5.0 {
		dist = 5.0
	}

	sinYaw := float32(math.Sin(float64(aimYaw)))
	cosYaw := float32(math.Cos(float64(aimYaw)))

	targetX := ship.X() + sinYaw*dist
	targetZ := ship.Z() + cosYaw*dist
	flightTime := dist / CannonSpeed

	proj := NewProjectileEntity(
		world.AllocID(),
		ship.ID(),
		ship.X(),
		ship.Z(),
		targetX,
		targetZ,
		CannonSpeed,
		flightTime,
	)

	world.AddEntity(proj)
	ship.SetReloadCooldownSec(CannonReloadCooldownSec)

	world.RecordEvent(protocol.MsgCombatEventPayload{
		EventType: protocol.CombatEventCannonFire,
		SourceId:  ship.ID(),
		TargetId:  0,
		X:         ship.X(),
		Z:         ship.Z(),
		Gold:      0,
		Wood:      0,
	})

	return proj, nil
}

// StepShipCooldowns decrements weapon cooldown timers.
func StepShipCooldowns(ship *ShipEntity, dt float32) {
	if ship.reloadCooldownSec > 0 {
		ship.reloadCooldownSec -= dt
		if ship.reloadCooldownSec < 0 {
			ship.reloadCooldownSec = 0
		}
	}
	if ship.hookCooldownSec > 0 {
		ship.hookCooldownSec -= dt
		if ship.hookCooldownSec < 0 {
			ship.hookCooldownSec = 0
		}
	}
}

// StepProjectiles advances active cannonballs along their trajectories and despawns them upon landing.
func StepProjectiles(world *World, dt float32) {
	for _, p := range world.Projectiles() {
		newFlight := p.FlightTimeSec() - dt
		if newFlight <= 0 {
			world.RemoveEntity(p.ID())
			continue
		}

		p.SetFlightTimeSec(newFlight)

		dx := p.TargetX() - p.X()
		dz := p.TargetZ() - p.Z()
		distRem := float32(math.Sqrt(float64(dx*dx + dz*dz)))

		stepDist := p.Speed() * dt
		if stepDist >= distRem {
			p.SetPos(p.TargetX(), p.TargetZ())
		} else {
			dirX := dx / distRem
			dirZ := dz / distRem
			p.SetPos(p.X()+dirX*stepDist, p.Z()+dirZ*stepDist)
		}
	}
}
