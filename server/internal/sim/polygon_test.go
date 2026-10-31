package sim

import (
	"math"
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/config"
)

func TestPolygon_PointInPolygon(t *testing.T) {
	// A simple 100x100 square centered at (0, 0)
	square := [][2]float32{
		{-50, -50},
		{50, -50},
		{50, 50},
		{-50, 50},
	}

	// Inside points
	if !PointInPolygon(0, 0, square) {
		t.Errorf("expected (0, 0) inside square")
	}
	if !PointInPolygon(25, 25, square) {
		t.Errorf("expected (25, 25) inside square")
	}

	// Outside points
	if PointInPolygon(60, 0, square) {
		t.Errorf("expected (60, 0) outside square")
	}
	if PointInPolygon(0, -60, square) {
		t.Errorf("expected (0, -60) outside square")
	}

	// Concave L-shaped polygon:
	// (-50, -50) -> (50, -50) -> (50, 0) -> (0, 0) -> (0, 50) -> (-50, 50)
	lShape := [][2]float32{
		{-50, -50},
		{50, -50},
		{50, 0},
		{0, 0},
		{0, 50},
		{-50, 50},
	}

	// (25, 25) is in the missing quadrant of the L-shape -> should be outside!
	if PointInPolygon(25, 25, lShape) {
		t.Errorf("expected (25, 25) outside L-shape notch")
	}
	// (-25, -25) is inside
	if !PointInPolygon(-25, -25, lShape) {
		t.Errorf("expected (-25, -25) inside L-shape")
	}
}

func TestPolygon_ClosestPointAndNormal(t *testing.T) {
	square := [][2]float32{
		{-50, -50},
		{50, -50},
		{50, 50},
		{-50, 50},
	}

	// Point outside at (70, 0)
	qx, qz, nx, nz, dist, inside := ClosestPointOnPolygon(70, 0, square)
	if inside {
		t.Errorf("expected (70, 0) outside square")
	}
	if math.Abs(float64(dist-20.0)) > 1e-3 {
		t.Errorf("expected distance 20.0, got %f", dist)
	}
	if math.Abs(float64(qx-50.0)) > 1e-3 || math.Abs(float64(qz-0.0)) > 1e-3 {
		t.Errorf("expected closest point (50, 0), got (%f, %f)", qx, qz)
	}
	// Normal should point outward along +X: (1, 0)
	if math.Abs(float64(nx-1.0)) > 1e-3 || math.Abs(float64(nz-0.0)) > 1e-3 {
		t.Errorf("expected normal (1, 0), got (%f, %f)", nx, nz)
	}
}

func TestDocking_WithShapeAwareBoundary(t *testing.T) {
	world := NewWorld(8000)

	// An elongated island centered at (1000, 1000)
	// Boundary reaches X: 1000 +- 300, Z: 1000 +- 100
	isle := config.Island{
		Id:         1,
		Name:       "Long Isle",
		X:          1000,
		Z:          1000,
		Radius:     200,
		DockRadius: 250, // Note: circular dockRadius is 250, but elongated tip extends to 300!
		Boundary: [][2]float32{
			{-300, -100},
			{300, -100},
			{300, 100},
			{-300, 100},
		},
	}
	world.SetIslands([]config.Island{isle})

	ship := NewShipEntity(1, "Captain", 1250, 1000) // At (1250, 1000), distance to center is 250m. Local is (250, 0) -> INSIDE boundary!
	world.AddEntity(ship)

	// Test FindNearestIslandForDocking
	nearest, found := FindNearestIslandForDocking(world.Islands(), ship)
	if !found {
		t.Fatalf("expected island to be found via polygon boundary")
	}
	if nearest.Id != 1 {
		t.Errorf("expected island 1, got %d", nearest.Id)
	}

	// Test ToggleDock
	docked, err := ToggleDock(world, ship)
	if err != nil || !docked {
		t.Fatalf("expected docking success, got docked=%v, err=%v", docked, err)
	}
	if !ship.IsDocked() {
		t.Errorf("expected ship to be docked")
	}

	// Move ship outside boundary: (1350, 1000) -> local (350, 0) -> OUTSIDE
	shipOutside := NewShipEntity(2, "Sailor", 1350, 1000)
	world.AddEntity(shipOutside)
	_, foundOutside := FindNearestIslandForDocking(world.Islands(), shipOutside)
	if foundOutside {
		t.Errorf("expected outside ship NOT to find island for docking")
	}
}

func TestCollision_WithShapeAwareCoastline(t *testing.T) {
	// Crescent/Bay island with concave cove where circular collision would have blocked,
	// but polygon collision leaves bay waters open!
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

	// Ship inside the open bay at world (2000, 2060) -> local (0, 60).
	// Distance to center is 60m (< Radius 120m).
	// Under circular collision, the ship would be treated as crashing into the island!
	// But under polygon collision, local (0, 60) is in open water outside the land!
	ship := NewShipEntity(1, "Navigator", 2000, 2060)
	origX, origZ := ship.X(), ship.Z()

	ResolveIslandCollision(ship, isle)

	// Ship should NOT be moved because it is in open water in the bay!
	if ship.X() != origX || ship.Z() != origZ {
		t.Errorf("ship in open bay was displaced from (%f, %f) to (%f, %f)", origX, origZ, ship.X(), ship.Z())
	}

	// Now move ship into solid land at local (0, -50) -> world (2000, 1950)
	shipLand := NewShipEntity(2, "Beached", 2000, 1950)
	ResolveIslandCollision(shipLand, isle)

	// Ship should be firmly pushed out
	localX := shipLand.X() - isle.X
	localZ := shipLand.Z() - isle.Z
	if PointInPolygon(localX, localZ, coastline) {
		t.Errorf("ship remained inside land after collision resolution: (%f, %f)", localX, localZ)
	}
}
