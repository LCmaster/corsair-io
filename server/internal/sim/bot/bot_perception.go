package bot

import (
	"math"

	"github.com/LCmaster/corsair-io/server/internal/sim/entity"
)

// scanNearbyCrate finds the closest floating flotsam crate within 70m salvage hook range.
func (bm *BotManager) scanNearbyCrate(ship *entity.ShipEntity) uint32 {
	var nearestCrateID uint32
	var minCrateDist float32 = 70.0

	nearbyIDs := bm.host.Grid().QueryRadius(ship.X(), ship.Z(), 70.0)
	for _, id := range nearbyIDs {
		if ent, ok := bm.host.GetEntity(id); ok && ent.Type() == entity.EntityCrate {
			cdx := ent.X() - ship.X()
			cdz := ent.Z() - ship.Z()
			d := float32(math.Hypot(float64(cdx), float64(cdz)))
			if d < minCrateDist {
				minCrateDist = d
				nearestCrateID = id
			}
		}
	}
	return nearestCrateID
}

// shouldDeAggro determines if a bot should break pursuit due to distance or timeout.
func (bm *BotManager) shouldDeAggro(ship *entity.ShipEntity, bot *botShipRecord, dt float32) bool {
	if bot.combatTargetID == 0 {
		return false
	}

	targetEnt, exists := bm.host.GetEntity(bot.combatTargetID)
	if !exists || targetEnt.Type() != entity.EntityShip {
		return true
	}

	targetShip := targetEnt.(*entity.ShipEntity)
	if targetShip.IsDocked() || targetShip.IsInvulnerable() || targetShip.Health() == 0 {
		return true
	}

	dx := targetShip.X() - ship.X()
	dz := targetShip.Z() - ship.Z()
	dist := float32(math.Hypot(float64(dx), float64(dz)))

	// De-aggro condition 1: target opened distance beyond leash range (175m)
	if dist > BotDeAggroDistance {
		return true
	}

	// De-aggro condition 2: continuous chase without landing a hit exceeded max duration (8.0s)
	bot.chaseTimer += dt
	return bot.chaseTimer > BotMaxChaseDurationSec
}

// acquireCombatTarget finds the best viable target based on recent attackers or perception range.
func (bm *BotManager) acquireCombatTarget(ship *entity.ShipEntity, bot *botShipRecord) *entity.ShipEntity {
	// 1. If retaliating against recent attacker
	if bot.combatTargetID == 0 && ship.CombatLockoutSec() > 0 && ship.LastAttackerID() != 0 {
		if ent, ok := bm.host.GetEntity(ship.LastAttackerID()); ok && ent.Type() == entity.EntityShip {
			attacker := ent.(*entity.ShipEntity)
			if !attacker.IsDocked() && !attacker.IsInvulnerable() && attacker.Health() > 0 {
				dx := attacker.X() - ship.X()
				dz := attacker.Z() - ship.Z()
				dist := float32(math.Hypot(float64(dx), float64(dz)))
				if dist <= BotDeAggroDistance {
					bot.combatTargetID = attacker.ID()
					bot.chaseTimer = 0
					return attacker
				}
			}
		}
	}

	// 2. Scan within archetype's aggro radius
	if bot.combatTargetID == 0 {
		aggroRange := BotPatrolAggroRange
		if bot.archetype == BotArchetypeCorsair {
			aggroRange = BotCombatAggroRange
		}

		var minCombatDist float32 = aggroRange
		var combatTarget *entity.ShipEntity

		for _, id := range bm.host.Grid().QueryRadius(ship.X(), ship.Z(), aggroRange) {
			if id == ship.ID() {
				continue
			}
			if ent, ok := bm.host.GetEntity(id); ok && ent.Type() == entity.EntityShip {
				other := ent.(*entity.ShipEntity)
				if other.IsDocked() || other.IsInvulnerable() || other.Health() == 0 {
					continue
				}
				dx := other.X() - ship.X()
				dz := other.Z() - ship.Z()
				d := float32(math.Hypot(float64(dx), float64(dz)))
				if d < minCombatDist {
					minCombatDist = d
					combatTarget = other
				}
			}
		}

		if combatTarget != nil {
			bot.combatTargetID = combatTarget.ID()
			bot.chaseTimer = 0
			return combatTarget
		}
	} else {
		if ent, ok := bm.host.GetEntity(bot.combatTargetID); ok && ent.Type() == entity.EntityShip {
			return ent.(*entity.ShipEntity)
		}
	}

	return nil
}

