package sim_test

import (
	"math"
	"testing"
	"time"

	"github.com/LCmaster/corsair-io/server/internal/config"
	"github.com/LCmaster/corsair-io/server/internal/sim"
)

func TestSession_SpawnAndHelmAssignment(t *testing.T) {
	clock := sim.NewFakeClock(time.Now())
	mgr := sim.NewManager(2000, clock)
	sessionMgr := sim.NewSessionManager(mgr)

	playerID := "player-uuid-1"
	captainName := "Captain Jack"

	ship, err := sessionMgr.HandlePlayerJoin(playerID, captainName)
	if err != nil {
		t.Fatalf("failed to handle player join: %v", err)
	}

	if ship.CaptainName() != captainName {
		t.Fatalf("expected captain name %s, got %s", captainName, ship.CaptainName())
	}
	if !sessionMgr.IsHelmController(playerID, ship.ID()) {
		t.Fatal("expected player to be helm controller of spawned ship")
	}
}

func TestSession_DisconnectHulkAndReconnection(t *testing.T) {
	clock := sim.NewFakeClock(time.Now())
	mgr := sim.NewManager(2000, clock)
	sessionMgr := sim.NewSessionManager(mgr)

	playerID := "player-uuid-1"
	ship, _ := sessionMgr.HandlePlayerJoin(playerID, "Captain Jack")
	shipID := ship.ID()

	// Player disconnects -> ship becomes Hulk
	sessionMgr.HandlePlayerDisconnect(playerID)
	if !sessionMgr.IsHulk(shipID) {
		t.Fatal("expected ship to be marked as Hulk upon disconnect")
	}

	// Reconnect within 10s -> control restored, ship is no longer Hulk
	reconnectedShip, err := sessionMgr.HandlePlayerJoin(playerID, "Captain Jack")
	if err != nil {
		t.Fatalf("failed to reconnect: %v", err)
	}
	if reconnectedShip.ID() != shipID {
		t.Fatalf("expected reconnected ship to retain ID %d, got %d", shipID, reconnectedShip.ID())
	}
	if sessionMgr.IsHulk(shipID) {
		t.Fatal("expected ship to no longer be Hulk after reconnect")
	}
}

func TestSession_HulkTimeoutDespawn(t *testing.T) {
	clock := sim.NewFakeClock(time.Now())
	mgr := sim.NewManager(2000, clock)
	sessionMgr := sim.NewSessionManager(mgr)

	playerID := "player-uuid-1"
	ship, _ := sessionMgr.HandlePlayerJoin(playerID, "Captain Jack")
	shipID := ship.ID()

	sessionMgr.HandlePlayerDisconnect(playerID)

	// Advance time past 30s hulk timeout (e.g. 35s)
	sessionMgr.StepHulks(35.0)

	// Ship should be removed from world
	if _, ok := mgr.World().GetEntity(shipID); ok {
		t.Fatal("expected ship to despawn after hulk timeout")
	}
}

func TestSession_DynamicSafeOpenSeaSpawning(t *testing.T) {
	clock := sim.NewFakeClock(time.Now())
	worldSize := float32(8000)
	mgr := sim.NewManager(worldSize, clock)
	sessionMgr := sim.NewSessionManager(mgr)

	// Configure an island in the world
	mgr.World().SetIslands([]config.Island{
		{
			Id:         1,
			Name:       "Tortuga",
			X:          4000,
			Z:          4000,
			Radius:     250,
			DockRadius: 500,
		},
	})

	// Spawn Player 1
	ship1, err := sessionMgr.HandlePlayerJoin("p1", "Captain One")
	if err != nil {
		t.Fatalf("failed to spawn player 1: %v", err)
	}

	// Verify Player 1 is not inside Tortuga's dock radius + 150m (650m)
	dx1 := ship1.X() - 4000
	dz1 := ship1.Z() - 4000
	distToIsland1 := float32(math.Hypot(float64(dx1), float64(dz1)))
	if distToIsland1 <= 650.0 {
		t.Fatalf("ship 1 spawned too close to island: dist=%f <= 650", distToIsland1)
	}

	// Spawn Player 2
	ship2, err := sessionMgr.HandlePlayerJoin("p2", "Captain Two")
	if err != nil {
		t.Fatalf("failed to spawn player 2: %v", err)
	}

	// Verify Player 2 is separated from Player 1 by at least 600m
	dx2 := ship2.X() - ship1.X()
	dz2 := ship2.Z() - ship1.Z()
	distBetweenPlayers := float32(math.Hypot(float64(dx2), float64(dz2)))
	if distBetweenPlayers < 600.0 {
		t.Fatalf("players spawned too close together: dist=%f < 600m", distBetweenPlayers)
	}
}
