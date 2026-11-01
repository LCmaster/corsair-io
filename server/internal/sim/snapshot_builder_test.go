package sim_test

import (
	"github.com/LCmaster/corsair-io/server/internal/sim/entity"
	"github.com/LCmaster/corsair-io/server/internal/sim/spatial"
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/sim"
)

func TestSnapshotBuilder_AOIFiltering(t *testing.T) {
	world := sim.NewWorld(2000)
	grid := spatial.NewSpatialGrid(100)

	playerShip := entity.NewShipEntity(world.AllocID(), "Player", 500, 500)
	playerShip.AddGold(100)
	playerShip.AddWood(20)
	world.AddEntity(playerShip)
	grid.Insert(playerShip.ID(), playerShip.X(), playerShip.Z())

	// Near ship (dist = 50 <= 500)
	nearShip := entity.NewShipEntity(world.AllocID(), "Ally", 550, 500)
	world.AddEntity(nearShip)
	grid.Insert(nearShip.ID(), nearShip.X(), nearShip.Z())

	// Far ship (dist = 1000 > 500)
	farShip := entity.NewShipEntity(world.AllocID(), "EnemyFar", 1500, 500)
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

func TestSnapshotBuilder_GoldenCrateAlwaysIncluded(t *testing.T) {
	world := sim.NewWorld(6000)
	grid := spatial.NewSpatialGrid(100.0)
	builder := sim.NewSnapshotBuilder(grid, 500)

	playerShip := entity.NewShipEntity(world.AllocID(), "Player", 100, 100)
	world.AddEntity(playerShip)
	grid.Insert(playerShip.ID(), 100, 100)

	// Far golden crate at (4000, 4000) - far outside 500m AOI
	goldenCrate := sim.SpawnGoldenCrate(world, 4000, 4000, 7500)
	grid.Insert(goldenCrate.ID(), 4000, 4000)

	snap := builder.BuildSnapshot(world, playerShip, 1)

	var foundGolden bool
	for _, c := range snap.Crates {
		if c.Id == goldenCrate.ID() {
			foundGolden = true
			if (c.Flags & 0x01) == 0 {
				t.Fatalf("expected golden flag on crate snapshot, got %d", c.Flags)
			}
			if c.Value != 7500 {
				t.Fatalf("expected golden crate value 7500, got %d", c.Value)
			}
		}
	}

	if !foundGolden {
		t.Fatal("expected golden crate to be included in snapshot even when outside AOI")
	}
}

func TestSnapshotBuilder_DetectionRadiusBoundary(t *testing.T) {
	if sim.DetectionRadius != 500 {
		t.Fatalf("DetectionRadius must stay 500 (docs/game_mechanics.md, client DETECTION_RADIUS), got %v", sim.DetectionRadius)
	}

	world := sim.NewWorld(8000)
	grid := spatial.NewSpatialGrid(100)

	self := entity.NewShipEntity(world.AllocID(), "Self", 4000, 4000)
	world.AddEntity(self)
	grid.Insert(self.ID(), self.X(), self.Z())

	inside := entity.NewShipEntity(world.AllocID(), "Inside", 4000+sim.DetectionRadius-1, 4000)
	world.AddEntity(inside)
	grid.Insert(inside.ID(), inside.X(), inside.Z())

	outside := entity.NewShipEntity(world.AllocID(), "Outside", 4000+sim.DetectionRadius+1, 4000)
	world.AddEntity(outside)
	grid.Insert(outside.ID(), outside.X(), outside.Z())

	diagonalOutside := entity.NewShipEntity(world.AllocID(), "Diagonal", 4000+sim.DetectionRadius*0.8, 4000+sim.DetectionRadius*0.8)
	world.AddEntity(diagonalOutside)
	grid.Insert(diagonalOutside.ID(), diagonalOutside.X(), diagonalOutside.Z())

	crateInside := sim.SpawnCrate(world, 4000, 4000-sim.DetectionRadius+1, 10, 1)
	grid.Insert(crateInside.ID(), crateInside.X(), crateInside.Z())
	crateOutside := sim.SpawnCrate(world, 4000, 4000-sim.DetectionRadius-1, 10, 1)
	grid.Insert(crateOutside.ID(), crateOutside.X(), crateOutside.Z())

	snap := sim.NewSnapshotBuilder(grid, sim.DetectionRadius).BuildSnapshot(world, self, 1)

	ships := map[uint32]bool{}
	for _, s := range snap.Ships {
		ships[s.Id] = true
	}
	crates := map[uint32]bool{}
	for _, c := range snap.Crates {
		crates[c.Id] = true
	}

	if !ships[inside.ID()] {
		t.Error("ship just inside the detection radius must be visible")
	}
	if ships[outside.ID()] {
		t.Error("ship just outside the detection radius must be hidden")
	}
	if ships[diagonalOutside.ID()] {
		t.Error("ship at ~1.13x radius on the diagonal must be hidden")
	}
	if !crates[crateInside.ID()] {
		t.Error("crate just inside the detection radius must be visible")
	}
	if crates[crateOutside.ID()] {
		t.Error("crate just outside the detection radius must be hidden")
	}
}

func TestSnapshotBuilder_DefaultsToDetectionRadius(t *testing.T) {
	world := sim.NewWorld(8000)
	grid := spatial.NewSpatialGrid(100)
	self := entity.NewShipEntity(world.AllocID(), "Self", 4000, 4000)
	world.AddEntity(self)
	grid.Insert(self.ID(), self.X(), self.Z())
	far := entity.NewShipEntity(world.AllocID(), "Far", 4000+sim.DetectionRadius+50, 4000)
	world.AddEntity(far)
	grid.Insert(far.ID(), far.X(), far.Z())

	// A zero/negative radius falls back to the canonical detection radius.
	snap := sim.NewSnapshotBuilder(grid, 0).BuildSnapshot(world, self, 1)
	if len(snap.Ships) != 0 {
		t.Fatalf("expected default radius to hide ship beyond DetectionRadius, got %d ships", len(snap.Ships))
	}
}
