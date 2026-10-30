package sim

import (
	"errors"
	"math"

	"github.com/LCmaster/corsair-io/server/internal/protocol"
)

const (
	SidePort      uint8 = 1
	SideStarboard uint8 = 2

	// CannonMaxRange is the maximum broadside firing distance (units/meters).
	// Halved from 150m to 75m for tighter, high-intensity naval combat engagements.
	CannonMaxRange          float32 = 75.0
	CannonSpeed             float32 = 60.0
	CannonReloadCooldownSec float32 = 2.0
	CannonBaseDamage        uint16  = 10
	BroadsideArcHalfAngle   float32 = float32(50.0 * math.Pi / 180.0) // 50 degrees in radians
)

var (
	ErrCannonReloading = errors.New("cannons are currently reloading")
	ErrInvalidAimArc   = errors.New("aim direction is outside broadside firing arc")
	ErrCannonDocked    = errors.New("cannot fire cannons while moored in safe harbor")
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
	if ship.IsDocked() {
		return nil, ErrCannonDocked
	}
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
	ship.SetCombatLockout(CombatLockoutDurationSec)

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

// StepShipCooldowns decrements weapon and combat lockout timers.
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
	if ship.combatLockoutSec > 0 {
		ship.combatLockoutSec -= dt
		if ship.combatLockoutSec < 0 {
			ship.combatLockoutSec = 0
		}
	}
	if ship.collisionEscapeTimer > 0 {
		ship.collisionEscapeTimer -= dt
		if ship.collisionEscapeTimer < 0 {
			ship.collisionEscapeTimer = 0
		}
	}
	if ship.invulnerableSec > 0 {
		ship.invulnerableSec -= dt
		if ship.invulnerableSec < 0 {
			ship.invulnerableSec = 0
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
				// Safe Harbor & Spawn Protection: Moored ships or invulnerable ships cannot take damage
				if targetShip.IsDocked() || targetShip.IsInvulnerable() {
					world.RemoveEntity(p.ID())
					hit = true
					break
				}

				// Combat lockout: set 10s lockout on victim and attacker
				targetShip.SetCombatLockout(CombatLockoutDurationSec)
				if sourceEntity, ok := world.GetEntity(p.SourceID()); ok {
					if sourceShip, ok := sourceEntity.(*ShipEntity); ok {
						sourceShip.SetCombatLockout(CombatLockoutDurationSec)
					}
				}

				// Hit confirmed: apply base damage and record combat event
				targetShip.SetLastAttackerID(p.SourceID())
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
					world.RecordDeadShip(targetShip.ID(), targetShip.X(), targetShip.Z(), targetShip.Heading(), targetShip.MaxHealth())
					bounty := targetShip.Gold()
					if bounty < 50 {
						bounty = 50
					}
					SpawnShipwreckCrates(world, targetShip.X(), targetShip.Z(), bounty, targetShip.Wood())
					targetShip.ClearCargo()
					targetShip.SubGold(targetShip.Gold())
					targetShip.SubWood(targetShip.Wood())
					// Note: targetShip.BankGold() is strictly preserved in vault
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
