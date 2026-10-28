package sim_test

import (
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/sim"
)

func TestCrate_LifetimeDecayAndDespawn(t *testing.T) {
	world := sim.NewWorld(2000)
	crate := sim.NewCrateEntity(world.AllocID(), 100, 100, 50, 10)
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
