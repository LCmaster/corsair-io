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
	radius := ship.Radius() // 12.0

	sim.ClampWorldBounds(ship, worldSize)

	if ship.X() != radius {
		t.Fatalf("expected X clamped to ship radius %f, got %f", radius, ship.X())
	}
	expectedZ := worldSize - radius
	if ship.Z() != expectedZ {
		t.Fatalf("expected Z clamped to worldSize - radius %f, got %f", expectedZ, ship.Z())
	}
}

func TestCollision_WorldBoundsSmoothSliding(t *testing.T) {
	worldSize := float32(2000)
	ship := sim.NewShipEntity(1, "SlidingShip", worldSize-12.0, 1000.0) // Against East wall
	ship.SetHeading(0.0)                                                // Heading North along the wall
	ship.SetSpeed(15.0)
	ship.SetThrottle(1)
	ship.SetRudder(0)
	ship.SetLateralSpeed(2.0) // Outward drift pushing into East wall

	// Clamp bounds
	sim.ClampWorldBounds(ship, worldSize)

	// East position stays clamped at worldSize - radius
	if ship.X() != worldSize-ship.Radius() {
		t.Fatalf("expected ship X clamped at %f, got %f", worldSize-ship.Radius(), ship.X())
	}

	// Outward lateral drift towards wall is zeroed to prevent sticking
	if ship.LateralSpeed() != 0 {
		t.Fatalf("expected outward lateral speed zeroed against wall, got %f", ship.LateralSpeed())
	}

	// Step forward kinematics along boundary: vessel slides North smoothly along the perimeter!
	dt := float32(0.05)
	sim.StepShipKinematics(ship, dt)
	sim.ClampWorldBounds(ship, worldSize)

	if ship.Z() <= 1000.0 {
		t.Fatalf("expected ship to slide smoothly North along wall, got Z=%f", ship.Z())
	}
	if ship.X() != worldSize-ship.Radius() {
		t.Fatalf("expected ship X to remain on boundary, got %f", ship.X())
	}
}

func TestCollision_CrateBoundsClamp(t *testing.T) {
	worldSize := float32(2000)
	crate := sim.NewCrateEntity(1, -20.0, 2050.0, 100, 5)

	sim.ClampCrateBounds(crate, worldSize)

	if crate.X() < 4.0 || crate.X() > worldSize-4.0 {
		t.Fatalf("expected crate X clamped within bounds, got %f", crate.X())
	}
	if crate.Z() < 4.0 || crate.Z() > worldSize-4.0 {
		t.Fatalf("expected crate Z clamped within bounds, got %f", crate.Z())
	}
}
