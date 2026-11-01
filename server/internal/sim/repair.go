package sim

import (
	"errors"

	"github.com/LCmaster/corsair-io/server/internal/protocol"
	"github.com/LCmaster/corsair-io/server/internal/sim/entity"
)

const (
	// RepairCooldownDurationSec is the pacing cooldown between field repairs.
	RepairCooldownDurationSec float32 = 1.0
	// RepairHPPerWood is the amount of hull health restored per wood plank consumed.
	RepairHPPerWood uint16 = 10
)

var (
	ErrRepairOnCooldown = errors.New("field repair is on cooldown")
	ErrRepairFullHealth = errors.New("ship hull integrity is already at maximum")
	ErrRepairNoWood     = errors.New("insufficient wood to repair ship")
	ErrRepairShipSunk   = errors.New("cannot repair a sunken ship")
)

// RepairShip attempts to repair the ship in the field using 1 wood plank, restoring 10 HP.
func RepairShip(world *World, ship *entity.ShipEntity) (bool, error) {
	if ship == nil {
		return false, errors.New("ship cannot be nil")
	}
	if ship.Health() == 0 {
		return false, ErrRepairShipSunk
	}
	if ship.RepairCooldownSec() > 0 {
		return false, ErrRepairOnCooldown
	}
	if ship.Health() >= ship.MaxHealth() {
		return false, ErrRepairFullHealth
	}
	if ship.Wood() == 0 {
		return false, ErrRepairNoWood
	}

	if !ship.SubWood(1) {
		return false, ErrRepairNoWood
	}

	heal := RepairHPPerWood
	if ship.Health()+heal > ship.MaxHealth() {
		ship.SetHealth(ship.MaxHealth())
	} else {
		ship.SetHealth(ship.Health() + heal)
	}
	ship.SetRepairCooldownSec(RepairCooldownDurationSec)

	if world != nil {
		world.RecordEvent(protocol.MsgCombatEventPayload{
			EventType: protocol.CombatEventRepairTick,
			SourceId:  ship.ID(),
			TargetId:  ship.ID(),
			X:         ship.X(),
			Z:         ship.Z(),
			Gold:      0,
			Wood:      1,
		})
	}

	return true, nil
}

