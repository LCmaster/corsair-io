package sim_test

import (
	"github.com/LCmaster/corsair-io/server/internal/sim/entity"
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/sim"
)

func TestCrate_LifetimeDecayAndDespawn(t *testing.T) {
	world := sim.NewWorld(2000)
	crate := entity.NewCrateEntity(world.AllocID(), 100, 100, 50, 10)
	crate.SetLifetime(1.0) // 1 second lifetime for test
	world.AddEntity(crate)

	// Step 0.5s -> still alive
	sim.StepCrates(world, 0.5)
	if _, ok := world.GetEntity(crate.ID()); !ok {
		t.Fatal("expected crate to remain alive at 0.5s")
	}

	// Step another 0.6s -> total 1.1s -> despawns
	sim.StepCrates(world, 0.6)
	if _, ok := world.GetEntity(crate.ID()); ok {
		t.Fatal("expected crate to despawn after lifetime expired")
	}
}

func TestCrate_OceanDriftKinematics(t *testing.T) {
	world := sim.NewWorld(2000)
	startX, startZ := float32(500.0), float32(500.0)
	crate := entity.NewCrateEntity(world.AllocID(), startX, startZ, 50, 10)
	world.AddEntity(crate)

	dt := float32(10.0) // 10 seconds
	sim.StepCrates(world, dt)

	expectedX := startX + sim.CrateDriftVx*dt
	expectedZ := startZ + sim.CrateDriftVz*dt

	if crate.X() != expectedX || crate.Z() != expectedZ {
		t.Fatalf("expected crate at (%f, %f), got (%f, %f)", expectedX, expectedZ, crate.X(), crate.Z())
	}
}

func TestCrate_AmbientReplenishment(t *testing.T) {
	world := sim.NewWorld(4000)
	targetCount := 50
	spawner := sim.NewCrateSpawner(targetCount, 9999.0)

	// Initial step should spawn batch of crates
	spawner.Step(world, 1.0)
	if len(world.Crates()) == 0 {
		t.Fatal("expected crates to be spawned on step")
	}

	// Step several times to satisfy target count
	for i := 0; i < 10; i++ {
		spawner.Step(world, 0.05)
	}

	if len(world.Crates()) != targetCount {
		t.Fatalf("expected exactly %d ambient crates, got %d", targetCount, len(world.Crates()))
	}
}

func TestCrate_GoldenCrateSpawnAndPersistence(t *testing.T) {
	world := sim.NewWorld(4000)
	goldenInterval := float32(2.0)
	spawner := sim.NewCrateSpawner(10, goldenInterval)

	var spawnNotified bool
	spawner.SetCallbacks(func(crate *entity.CrateEntity) {
		spawnNotified = true
	}, nil)

	// Step 1.0s: interval not elapsed yet
	spawner.Step(world, 1.0)
	if spawner.ActiveGoldenCrateID() != 0 {
		t.Fatal("golden crate should not spawn before interval")
	}

	// Step another 1.1s (total 2.1s >= 2.0s): golden crate should spawn
	spawner.Step(world, 1.1)
	goldenID := spawner.ActiveGoldenCrateID()
	if goldenID == 0 {
		t.Fatal("expected golden crate to spawn after interval elapsed")
	}
	if !spawnNotified {
		t.Fatal("expected golden spawn callback to fire")
	}

	ent, ok := world.GetEntity(goldenID)
	if !ok {
		t.Fatal("golden crate entity not found in world")
	}
	goldenCrate, ok := ent.(*entity.CrateEntity)
	if !ok || !goldenCrate.IsGolden() {
		t.Fatal("entity is not marked as golden crate")
	}
	if goldenCrate.Gold() < 5000 || goldenCrate.Gold() > 10000 {
		t.Fatalf("expected golden crate value between 5000 and 10000, got %d", goldenCrate.Gold())
	}

	// Step 1000 seconds of simulation: golden crate must NOT despawn
	for i := 0; i < 100; i++ {
		sim.StepCrates(world, 10.0)
		spawner.Step(world, 10.0)
	}

	if _, ok := world.GetEntity(goldenID); !ok {
		t.Fatal("golden crate must not decay on timer; it should stay indefinitely")
	}

	// Simulate player collecting it
	world.RemoveEntity(goldenID)

	// Step once: spawner detects removal and begins new timer
	spawner.Step(world, 0.05)
	if spawner.ActiveGoldenCrateID() != 0 {
		t.Fatal("expected active golden crate ID to reset after collection")
	}
}
