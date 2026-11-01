package sim_test

import (
	"github.com/LCmaster/corsair-io/server/internal/sim/economy"
	"github.com/LCmaster/corsair-io/server/internal/sim/entity"
	"github.com/LCmaster/corsair-io/server/internal/sim/physics"
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/config"
	"github.com/LCmaster/corsair-io/server/internal/sim"
	"github.com/LCmaster/corsair-io/server/internal/sim/spatial"
)

func TestDocking_WithShapeAwareBoundary(t *testing.T) {
	world := sim.NewWorld(8000)

	isle := config.Island{
		Id:         1,
		Name:       "Long Isle",
		X:          1000,
		Z:          1000,
		Radius:     200,
		DockRadius: 250,
		Boundary: [][2]float32{
			{-300, -100},
			{300, -100},
			{300, 100},
			{-300, 100},
		},
	}
	world.SetIslands([]config.Island{isle})

	ship := entity.NewShipEntity(1, "Captain", 1250, 1000)
	world.AddEntity(ship)

	// Test FindNearestIslandForDocking
	nearest, found := economy.FindNearestIslandForDocking(world.Islands(), ship)
	if !found {
		t.Fatalf("expected island to be found via polygon boundary")
	}
	if nearest.Id != 1 {
		t.Errorf("expected island 1, got %d", nearest.Id)
	}

	// Test ToggleDock
	docked, err := economy.ToggleDock(world.Islands(), ship)
	if err != nil || !docked {
		t.Fatalf("expected docking success, got docked=%v, err=%v", docked, err)
	}
	if !ship.IsDocked() {
		t.Errorf("expected ship to be docked")
	}

	// Move ship outside boundary: (1350, 1000) -> local (350, 0) -> OUTSIDE
	shipOutside := entity.NewShipEntity(2, "Sailor", 1350, 1000)
	world.AddEntity(shipOutside)
	_, foundOutside := economy.FindNearestIslandForDocking(world.Islands(), shipOutside)
	if foundOutside {
		t.Errorf("expected outside ship NOT to find island for docking")
	}
}

func TestCollision_WithShapeAwareCoastline(t *testing.T) {
	coastline := [][2]float32{
		{-100, -100},
		{100, -100},
		{100, 100},
		{20, 30},
		{-20, 30},
		{-100, 100},
	}

	isle := config.Island{
		Id:        1,
		Name:      "Crescent Cove",
		X:         2000,
		Z:         2000,
		Radius:    120,
		Coastline: coastline,
	}

	ship := entity.NewShipEntity(1, "Navigator", 2000, 2060)
	origX, origZ := ship.X(), ship.Z()

	physics.ResolveIslandCollision(ship, isle)

	if ship.X() != origX || ship.Z() != origZ {
		t.Errorf("ship in open bay was displaced from (%f, %f) to (%f, %f)", origX, origZ, ship.X(), ship.Z())
	}

	// Now move ship into solid land at local (0, -50) -> world (2000, 1950)
	shipLand := entity.NewShipEntity(2, "Beached", 2000, 1950)
	physics.ResolveIslandCollision(shipLand, isle)

	// Ship should be firmly pushed out
	localX := shipLand.X() - isle.X
	localZ := shipLand.Z() - isle.Z
	if spatial.PointInPolygon(localX, localZ, coastline) {
		t.Errorf("ship remained inside land after collision resolution: (%f, %f)", localX, localZ)
	}
}

