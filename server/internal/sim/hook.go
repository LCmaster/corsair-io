package sim

import (
	"github.com/LCmaster/corsair-io/server/internal/sim/entity"
	"errors"
	"math"
	"sort"

	"github.com/LCmaster/corsair-io/server/internal/protocol"
)

const (
	// HookMaxRange is the maximum salvage grappling hook throw distance (doubled to 70m).
	HookMaxRange float32 = 70.0
	// HookReelDurationSec is the time taken to reel in a hooked crate (rapid slide).
	HookReelDurationSec float32 = 0.3
	// HookCooldownDurationSec is the cooldown after reeling or on a miss.
	HookCooldownDurationSec float32 = 2.0
)

var (
	ErrHookOnCooldown     = errors.New("grappling hook on cooldown")
	ErrHookAlreadyReeling = errors.New("grappling hook is currently reeling")
	ErrHookTargetNotFound = errors.New("target crate not found")
	ErrHookOutOfRange     = errors.New("target crate is out of grappling hook range")
	ErrHookDocked         = errors.New("cannot launch grappling hook while moored in safe harbor")
)

// LaunchHook initiates a grapple throw toward a target crate.
func LaunchHook(world *World, ship *entity.ShipEntity, targetCrateID uint32) error {
	if ship.IsDocked() {
		return ErrHookDocked
	}
	if ship.HookState() == entity.HookStateCooldown || ship.HookCooldownSec() > 0 {
		return ErrHookOnCooldown
	}
	if ship.HookState() == entity.HookStateReeling {
		return ErrHookAlreadyReeling
	}

	targetEnt, ok := world.GetEntity(targetCrateID)
	if !ok || targetEnt.Type() != entity.EntityCrate {
		return ErrHookTargetNotFound
	}

	dx := targetEnt.X() - ship.X()
	dz := targetEnt.Z() - ship.Z()
	dist := float32(math.Sqrt(float64(dx*dx + dz*dz)))

	if dist > HookMaxRange {
		return ErrHookOutOfRange
	}

	ship.SetHookState(entity.HookStateReeling)
	ship.SetReelingCrateID(targetCrateID)
	ship.SetReelTimerSec(HookReelDurationSec)

	return nil
}

// ResolveHookContention breaks ties deterministically when multiple ships hook the same crate in one tick.
func ResolveHookContention(world *World, ships []*entity.ShipEntity) {
	// Group reeling ships by crate ID
	cratesToShips := make(map[uint32][]*entity.ShipEntity)
	for _, s := range ships {
		if s.HookState() == entity.HookStateReeling && s.ReelingCrateID() != 0 {
			cratesToShips[s.ReelingCrateID()] = append(cratesToShips[s.ReelingCrateID()], s)
		}
	}

	for _, contenders := range cratesToShips {
		if len(contenders) <= 1 {
			continue
		}

		// Sort contenders deterministically by entity ID ascending
		sort.Slice(contenders, func(i, j int) bool {
			return contenders[i].ID() < contenders[j].ID()
		})

		// Winner is contenders[0]; losers are reset to Idle
		for i := 1; i < len(contenders); i++ {
			loser := contenders[i]
			loser.SetHookState(entity.HookStateIdle)
			loser.SetReelingCrateID(0)
			loser.SetReelTimerSec(0)
		}
	}
}

// StepHooks advances grappling hook reels, awards loot, and manages cooldown timers.
func StepHooks(world *World, dt float32) {
	for _, ship := range world.Ships() {
		if ship.HookState() == entity.HookStateReeling {
			crateID := ship.ReelingCrateID()
			crateEnt, ok := world.GetEntity(crateID)
			if !ok || crateEnt.Type() != entity.EntityCrate {
				// Crate despawned or destroyed mid-reel
				ship.SetHookState(entity.HookStateIdle)
				ship.SetReelingCrateID(0)
				ship.SetReelTimerSec(0)
				continue
			}

			newTimer := ship.ReelTimerSec() - dt
			if newTimer <= 0 {
				// Reel complete -> award loot and consume crate
				crate := crateEnt.(*entity.CrateEntity)
				ship.AddGold(crate.Gold())
				ship.AddWood(crate.Wood())

				world.RecordEvent(protocol.MsgCombatEventPayload{
					EventType: protocol.CombatEventCrateCollected,
					SourceId:  ship.ID(),
					TargetId:  crate.ID(),
					X:         crate.X(),
					Z:         crate.Z(),
					Gold:      crate.Gold(),
					Wood:      crate.Wood(),
				})

				world.RemoveEntity(crate.ID())

				// Cancel any other ships that were reeling this same crate
				for _, other := range world.Ships() {
					if other.ID() != ship.ID() && other.ReelingCrateID() == crate.ID() {
						other.SetHookState(entity.HookStateIdle)
						other.SetReelingCrateID(0)
						other.SetReelTimerSec(0)
					}
				}

				ship.SetHookState(entity.HookStateCooldown)
				ship.SetHookCooldownSec(HookCooldownDurationSec)
				ship.SetReelingCrateID(0)
				ship.SetReelTimerSec(0)
			} else {
				ship.SetReelTimerSec(newTimer)
			}
		} else if ship.HookState() == entity.HookStateCooldown {
			newCool := ship.HookCooldownSec() - dt
			if newCool <= 0 {
				ship.SetHookState(entity.HookStateIdle)
				ship.SetHookCooldownSec(0)
			} else {
				ship.SetHookCooldownSec(newCool)
			}
		}
	}
}
