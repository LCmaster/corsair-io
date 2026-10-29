package sim_test

import (
	"math"
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/sim"
)

func TestCannon_ArcValidation(t *testing.T) {
	ship := sim.NewShipEntity(1, "Gunner", 0, 0)
	ship.SetHeading(0) // heading 0 = facing +Z

	// Port beam is -pi/2 (-90 deg), Starboard beam is +pi/2 (+90 deg)
	// Arc is +/- 50 deg (+/- 0.8726 rad) around beam.

	// Target 1: Exact starboard beam (+pi/2) -> Valid
	validStbd, side := sim.ValidateBroadsideShot(ship.Heading(), float32(math.Pi/2))
	if !validStbd || side != sim.SideStarboard {
		t.Fatalf("expected valid starboard shot, got valid=%v, side=%v", validStbd, side)
	}

	// Target 2: Exact port beam (-pi/2) -> Valid
	validPort, side := sim.ValidateBroadsideShot(ship.Heading(), float32(-math.Pi/2))
	if !validPort || side != sim.SidePort {
		t.Fatalf("expected valid port shot, got valid=%v, side=%v", validPort, side)
	}

	// Target 3: 40 deg forward of starboard beam (pi/2 - 40*deg) -> Valid
	degToRad := float32(math.Pi / 180.0)
	validAngle, _ := sim.ValidateBroadsideShot(ship.Heading(), float32(math.Pi/2)-40*degToRad)
	if !validAngle {
		t.Fatal("expected 40 deg forward of beam to be valid")
	}

	// Target 4: Directly ahead (0 rad = bow) -> Valid (360-degree freedom)
	validBow, sideBow := sim.ValidateBroadsideShot(ship.Heading(), 0)
	if !validBow {
		t.Fatal("expected bow shot to be valid in 360 degree combat")
	}
	if sideBow != sim.SideStarboard && sideBow != sim.SidePort {
		t.Fatalf("expected valid side for bow shot, got %v", sideBow)
	}

	// Target 5: Directly behind (pi rad = stern) -> Valid (360-degree freedom)
	validStern, sideStern := sim.ValidateBroadsideShot(ship.Heading(), float32(math.Pi))
	if !validStern {
		t.Fatal("expected stern shot to be valid in 360 degree combat")
	}
	if sideStern != sim.SideStarboard && sideStern != sim.SidePort {
		t.Fatalf("expected valid side for stern shot, got %v", sideStern)
	}
}

func TestCannon_ReloadCooldown(t *testing.T) {
	ship := sim.NewShipEntity(1, "Gunner", 0, 0)
	world := sim.NewWorld(2000)
	world.AddEntity(ship)

	// Fire shot 1 -> succeeds
	proj1, err := sim.FireBroadside(world, ship, float32(math.Pi/2), 100)
	if err != nil || proj1 == nil {
		t.Fatalf("expected first shot to succeed, got err=%v", err)
	}

	// Immediate second shot -> rejected due to cooldown
	proj2, err := sim.FireBroadside(world, ship, float32(math.Pi/2), 100)
	if err == nil || proj2 != nil {
		t.Fatal("expected immediate second shot to be rejected by cooldown")
	}

	// Advance time by 3.1s -> cooldown expires -> shot 3 succeeds
	sim.StepShipCooldowns(ship, 3.1)
	proj3, err := sim.FireBroadside(world, ship, float32(math.Pi/2), 100)
	if err != nil || proj3 == nil {
		t.Fatalf("expected shot after cooldown to succeed, got err=%v", err)
	}
}

func TestCannon_BallisticFlightAndDespawn(t *testing.T) {
	world := sim.NewWorld(2000)
	ship := sim.NewShipEntity(1, "Gunner", 0, 0)
	world.AddEntity(ship)

	proj, err := sim.FireBroadside(world, ship, float32(math.Pi/2), 60)
	if err != nil {
		t.Fatalf("fire failed: %v", err)
	}

	// Cannonball speed is 60 units/s, target distance 60 units -> lifetime is 1.0s
	// Step 0.5s -> projectile still in world
	sim.StepProjectiles(world, 0.5)
	if _, ok := world.GetEntity(proj.ID()); !ok {
		t.Fatal("expected projectile to remain in world during flight")
	}

	// Step another 0.6s -> projectile landed and despawned
	sim.StepProjectiles(world, 0.6)
	if _, ok := world.GetEntity(proj.ID()); ok {
		t.Fatal("expected projectile to despawn upon landing")
	}
}
