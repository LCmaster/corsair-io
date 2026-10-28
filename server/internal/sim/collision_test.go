package sim_test

import (
	"math"
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/config"
	"github.com/LCmaster/corsair-io/server/internal/sim"
)

func TestCollision_ShipShipSeparation(t *testing.T) {
	shipA := sim.NewShipEntity(1, "ShipA", 100, 100)
	shipB := sim.NewShipEntity(2, "ShipB", 110, 100) // distance = 10 < 2 * 12 (radius 12 each)
	shipA.SetSpeed(20.0)
	shipB.SetSpeed(20.0)

	sim.ResolveShipCollisions([]*sim.ShipEntity{shipA, shipB})

	dx := shipB.X() - shipA.X()
	dz := shipB.Z() - shipA.Z()
	dist := float32(math.Sqrt(float64(dx*dx + dz*dz)))

	minDist := shipA.Radius() + shipB.Radius()
	if dist < minDist-0.01 {
		t.Fatalf("expected ships to be separated by at least %f, got %f", minDist, dist)
	}

	// Verify 40% velocity damping (speed drops to 60%)
	expectedSpeed := float32(20.0 * 0.60)
	if math.Abs(float64(shipA.Speed()-expectedSpeed)) > 0.01 {
		t.Fatalf("expected shipA speed damped to %f, got %f", expectedSpeed, shipA.Speed())
	}
}

func TestCollision_IslandPushout(t *testing.T) {
	ship := sim.NewShipEntity(1, "Ship", 200, 200)
	ship.SetSpeed(15.0)
	island := config.Island{
		Id:     1,
		Name:   "Skull Rock",
		X:      220,
		Z:      200,
		Radius: 50,
	}

	// Ship is at (200, 200), Island at (220, 200) -> distance is 20, but island.Radius + ship.Radius = 62
	sim.ResolveIslandCollision(ship, island)

	dx := ship.X() - island.X
	dz := ship.Z() - island.Z
	dist := float32(math.Sqrt(float64(dx*dx + dz*dz)))

	minDist := island.Radius + ship.Radius()
	if dist < minDist-0.01 {
		t.Fatalf("expected ship pushed outside island radius (%f), got %f", minDist, dist)
	}

	expectedSpeed := float32(15.0 * 0.60)
	if math.Abs(float64(ship.Speed()-expectedSpeed)) > 0.01 {
		t.Fatalf("expected ship speed damped to %f, got %f", expectedSpeed, ship.Speed())
	}
}

func TestCollision_SandbarDraftModifier(t *testing.T) {
	ship := sim.NewShipEntity(1, "Sloop", 300, 300)
	ship.SetSpeed(20.0)

	sandbar := config.Sandbar{
		Id:     1,
		X:      305,
		Z:      300,
		Radius: 40,
	}

	// Sloop draft is 100% shallow water friendly, but let's test draft modifier application
	mod := sim.CalculateSandbarModifier(ship, []config.Sandbar{sandbar})
	if mod <= 0 || mod > 1.0 {
		t.Fatalf("expected valid sandbar modifier in (0, 1], got %f", mod)
	}
}

func TestCollision_WorldBoundsClamp(t *testing.T) {
	worldSize := float32(2000)
	ship := sim.NewShipEntity(1, "EscapingShip", -50, 2050)

	sim.ClampWorldBounds(ship, worldSize)

	if ship.X() < 0 || ship.X() > worldSize {
		t.Fatalf("expected X clamped to [0, %f], got %f", worldSize, ship.X())
	}
	if ship.Z() < 0 || ship.Z() > worldSize {
		t.Fatalf("expected Z clamped to [0, %f], got %f", worldSize, ship.Z())
	}
}
