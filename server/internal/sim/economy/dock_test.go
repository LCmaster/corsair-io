package economy_test

import (
	"github.com/LCmaster/corsair-io/server/internal/sim/economy"
	"github.com/LCmaster/corsair-io/server/internal/sim/entity"
	"github.com/LCmaster/corsair-io/server/internal/sim/spatial"
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/config"
	"github.com/LCmaster/corsair-io/server/internal/protocol"
	"github.com/LCmaster/corsair-io/server/internal/sim"
)

func TestToggleDock_WithinDockRadius(t *testing.T) {
	world := sim.NewWorld(4000)
	world.SetIslands([]config.Island{
		{
			Id:         1,
			Name:       "Tortuga",
			X:          1000,
			Z:          1000,
			Radius:     150,
			DockRadius: 350,
		},
	})

	ship := entity.NewShipEntity(world.AllocID(), "Captain", 1000, 1200) // 200m from center (within 350m dock radius)
	ship.SetThrottle(3)
	ship.SetSpeed(12.0)
	world.AddEntity(ship)

	// Toggle dock -> should dock
	docked, err := economy.ToggleDock(world.Islands(), ship)
	if err != nil {
		t.Fatalf("expected successful dock, got error: %v", err)
	}
	if !docked || !ship.IsDocked() {
		t.Fatalf("expected ship to be docked")
	}
	if ship.DockedIslandID() != 1 {
		t.Fatalf("expected docked island ID 1, got %d", ship.DockedIslandID())
	}
	if ship.Throttle() != 0 || ship.Speed() != 0 {
		t.Fatalf("expected speed and throttle to be 0 upon docking, got throttle %d, speed %f", ship.Throttle(), ship.Speed())
	}

	// Toggle again -> should undock
	docked, err = economy.ToggleDock(world.Islands(), ship)
	if err != nil {
		t.Fatalf("expected successful undock, got error: %v", err)
	}
	if docked || ship.IsDocked() {
		t.Fatalf("expected ship to be undocked")
	}
	if ship.DockedIslandID() != 0 {
		t.Fatalf("expected docked island ID to be cleared to 0")
	}
}

func TestToggleDock_OutsideDockRadius(t *testing.T) {
	world := sim.NewWorld(4000)
	world.SetIslands([]config.Island{
		{
			Id:         1,
			Name:       "Tortuga",
			X:          1000,
			Z:          1000,
			Radius:     150,
			DockRadius: 300,
		},
	})

	ship := entity.NewShipEntity(world.AllocID(), "Captain", 1000, 1600) // 600m away (well outside 300m dock radius)
	world.AddEntity(ship)

	docked, err := economy.ToggleDock(world.Islands(), ship)
	if err != economy.ErrDockNotNearIsland {
		t.Fatalf("expected ErrDockNotNearIsland, got %v (docked=%v)", err, docked)
	}
	if ship.IsDocked() {
		t.Fatalf("ship should not be docked outside perimeter")
	}
}

func TestToggleDock_AllowsDockingInsidePerimeterWithoutWaitingPeriod(t *testing.T) {
	world := sim.NewWorld(4000)
	world.SetIslands([]config.Island{
		{
			Id:         1,
			Name:       "Port Royal",
			X:          2000,
			Z:          2000,
			Radius:     200,
			DockRadius: 400,
		},
	})

	ship := entity.NewShipEntity(world.AllocID(), "Captain", 2000, 2250) // within dock radius
	world.AddEntity(ship)

	// Fire cannons -> triggers combat lockout
	_, err := sim.FireBroadside(world, ship, 0, 50)
	if err != nil {
		t.Fatalf("failed to fire broadside: %v", err)
	}
	if ship.CombatLockoutSec() <= 0 {
		t.Fatalf("expected combat lockout after firing")
	}

	// Upon entering the island's ring, player can dock without the waiting period
	docked, err := economy.ToggleDock(world.Islands(), ship)
	if err != nil || !docked {
		t.Fatalf("expected docking to succeed immediately inside island perimeter, err: %v", err)
	}
	if ship.CombatLockoutSec() != 0 {
		t.Fatalf("expected combat lockout to be cleared upon docking, got %f", ship.CombatLockoutSec())
	}

	// While docked, cannons and hook must be disabled
	_, err = sim.FireBroadside(world, ship, 0, 50)
	if err != sim.ErrCannonDocked {
		t.Fatalf("expected ErrCannonDocked while docked, got %v", err)
	}
	err = sim.LaunchHook(world, ship, 999)
	if err != sim.ErrHookDocked {
		t.Fatalf("expected ErrHookDocked while docked, got %v", err)
	}
}

func TestStepDocking_MooredStationary(t *testing.T) {
	world := sim.NewWorld(4000)
	world.SetIslands([]config.Island{
		{
			Id:         1,
			Name:       "Tortuga",
			X:          1000,
			Z:          1000,
			Radius:     150,
			DockRadius: 350,
		},
	})

	ship := entity.NewShipEntity(world.AllocID(), "Captain", 1000, 1150)
	world.AddEntity(ship)

	_, _ = economy.ToggleDock(world.Islands(), ship)
	if !ship.IsDocked() {
		t.Fatalf("expected ship to be docked")
	}

	// Try to force throttle and speed while docked
	ship.SetThrottle(4)
	ship.SetSpeed(16.0)

	// StepDocking clamps moored ships to 0
	economy.StepDocking(world.Islands(), world.Ships(), 0.05)
	if ship.Speed() != 0 || ship.Throttle() != 0 {
		t.Fatalf("StepDocking must clamp moored ship to 0, got throttle %d, speed %f", ship.Throttle(), ship.Speed())
	}

	// Move ship outside dock radius -> StepDocking forces undock
	ship.SetPos(1000, 2000)
	economy.StepDocking(world.Islands(), world.Ships(), 0.05)
	if ship.IsDocked() {
		t.Fatalf("expected ship to be automatically undocked when outside safe harbor")
	}
}

func TestSafeHarbor_Invulnerability(t *testing.T) {
	world := sim.NewWorld(4000)
	world.SetIslands([]config.Island{
		{
			Id:         1,
			Name:       "Tortuga",
			X:          1000,
			Z:          1000,
			Radius:     150,
			DockRadius: 350,
		},
	})

	mooredShip := entity.NewShipEntity(world.AllocID(), "Defender", 1000, 1100)
	world.AddEntity(mooredShip)
	_, _ = economy.ToggleDock(world.Islands(), mooredShip)

	attackerShip := entity.NewShipEntity(world.AllocID(), "Attacker", 1000, 1050)
	world.AddEntity(attackerShip)

	// Attacker fires cannonball straight at moored ship
	proj, err := sim.FireBroadside(world, attackerShip, 0, 50)
	if err != nil {
		t.Fatalf("failed to fire broadside: %v", err)
	}

	// Step projectile into moored ship hit radius (50m shot takes ~0.83s, reaches 12m radius by ~0.7s)
	sim.StepProjectiles(world, 0.7)

	// Moored ship HP must be unharmed (100 HP)
	if mooredShip.Health() != 100 {
		t.Fatalf("moored ship in safe harbor should be invulnerable, got HP %d", mooredShip.Health())
	}
	// Projectile was absorbed / destroyed
	if _, exists := world.GetEntity(proj.ID()); exists {
		t.Fatalf("projectile should be despawned on safe harbor shield")
	}
}

func TestSnapshotFlags_DockedAndInCombat(t *testing.T) {
	world := sim.NewWorld(4000)
	grid := spatial.NewSpatialGrid(100.0)
	builder := sim.NewSnapshotBuilder(grid, 500.0)

	ship := entity.NewShipEntity(1, "Captain", 1000, 1000)
	world.AddEntity(ship)
	grid.Update(1, 1000, 1000)

	// Initial state: not docked, not in combat
	snap1 := builder.BuildSnapshot(world, ship, 1)
	if snap1.Self.Flags != 0 {
		t.Fatalf("expected flags 0, got 0x%02x", snap1.Self.Flags)
	}

	// Dock ship
	ship.SetDocked(true, 1)
	snap2 := builder.BuildSnapshot(world, ship, 2)
	if snap2.Self.Flags&protocol.ShipFlagDocked == 0 {
		t.Fatalf("expected ShipFlagDocked in flags, got 0x%02x", snap2.Self.Flags)
	}

	// Set combat lockout
	ship.SetCombatLockout(8.5)
	snap3 := builder.BuildSnapshot(world, ship, 3)
	if snap3.Self.Flags&protocol.ShipFlagInCombat == 0 {
		t.Fatalf("expected ShipFlagInCombat in flags, got 0x%02x", snap3.Self.Flags)
	}
}
