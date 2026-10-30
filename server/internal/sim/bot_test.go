package sim_test

import (
	"testing"
	"time"

	"github.com/LCmaster/corsair-io/server/internal/sim"
)

func TestBotManager_SpawnsTargetPopulation(t *testing.T) {
	clock := sim.NewFakeClock(time.Now())
	mgr := sim.NewManager(4000, clock)

	// Step once to trigger initial spawn
	mgr.BotManager().Step(0.05)

	if mgr.BotManager().BotCount() != sim.DefaultTargetBots {
		t.Fatalf("expected %d bots, got %d", sim.DefaultTargetBots, mgr.BotManager().BotCount())
	}

	ships := mgr.World().Ships()
	if len(ships) < sim.DefaultTargetBots {
		t.Fatalf("expected at least %d ships in world, got %d", sim.DefaultTargetBots, len(ships))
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
	if mgr.BotManager().BotCount() != sim.DefaultTargetBots {
		t.Fatalf("expected %d bots, got %d", sim.DefaultTargetBots, mgr.BotManager().BotCount())
	}

	// Sink one bot by removing it from the world
	ships := mgr.World().Ships()
	victim := ships[0]
	mgr.World().RemoveEntity(victim.ID())

	// Step again: BotManager should detect the dead bot and spawn a replacement
	mgr.BotManager().Step(0.05)

	if mgr.BotManager().BotCount() != sim.DefaultTargetBots {
		t.Fatalf("expected population to replenish back to %d, got %d", sim.DefaultTargetBots, mgr.BotManager().BotCount())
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

