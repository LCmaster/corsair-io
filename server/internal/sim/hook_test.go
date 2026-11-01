package sim_test

import (
	"github.com/LCmaster/corsair-io/server/internal/sim/entity"
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/protocol"
	"github.com/LCmaster/corsair-io/server/internal/sim"
)

func TestHook_RangeAndStateTransition(t *testing.T) {
	world := sim.NewWorld(2000)
	ship := entity.NewShipEntity(world.AllocID(), "Harpooner", 100, 100)
	world.AddEntity(ship)

	nearCrate := sim.SpawnCrate(world, 150, 100, 50, 10) // dist = 50 <= 70m max range
	farCrate := sim.SpawnCrate(world, 190, 100, 50, 10)  // dist = 90 > 70m max range

	// Far crate rejected
	err := sim.LaunchHook(world, ship, farCrate.ID())
	if err == nil {
		t.Fatal("expected hook launch to far crate to fail range check")
	}

	// Near crate succeeds
	err = sim.LaunchHook(world, ship, nearCrate.ID())
	if err != nil {
		t.Fatalf("expected hook launch to near crate to succeed: %v", err)
	}

	if ship.HookState() != entity.HookStateReeling {
		t.Fatalf("expected hook state to be Reeling, got %d", ship.HookState())
	}
	if ship.ReelingCrateID() != nearCrate.ID() {
		t.Fatalf("expected reeling crate ID %d, got %d", nearCrate.ID(), ship.ReelingCrateID())
	}

	// Step 0.35s -> completes 0.3s reel, awards loot, crate removed, hook enters 2.0s cooldown
	sim.StepHooks(world, 0.35)

	if ship.HookState() != entity.HookStateCooldown {
		t.Fatalf("expected hook state Cooldown after reel, got %d", ship.HookState())
	}

	// Step 2.1s -> cooldown expires, hook state returns to Idle
	sim.StepHooks(world, 2.1)
	if ship.HookState() != entity.HookStateIdle {
		t.Fatalf("expected hook state Idle after cooldown elapsed, got %d", ship.HookState())
	}
	if ship.HookCooldownSec() != 0 {
		t.Fatalf("expected hook cooldown 0 after expiration, got %f", ship.HookCooldownSec())
	}
	if _, ok := world.GetEntity(nearCrate.ID()); ok {
		t.Fatal("expected crate to be removed from world after collection")
	}

	events := world.DrainEvents()
	var collected bool
	for _, ev := range events {
		if ev.EventType == protocol.CombatEventCrateCollected && ev.SourceId == ship.ID() {
			collected = true
			break
		}
	}
	if !collected {
		t.Fatal("expected CombatEventCrateCollected event to be recorded")
	}
}

func TestHook_ContentionTieBreak(t *testing.T) {
	world := sim.NewWorld(2000)
	shipA := entity.NewShipEntity(10, "ShipA", 100, 100)
	shipB := entity.NewShipEntity(20, "ShipB", 100, 120)
	world.AddEntity(shipA)
	world.AddEntity(shipB)

	crate := sim.SpawnCrate(world, 110, 110, 50, 10)

	// Both ships launch hook on crate in the same tick
	_ = sim.LaunchHook(world, shipA, crate.ID())
	_ = sim.LaunchHook(world, shipB, crate.ID())

	// Resolve contention in step
	sim.ResolveHookContention(world, []*entity.ShipEntity{shipA, shipB})

	// Lower ID shipA wins, shipB loses and is cancelled
	if shipA.HookState() != entity.HookStateReeling {
		t.Fatalf("expected winner shipA to be Reeling, got %d", shipA.HookState())
	}
	if shipB.HookState() != entity.HookStateIdle {
		t.Fatalf("expected loser shipB to be reset to Idle, got %d", shipB.HookState())
	}
}
