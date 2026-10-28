package sim_test

import (
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/sim"
)

func TestSnapshotBuilder_AOIFiltering(t *testing.T) {
	world := sim.NewWorld(2000)
	grid := sim.NewSpatialGrid(100)

	playerShip := sim.NewShipEntity(world.AllocID(), "Player", 500, 500)
	playerShip.AddGold(100)
	playerShip.AddWood(20)
	world.AddEntity(playerShip)
	grid.Insert(playerShip.ID(), playerShip.X(), playerShip.Z())

	// Near ship (dist = 50 <= 500)
	nearShip := sim.NewShipEntity(world.AllocID(), "Ally", 550, 500)
	world.AddEntity(nearShip)
	grid.Insert(nearShip.ID(), nearShip.X(), nearShip.Z())

	// Far ship (dist = 1000 > 500)
	farShip := sim.NewShipEntity(world.AllocID(), "EnemyFar", 1500, 500)
	world.AddEntity(farShip)
	grid.Insert(farShip.ID(), farShip.X(), farShip.Z())

	// Near crate
	nearCrate := sim.SpawnCrate(world, 520, 510, 50, 5)
	grid.Insert(nearCrate.ID(), nearCrate.X(), nearCrate.Z())

	// Far crate
	farCrate := sim.SpawnCrate(world, 1800, 1800, 50, 5)
	grid.Insert(farCrate.ID(), farCrate.X(), farCrate.Z())

	builder := sim.NewSnapshotBuilder(grid, 500) // AOI radius 500
	snap := builder.BuildSnapshot(world, playerShip, 12)

	if snap.ServerTick != 12 {
		t.Fatalf("expected tick 12, got %d", snap.ServerTick)
	}
	if snap.Self.ShipId != playerShip.ID() {
		t.Fatalf("expected self controlled ship ID %d, got %d", playerShip.ID(), snap.Self.ShipId)
	}
	if snap.Self.Gold != 100 || snap.Self.Wood != 20 {
		t.Fatalf("expected 100 gold and 20 wood in self state, got %d, %d", snap.Self.Gold, snap.Self.Wood)
	}

	// Ships check: should include nearShip and NOT include farShip or playerShip itself (since player is in selfState)
	var foundNear, foundFar bool
	for _, s := range snap.Ships {
		if s.Id == nearShip.ID() {
			foundNear = true
		}
		if s.Id == farShip.ID() {
			foundFar = true
		}
	}
	if !foundNear {
		t.Fatal("expected nearShip in snapshot")
	}
	if foundFar {
		t.Fatal("expected farShip to be filtered out of AOI snapshot")
	}

	// Crates check: should include nearCrate and NOT farCrate
	var foundNearCrate, foundFarCrate bool
	for _, c := range snap.Crates {
		if c.Id == nearCrate.ID() {
			foundNearCrate = true
		}
		if c.Id == farCrate.ID() {
			foundFarCrate = true
		}
	}
	if !foundNearCrate {
		t.Fatal("expected nearCrate in snapshot")
	}
	if foundFarCrate {
		t.Fatal("expected farCrate to be filtered out of AOI snapshot")
	}
}
