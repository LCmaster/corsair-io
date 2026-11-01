package sim_test

import (
	"github.com/LCmaster/corsair-io/server/internal/sim/entity"
	"math"
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/protocol"
	"github.com/LCmaster/corsair-io/server/internal/sim"
)

func TestCombatEvents_RecordAndDrain(t *testing.T) {
	world := sim.NewWorld(2000)
	ship := entity.NewShipEntity(world.AllocID(), "Gunner", 100, 100)
	world.AddEntity(ship)

	_, err := sim.FireBroadside(world, ship, float32(math.Pi/2), 80)
	if err != nil {
		t.Fatalf("fire failed: %v", err)
	}

	events := world.DrainEvents()
	if len(events) != 1 {
		t.Fatalf("expected 1 combat event recorded, got %d", len(events))
	}

	ev := events[0]
	if ev.EventType != protocol.CombatEventCannonFire {
		t.Fatalf("expected event type CombatEventCannonFire (%d), got %d", protocol.CombatEventCannonFire, ev.EventType)
	}
	if ev.SourceId != ship.ID() {
		t.Fatalf("expected sourceId %d, got %d", ship.ID(), ev.SourceId)
	}

	// Draining again should return empty slice
	empty := world.DrainEvents()
	if len(empty) != 0 {
		t.Fatalf("expected drained events to be cleared, got %d", len(empty))
	}
}
