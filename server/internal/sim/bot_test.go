package sim_test

import (
	"testing"
	"time"

	"github.com/LCmaster/corsair-io/server/internal/protocol"
	"github.com/LCmaster/corsair-io/server/internal/sim"
)

func TestBotManager_SpawnsTargetPopulation(t *testing.T) {
	clock := sim.NewFakeClock(time.Now())
	mgr := sim.NewManager(4000, clock)

	// Step once to trigger initial spawn
	mgr.BotManager().Step(0.05)

	if mgr.BotManager().BotCount() != sim.DefaultMaxPlayers {
		t.Fatalf("expected %d bots, got %d", sim.DefaultMaxPlayers, mgr.BotManager().BotCount())
	}

	ships := mgr.World().Ships()
	if len(ships) != sim.DefaultMaxPlayers {
		t.Fatalf("expected %d ships in world, got %d", sim.DefaultMaxPlayers, len(ships))
	}

	// Verify bots have valid coordinates, names, and gold
	for _, s := range ships {
		if s.X() < 0 || s.X() > 4000 || s.Z() < 0 || s.Z() > 4000 {
			t.Fatalf("bot ship %d spawned out of bounds at (%f, %f)", s.ID(), s.X(), s.Z())
		}
		if s.CaptainName() == "" {
			t.Fatalf("bot ship %d has empty captain name", s.ID())
		}
		if s.Gold() == 0 {
			t.Fatalf("bot ship %d has no gold cargo", s.ID())
		}
	}
}

func TestBotManager_ReplenishesSunkBots(t *testing.T) {
	clock := sim.NewFakeClock(time.Now())
	mgr := sim.NewManager(4000, clock)

	mgr.BotManager().Step(0.05)
	if mgr.BotManager().BotCount() != sim.DefaultMaxPlayers {
		t.Fatalf("expected %d bots, got %d", sim.DefaultMaxPlayers, mgr.BotManager().BotCount())
	}

	// Sink one bot by removing it from the world
	ships := mgr.World().Ships()
	victim := ships[0]
	mgr.World().RemoveEntity(victim.ID())

	// Step again: BotManager should detect the dead bot and spawn a replacement
	mgr.BotManager().Step(0.05)

	if mgr.BotManager().BotCount() != sim.DefaultMaxPlayers {
		t.Fatalf("expected population to replenish back to %d, got %d", sim.DefaultMaxPlayers, mgr.BotManager().BotCount())
	}
}

func TestBotManager_DespawnsBotWhenHumanConnectsAndBackfills(t *testing.T) {
	clock := sim.NewFakeClock(time.Now())
	mgr := sim.NewManager(4000, clock)
	mgr.SetMaxPlayers(8) // Set test capacity to 8 total players

	// Initial step: with 0 humans, 8 bots should spawn
	mgr.BotManager().Step(0.05)
	if mgr.BotManager().BotCount() != 8 {
		t.Fatalf("expected 8 bots initially, got %d", mgr.BotManager().BotCount())
	}

	// 1. Human player 1 joins
	humanShip1, err := mgr.SessionManager().HandlePlayerJoin("p1", "Captain Player 1")
	if err != nil {
		t.Fatalf("failed to join player 1: %v", err)
	}
	mgr.RegisterClient(humanShip1.ID(), func(*protocol.MsgWorldSnapshotPayload) {})

	// Step sim: BotManager should detect 1 human player and reduce bot count to 7 (8 - 1)
	mgr.BotManager().Step(0.05)
	if mgr.BotManager().BotCount() != 7 {
		t.Fatalf("expected 7 bots after 1 player joined, got %d", mgr.BotManager().BotCount())
	}
	// Total ships in world must equal maxPlayers (8)
	if len(mgr.World().Ships()) != 8 {
		t.Fatalf("expected exactly 8 ships (7 bots + 1 human), got %d", len(mgr.World().Ships()))
	}

	// 2. Human player 2 joins
	humanShip2, err := mgr.SessionManager().HandlePlayerJoin("p2", "Captain Player 2")
	if err != nil {
		t.Fatalf("failed to join player 2: %v", err)
	}
	mgr.RegisterClient(humanShip2.ID(), func(*protocol.MsgWorldSnapshotPayload) {})

	mgr.BotManager().Step(0.05)
	if mgr.BotManager().BotCount() != 6 {
		t.Fatalf("expected 6 bots after 2 players joined, got %d", mgr.BotManager().BotCount())
	}
	if len(mgr.World().Ships()) != 8 {
		t.Fatalf("expected exactly 8 ships (6 bots + 2 humans), got %d", len(mgr.World().Ships()))
	}

	// 3. Human player 1 disconnects
	mgr.UnregisterClient(humanShip1.ID())
	mgr.SessionManager().HandlePlayerDisconnect("p1")

	// Step sim: BotManager should backfill 1 bot, bringing bot count back up to 7 (8 - 1)
	mgr.BotManager().Step(0.05)
	if mgr.BotManager().BotCount() != 7 {
		t.Fatalf("expected 7 bots after 1 player left, got %d", mgr.BotManager().BotCount())
	}
}

func TestBotManager_NavigatesAndMoves(t *testing.T) {
	clock := sim.NewFakeClock(time.Now())
	mgr := sim.NewManager(4000, clock)

	mgr.BotManager().Step(0.05)
	ships := mgr.World().Ships()
	firstShip := ships[0]
	startX, startZ := firstShip.X(), firstShip.Z()

	// Step simulation physics for 2.0 seconds
	for i := 0; i < 40; i++ {
		mgr.BotManager().Step(0.05)
		sim.StepShipKinematics(firstShip, 0.05)
	}

	// Ship should have moved away from its starting position
	dx := firstShip.X() - startX
	dz := firstShip.Z() - startZ
	dist := dx*dx + dz*dz
	if dist < 1.0 {
		t.Fatalf("expected bot ship to have sailed, but remained at (%f, %f)", firstShip.X(), firstShip.Z())
	}
}
