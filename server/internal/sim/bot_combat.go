package sim

import (
	"math"
)

// StepBotCombat executes tactical naval engagements or evasive maneuvers.
// Returns true if combat or evasive action took control of steering this frame.
func (bm *BotManager) stepBotCombat(ship *ShipEntity, bot *botShipRecord, dt float32) bool {
	if bot.archetype == BotArchetypeTrader {
		// Trader flee logic if attacked
		if ship.CombatLockoutSec() > 0 && ship.LastAttackerID() != 0 {
			if ent, ok := bm.mgr.world.GetEntity(ship.LastAttackerID()); ok && ent.Type() == EntityShip {
				attackerShip := ent.(*ShipEntity)
				if !attackerShip.IsDocked() && attackerShip.Health() > 0 {
					dx := ship.X() - attackerShip.X()
					dz := ship.Z() - attackerShip.Z()
					dist := float32(math.Hypot(float64(dx), float64(dz)))
					if dist < BotDeAggroDistance {
						escapeAngle := float32(math.Atan2(float64(dx), float64(dz)))
						bm.steerAngle(ship, escapeAngle, 4)
						return true
					}
				}
			}
		}
		return false
	}

	combatTarget := bm.acquireCombatTarget(ship, bot)
	if combatTarget == nil {
		return false
	}

	dx := combatTarget.X() - ship.X()
	dz := combatTarget.Z() - ship.Z()
	dist := float32(math.Hypot(float64(dx), float64(dz)))
	aimYaw := float32(math.Atan2(float64(dx), float64(dz)))

	if dist > BotCombatCircleRadius+15.0 {
		bm.steerTowards(ship, combatTarget.X(), combatTarget.Z(), 4)
	} else {
		circleAngle := aimYaw + bot.circlingDir*(float32(math.Pi)*0.42)
		bm.steerAngle(ship, circleAngle, 3)
	}

	if dist <= CannonMaxRange && ship.ReloadCooldownSec() <= 0 {
		valid, _ := ValidateBroadsideShot(ship.Heading(), aimYaw)
		if valid {
			_, _ = FireBroadside(bm.mgr.world, ship, aimYaw, dist)
			bot.chaseTimer = 0
		}
	}
	return true
}
