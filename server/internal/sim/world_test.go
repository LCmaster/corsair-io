package sim_test

import (
	"github.com/LCmaster/corsair-io/server/internal/sim/entity"
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/sim"
)

func TestWorld_IDAllocation(t *testing.T) {
	w := sim.NewWorld(2000)

	id1 := w.AllocID()
	id2 := w.AllocID()

	if id1 == 0 || id2 == 0 {
		t.Fatalf("expected non-zero IDs, got %d, %d", id1, id2)
	}
	if id1 == id2 {
		t.Fatalf("expected distinct IDs, got both %d", id1)
	}
}

func TestWorld_AddGetRemoveEntities(t *testing.T) {
	w := sim.NewWorld(2000)

	ship := entity.NewShipEntity(w.AllocID(), "Captain", 100, 100)
	w.AddEntity(ship)

	retrieved, ok := w.GetEntity(ship.ID())
	if !ok || retrieved.ID() != ship.ID() {
		t.Fatalf("expected to retrieve ship with ID %d", ship.ID())
	}

	ships := w.Ships()
	if len(ships) != 1 || ships[0].ID() != ship.ID() {
		t.Fatalf("expected 1 ship in world, got %d", len(ships))
	}

	w.RemoveEntity(ship.ID())
	_, ok = w.GetEntity(ship.ID())
	if ok {
		t.Fatal("expected entity to be removed from world")
	}
	if len(w.Ships()) != 0 {
		t.Fatal("expected 0 ships after removal")
	}
}

func TestWorld_SafeIterationDuringMutation(t *testing.T) {
	w := sim.NewWorld(2000)

	for i := 0; i < 5; i++ {
		w.AddEntity(entity.NewShipEntity(w.AllocID(), "Ship", float32(i*10), 0))
	}

	// Iterate over ships and add/remove entities
	for _, ship := range w.Ships() {
		if ship.ID()%2 == 0 {
			w.RemoveEntity(ship.ID())
		} else {
			w.AddEntity(entity.NewCrateEntity(w.AllocID(), ship.X(), ship.Z(), 10, 5))
		}
	}

	// Should not panic, crates should be present
	crates := w.Crates()
	if len(crates) == 0 {
		t.Fatal("expected crates to be added")
	}
}
