package sim_test

import (
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/protocol"
	"github.com/LCmaster/corsair-io/server/internal/sim"
	"github.com/LCmaster/corsair-io/server/internal/sim/entity"
)

func TestRepairShip_Success(t *testing.T) {
	world := sim.NewWorld(2000)
	ship := entity.NewShipEntity(world.AllocID(), "Fixer", 100, 100)
	world.AddEntity(ship)

	ship.SetHealth(50)
	ship.AddWood(5)

	ok, err := sim.RepairShip(world, ship)
	if !ok || err != nil {
		t.Fatalf("expected repair success, got ok=%v, err=%v", ok, err)
	}

	if ship.Health() != 60 {
		t.Fatalf("expected health 60, got %d", ship.Health())
	}
	if ship.Wood() != 4 {
		t.Fatalf("expected wood 4, got %d", ship.Wood())
	}
	if ship.RepairCooldownSec() <= 0 {
		t.Fatalf("expected repair cooldown > 0, got %f", ship.RepairCooldownSec())
	}

	// Verify combat event emitted
	events := world.DrainEvents()
	if len(events) != 1 {
		t.Fatalf("expected 1 combat event, got %d", len(events))
	}
	ev := events[0]
	if ev.EventType != protocol.CombatEventRepairTick {
		t.Fatalf("expected CombatEventRepairTick (%d), got %d", protocol.CombatEventRepairTick, ev.EventType)
	}
	if ev.SourceId != ship.ID() || ev.TargetId != ship.ID() {
		t.Fatalf("expected event source/target %d, got %d / %d", ship.ID(), ev.SourceId, ev.TargetId)
	}
	if ev.Wood != 1 {
		t.Fatalf("expected 1 wood consumed in event payload, got %d", ev.Wood)
	}
}

func TestRepairShip_EnforcesCooldown(t *testing.T) {
	world := sim.NewWorld(2000)
	ship := entity.NewShipEntity(world.AllocID(), "Fixer", 100, 100)
	world.AddEntity(ship)

	ship.SetHealth(50)
	ship.AddWood(5)

	// First repair succeeds
	ok, err := sim.RepairShip(world, ship)
	if !ok || err != nil {
		t.Fatalf("first repair failed: %v", err)
	}

	// Immediate second repair rejected due to cooldown
	ok2, err2 := sim.RepairShip(world, ship)
	if ok2 || err2 != sim.ErrRepairOnCooldown {
		t.Fatalf("expected ErrRepairOnCooldown, got ok=%v, err=%v", ok2, err2)
	}
	if ship.Health() != 60 || ship.Wood() != 4 {
		t.Fatalf("expected state unchanged after rejected repair: hp=%d, wood=%d", ship.Health(), ship.Wood())
	}

	// Step cooldown to completion
	ship.StepCooldowns(sim.RepairCooldownDurationSec)
	if ship.RepairCooldownSec() != 0 {
		t.Fatalf("expected cooldown cleared, got %f", ship.RepairCooldownSec())
	}

	// Next repair succeeds
	ok3, err3 := sim.RepairShip(world, ship)
	if !ok3 || err3 != nil {
		t.Fatalf("subsequent repair failed: %v", err3)
	}
	if ship.Health() != 70 || ship.Wood() != 3 {
		t.Fatalf("expected hp 70, wood 3, got hp=%d, wood=%d", ship.Health(), ship.Wood())
	}
}

func TestRepairShip_EdgeCases(t *testing.T) {
	world := sim.NewWorld(2000)
	ship := entity.NewShipEntity(world.AllocID(), "Fixer", 100, 100)
	world.AddEntity(ship)

	// Case 1: Full health -> ErrRepairFullHealth
	ship.SetHealth(100)
	ship.AddWood(5)
	ok, err := sim.RepairShip(world, ship)
	if ok || err != sim.ErrRepairFullHealth {
		t.Fatalf("expected ErrRepairFullHealth, got ok=%v, err=%v", ok, err)
	}
	if ship.Wood() != 5 {
		t.Fatalf("wood should not be consumed when full health")
	}

	// Case 2: No wood -> ErrRepairNoWood
	ship.SetHealth(50)
	ship.SubWood(5) // wood is now 0
	ok, err = sim.RepairShip(world, ship)
	if ok || err != sim.ErrRepairNoWood {
		t.Fatalf("expected ErrRepairNoWood, got ok=%v, err=%v", ok, err)
	}
	if ship.Health() != 50 {
		t.Fatalf("health should not change with no wood")
	}

	// Case 3: Sunken ship -> ErrRepairShipSunk
	ship.SetHealth(0)
	ship.AddWood(5)
	ok, err = sim.RepairShip(world, ship)
	if ok || err != sim.ErrRepairShipSunk {
		t.Fatalf("expected ErrRepairShipSunk, got ok=%v, err=%v", ok, err)
	}

	// Case 4: Caps at MaxHealth (e.g. 95 HP + 10 -> 100 HP)
	ship.SetHealth(95)
	ok, err = sim.RepairShip(world, ship)
	if !ok || err != nil {
		t.Fatalf("repair near max failed: %v", err)
	}
	if ship.Health() != 100 {
		t.Fatalf("expected health capped at max 100, got %d", ship.Health())
	}
	if ship.Wood() != 4 {
		t.Fatalf("expected 1 wood consumed, got %d", ship.Wood())
	}
}

