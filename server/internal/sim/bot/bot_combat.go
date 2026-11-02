package bot

import (
	"math"

	"github.com/LCmaster/corsair-io/server/internal/sim/entity"
)

const CannonMaxRange float32 = 75.0

// StepBotCombat executes tactical naval engagements or evasive maneuvers.
// Returns true if combat or evasive action took control of steering this frame.
func (bm *BotManager) stepBotCombat(ship *entity.ShipEntity, bot *botShipRecord, dt float32) bool {
	if bot.archetype == BotArchetypeTrader {
		// Small trader (Raft, etc.) flees when attacked
		if ship.CrewCount() < 6 {
			if ship.CombatLockoutSec() > 0 && ship.LastAttackerID() != 0 {
				if ent, ok := bm.host.GetEntity(ship.LastAttackerID()); ok && ent.Type() == entity.EntityShip {
					attackerShip := ent.(*entity.ShipEntity)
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
		// Heavily-crewed Trade Galleon (6 crew) stands ground and fights back if attacked
		if ship.CombatLockoutSec() <= 0 || ship.LastAttackerID() == 0 {
			return false
		}
	}

	combatTarget := bm.acquireCombatTarget(ship, bot)
	if combatTarget == nil {
		return false
	}

	dx := combatTarget.X() - ship.X()
	dz := combatTarget.Z() - ship.Z()
	dist := float32(math.Hypot(float64(dx), float64(dz)))
	aimYaw := float32(math.Atan2(float64(dx), float64(dz)))

	// Primary navigation steers ship relative to main combat target
	if dist > BotCombatCircleRadius+15.0 {
		bm.steerTowards(ship, combatTarget.X(), combatTarget.Z(), 4)
	} else {
		circleAngle := aimYaw + bot.circlingDir*(float32(math.Pi)*0.42)
		bm.steerAngle(ship, circleAngle, 3)
	}

	// Individual crew cannon firing: each ready crew member can target an adversary
	readyCount := ship.ReadyCrewCount()
	if readyCount > 0 {
		candidates := bm.findAdversariesInArc(ship, combatTarget)
		if len(candidates) > 0 {
			for i := 0; i < ship.CrewCount(); i++ {
				if !ship.IsCrewReady(i) {
					continue
				}
				// Distribute fire among available candidates
				target := candidates[i%len(candidates)]
				tdx := target.X() - ship.X()
				tdz := target.Z() - ship.Z()
				tdist := float32(math.Hypot(float64(tdx), float64(tdz)))
				tyaw := float32(math.Atan2(float64(tdx), float64(tdz)))

				_, err := bm.host.FireCrewCannon(ship, i, tyaw, tdist)
				if err == nil {
					bot.chaseTimer = 0
				}
			}
		}
	}

	return true
}

// findAdversariesInArc returns viable adversary ships within CannonMaxRange.
func (bm *BotManager) findAdversariesInArc(ship *entity.ShipEntity, primaryTarget *entity.ShipEntity) []*entity.ShipEntity {
	var results []*entity.ShipEntity

	// Always prioritize primaryTarget if in range
	if primaryTarget != nil {
		pdx := primaryTarget.X() - ship.X()
		pdz := primaryTarget.Z() - ship.Z()
		pdist := float32(math.Hypot(float64(pdx), float64(pdz)))
		if pdist <= CannonMaxRange {
			results = append(results, primaryTarget)
		}
	}

	// Query nearby ships within broadside range
	nearbyIDs := bm.host.Grid().QueryRadius(ship.X(), ship.Z(), CannonMaxRange)
	for _, id := range nearbyIDs {
		if id == ship.ID() || (primaryTarget != nil && id == primaryTarget.ID()) {
			continue
		}
		if ent, ok := bm.host.GetEntity(id); ok && ent.Type() == entity.EntityShip {
			other := ent.(*entity.ShipEntity)
			if other.IsDocked() || other.IsInvulnerable() || other.Health() == 0 {
				continue
			}
			odx := other.X() - ship.X()
			odz := other.Z() - ship.Z()
			odist := float32(math.Hypot(float64(odx), float64(odz)))
			if odist <= CannonMaxRange {
				results = append(results, other)
			}
		}
	}

	return results
}
