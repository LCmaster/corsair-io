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
	CannonReloadCooldownSec float32 = 2.0
	CannonBaseDamage        uint16  = 10
	BroadsideArcHalfAngle   float32 = float32(50.0 * math.Pi / 180.0) // 50 degrees in radians
)

var (
	ErrCannonReloading = errors.New("cannons are currently reloading")
	ErrInvalidAimArc   = errors.New("aim direction is outside broadside firing arc")
)

// ValidateBroadsideShot checks if aimYaw falls within the 360-degree firing arc
// and determines whether the shot originates towards port or starboard.
func ValidateBroadsideShot(shipHeading, aimYaw float32) (bool, uint8) {
	rel := NormalizeAngle(aimYaw - shipHeading)
	if rel >= 0 {
		return true, SideStarboard
	}
	return true, SidePort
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
		isLanding := false
		if newFlight <= 0 {
			isLanding = true
			p.SetPos(p.TargetX(), p.TargetZ())
			p.SetFlightTimeSec(0)
		} else {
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

		// Check collision with enemy ships
		hit := false
		for _, targetShip := range world.Ships() {
			if targetShip.ID() == p.SourceID() {
				continue
			}
			tsdx := targetShip.X() - p.X()
			tsdz := targetShip.Z() - p.Z()
			hitRadius := targetShip.Radius()
			if tsdx*tsdx+tsdz*tsdz <= hitRadius*hitRadius {
				// Hit confirmed: apply base damage and record combat event
				sunk := targetShip.ApplyDamage(CannonBaseDamage)
				world.RecordEvent(protocol.MsgCombatEventPayload{
					EventType: protocol.CombatEventCannonHit,
					SourceId:  p.SourceID(),
					TargetId:  targetShip.ID(),
					X:         targetShip.X(),
					Z:         targetShip.Z(),
					Gold:      0,
					Wood:      0,
				})

				if sunk {
					world.RecordEvent(protocol.MsgCombatEventPayload{
						EventType: protocol.CombatEventShipSunk,
						SourceId:  p.SourceID(),
						TargetId:  targetShip.ID(),
						X:         targetShip.X(),
						Z:         targetShip.Z(),
						Gold:      targetShip.Gold(),
						Wood:      targetShip.Wood(),
					})
					bounty := targetShip.Gold()
					if bounty < 50 {
						bounty = 50
					}
					SpawnCrate(world, targetShip.X(), targetShip.Z(), bounty, targetShip.Wood())
					world.RemoveEntity(targetShip.ID())
				}

				world.RemoveEntity(p.ID())
				hit = true
				break
			}
		}
		if hit {
			continue
		}

		if isLanding {
			world.RemoveEntity(p.ID())
		}
	}
}
