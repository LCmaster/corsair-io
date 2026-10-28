package sim_test

import (
	"testing"
	"time"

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
