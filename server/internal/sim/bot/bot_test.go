package bot_test

import (
	"github.com/LCmaster/corsair-io/server/internal/sim/bot"
	"github.com/LCmaster/corsair-io/server/internal/sim/physics"
	"math"
	"testing"
	"time"

	"github.com/LCmaster/corsair-io/server/internal/config"
	"github.com/LCmaster/corsair-io/server/internal/protocol"
	"github.com/LCmaster/corsair-io/server/internal/sim"
)

func TestBotManager_SpawnsTargetPopulation(t *testing.T) {
	clock := sim.NewFakeClock(time.Now())
	mgr := sim.NewManager(4000, clock)

	// Step once to trigger initial spawn
	mgr.BotManager().Step(0.05)

	if mgr.BotManager().BotCount() != bot.DefaultMaxPlayers {
		t.Fatalf("expected %d bots, got %d", bot.DefaultMaxPlayers, mgr.BotManager().BotCount())
	}

	ships := mgr.World().Ships()
	if len(ships) == 0 || len(ships) > bot.DefaultMaxPlayers {
		t.Fatalf("expected between 1 and %d ships in world, got %d", bot.DefaultMaxPlayers, len(ships))
	}

	// Verify bots have valid coordinates, names, crew sizes within capacity, and gold
	totalCrew := 0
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
		if s.CrewCount() < 1 || s.CrewCount() > int(s.CrewCapacity()) {
			t.Fatalf("bot ship %d variant %d crew count %d exceeds capacity %d", s.ID(), s.ShipVariant(), s.CrewCount(), s.CrewCapacity())
		}
		totalCrew += s.CrewCount()
	}
	if totalCrew != bot.DefaultMaxPlayers {
		t.Fatalf("expected sum of crew across all ships to equal %d, got %d", bot.DefaultMaxPlayers, totalCrew)
	}
}

func TestBotManager_CrewCapacitiesAndVaryingSizes(t *testing.T) {
	clock := sim.NewFakeClock(time.Now())
	mgr := sim.NewManager(4000, clock)
	mgr.BotManager().Step(0.05)

	ships := mgr.World().Ships()
	hasMultiCrew := false

	for _, s := range ships {
		cap := s.CrewCapacity()
		count := s.CrewCount()

		switch s.ShipVariant() {
		case 0: // Survival Raft
			if cap != 1 {
				t.Fatalf("expected raft capacity 1, got %d", cap)
			}
			if count != 1 {
				t.Fatalf("expected raft crew size 1, got %d", count)
			}
		case 1, 2: // Sloops
			if cap != 2 {
				t.Fatalf("expected sloop capacity 2, got %d", cap)
			}
			if count < 1 || count > 2 {
				t.Fatalf("expected sloop crew size between 1 and 2, got %d", count)
			}
		case 3, 4: // Brigs
			if cap != 4 {
				t.Fatalf("expected brig capacity 4, got %d", cap)
			}
			if count < 1 || count > 4 {
				t.Fatalf("expected brig crew size between 1 and 4, got %d", count)
			}
		case 5, 6: // Galleons
			if cap != 6 {
				t.Fatalf("expected galleon capacity 6, got %d", cap)
			}
			if count < 1 || count > 6 {
				t.Fatalf("expected galleon crew size between 1 and 6, got %d", count)
			}
		}

		if count > 1 {
			hasMultiCrew = true
		}
	}

	if !hasMultiCrew {
		t.Fatalf("expected at least one ship to have shared crew (>1 members)")
	}
}

func TestBotManager_ReplenishesSunkBots(t *testing.T) {
	clock := sim.NewFakeClock(time.Now())
	mgr := sim.NewManager(4000, clock)

	mgr.BotManager().Step(0.05)
	if mgr.BotManager().BotCount() != bot.DefaultMaxPlayers {
		t.Fatalf("expected %d bots, got %d", bot.DefaultMaxPlayers, mgr.BotManager().BotCount())
	}

	// Sink one bot by removing it from the world
	ships := mgr.World().Ships()
	victim := ships[0]
	mgr.World().RemoveEntity(victim.ID())

	// Step again: BotManager should detect the dead bot and spawn a replacement
	mgr.BotManager().Step(0.05)

	if mgr.BotManager().BotCount() != bot.DefaultMaxPlayers {
		t.Fatalf("expected population to replenish back to %d, got %d", bot.DefaultMaxPlayers, mgr.BotManager().BotCount())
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
	// Total players in world (bots + humans) must equal maxPlayers (8)
	totalPlayers := mgr.BotManager().BotCount() + mgr.HumanPlayerCount()
	if totalPlayers != 8 {
		t.Fatalf("expected exactly 8 total players (7 bots + 1 human), got %d", totalPlayers)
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
	totalPlayers2 := mgr.BotManager().BotCount() + mgr.HumanPlayerCount()
	if totalPlayers2 != 8 {
		t.Fatalf("expected exactly 8 total players (6 bots + 2 humans), got %d", totalPlayers2)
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
		physics.StepShipKinematics(firstShip, 0.05)
	}

	// Ship should have moved away from its starting position
	dx := firstShip.X() - startX
	dz := firstShip.Z() - startZ
	dist := dx*dx + dz*dz
	if dist < 1.0 {
		t.Fatalf("expected bot ship to have sailed, but remained at (%f, %f)", firstShip.X(), firstShip.Z())
	}
}

func TestBotManager_ArchetypesAggro(t *testing.T) {
	clock := sim.NewFakeClock(time.Now())
	mgr := sim.NewManager(4000, clock)
	mgr.SetMaxPlayers(1) // 1 bot slot
	mgr.BotManager().Step(0.05)

	ships := mgr.World().Ships()
	botShip := ships[0]
	botShip.SetPos(500, 500)
	mgr.Grid().Update(botShip.ID(), 500, 500)

	// Create a player ship 100m away at (500, 600)
	playerShip := mgr.World().NewShip(999, "Human Player", 500, 600)
	mgr.World().AddEntity(playerShip)
	mgr.Grid().Insert(playerShip.ID(), 500, 600)

	// 1. Trader Bot: Should NOT aggro at 100m
	mgr.BotManager().SetBotArchetype(botShip.ID(), bot.BotArchetypeTrader)
	// Run 10 ticks to let decision timer fire
	for i := 0; i < 10; i++ {
		mgr.BotManager().Step(0.05)
	}
	_, targetID, _ := mgr.BotManager().BotRecord(botShip.ID())
	if targetID != 0 {
		t.Fatalf("expected Trader not to aggro at 100m, got target %d", targetID)
	}

	// 2. Patrol Bot: Aggro range is 80m. At 100m, should NOT aggro.
	mgr.BotManager().SetBotArchetype(botShip.ID(), bot.BotArchetypePatrol)
	for i := 0; i < 10; i++ {
		mgr.BotManager().Step(0.05)
	}
	_, targetID, _ = mgr.BotManager().BotRecord(botShip.ID())
	if targetID != 0 {
		t.Fatalf("expected Patrol not to aggro at 100m (aggro range is 80m), got target %d", targetID)
	}

	// 3. Corsair Bot: Aggro range is 120m. At 100m, SHOULD aggro!
	mgr.BotManager().SetBotArchetype(botShip.ID(), bot.BotArchetypeCorsair)
	for i := 0; i < 10; i++ {
		mgr.BotManager().Step(0.05)
	}
	_, targetID, _ = mgr.BotManager().BotRecord(botShip.ID())
	if targetID != playerShip.ID() {
		t.Fatalf("expected Corsair to aggro player at 100m (aggro range is 120m), got target %d", targetID)
	}
}

func TestBotManager_DeAggroLeash(t *testing.T) {
	clock := sim.NewFakeClock(time.Now())
	mgr := sim.NewManager(4000, clock)
	mgr.SetMaxPlayers(1)
	mgr.BotManager().Step(0.05)

	ships := mgr.World().Ships()
	botShip := ships[0]
	botShip.SetPos(500, 500)
	mgr.Grid().Update(botShip.ID(), 500, 500)

	// Player is close at 80m (in aggro range for Corsair)
	playerShip := mgr.World().NewShip(999, "Human Player", 500, 580)
	mgr.World().AddEntity(playerShip)
	mgr.Grid().Insert(playerShip.ID(), 500, 580)

	mgr.BotManager().SetBotArchetype(botShip.ID(), bot.BotArchetypeCorsair)
	for i := 0; i < 10; i++ {
		mgr.BotManager().Step(0.05)
	}
	_, targetID, _ := mgr.BotManager().BotRecord(botShip.ID())
	if targetID != playerShip.ID() {
		t.Fatalf("expected Corsair to aggro at 80m, got %d", targetID)
	}

	// Player flees beyond leash range (175m) to (500, 750) -> distance is 250m
	playerShip.SetPos(500, 750)
	mgr.Grid().Update(playerShip.ID(), 500, 750)

	// Step simulation: Corsair should de-aggro and clear combatTargetID
	for i := 0; i < 10; i++ {
		mgr.BotManager().Step(0.05)
	}
	_, targetID, _ = mgr.BotManager().BotRecord(botShip.ID())
	if targetID != 0 {
		t.Fatalf("expected Corsair to de-aggro when player opened distance to 250m (> 175m leash), got %d", targetID)
	}
}

func TestBotManager_TraderFleesWhenAttacked(t *testing.T) {
	clock := sim.NewFakeClock(time.Now())
	mgr := sim.NewManager(4000, clock)
	mgr.SetMaxPlayers(1)
	mgr.BotManager().Step(0.05)

	ships := mgr.World().Ships()
	botShip := ships[0]
	botShip.SetPos(500, 500)
	mgr.Grid().Update(botShip.ID(), 500, 500)

	mgr.BotManager().SetBotArchetype(botShip.ID(), bot.BotArchetypeTrader)

	// Attacker ship at (500, 550) - 50m North (+Z)
	attacker := mgr.World().NewShip(888, "Attacker", 500, 550)
	mgr.World().AddEntity(attacker)
	mgr.Grid().Insert(attacker.ID(), 500, 550)

	// Simulate attacker hitting bot: set combat lockout & last attacker
	botShip.SetCombatLockout(10.0)
	botShip.SetLastAttackerID(attacker.ID())

	for i := 0; i < 40; i++ {
		mgr.BotManager().Step(0.05)
		physics.StepShipKinematics(botShip, 0.05)
	}

	// Trader should have throttle set to 4 (Fast Sails fleeing)
	if botShip.Throttle() != 4 {
		t.Fatalf("expected fleeing trader to set throttle to 4, got %d", botShip.Throttle())
	}

	// Heading should have turned away from 0 (North) towards South (pi / -pi)
	if math.Abs(float64(botShip.Heading())) < 0.5 {
		t.Fatalf("expected fleeing trader to turn away from attacker, got heading %f", botShip.Heading())
	}
}

func TestBotManager_LivingTradeLanesAndPatrols(t *testing.T) {
	clock := sim.NewFakeClock(time.Now())
	mgr := sim.NewManager(8000, clock)

	// Add 2 test islands
	mgr.World().SetIslands([]config.Island{
		{
			Id:         1,
			Name:       "Port Royal",
			X:          2000,
			Z:          2000,
			Radius:     200,
			DockRadius: 350,
		},
		{
			Id:         2,
			Name:       "Tortuga",
			X:          5000,
			Z:          2000,
			Radius:     200,
			DockRadius: 350,
		},
	})

	mgr.SetMaxPlayers(12)
	mgr.BotManager().Step(0.05)

	if mgr.BotManager().BotCount() != 12 {
		t.Fatalf("expected 12 bots, got %d", mgr.BotManager().BotCount())
	}

	// Verify ships have varied variants and valid coordinates
	for _, ship := range mgr.World().Ships() {
		if ship.Health() == 0 {
			t.Fatalf("bot ship %d spawned with 0 HP", ship.ID())
		}
		if ship.X() < 0 || ship.X() > 8000 || ship.Z() < 0 || ship.Z() > 8000 {
			t.Fatalf("bot ship %d out of bounds at (%f, %f)", ship.ID(), ship.X(), ship.Z())
		}
	}

	// Step simulation for 5 seconds: bots should steer and sail
	for i := 0; i < 100; i++ {
		mgr.BotManager().Step(0.05)
		for _, s := range mgr.World().Ships() {
			physics.StepShipKinematics(s, 0.05)
		}
	}
}

func TestBotManager_CrewAggressivenessScaling(t *testing.T) {
	clock := sim.NewFakeClock(time.Now())
	mgr := sim.NewManager(4000, clock)
	mgr.SetMaxPlayers(1)
	mgr.BotManager().Step(0.05)

	ships := mgr.World().Ships()
	botShip := ships[0]
	botShip.SetPos(1000, 1000)
	mgr.Grid().Update(botShip.ID(), 1000, 1000)
	mgr.BotManager().SetBotArchetype(botShip.ID(), bot.BotArchetypeCorsair)

	// Add 3 crew members so total crew is 4 (CrewCapacity 4 -> +30m aggro bonus, total 150m)
	botShip.SetShipVariant(3) // Raider Brig (Capacity 4)
	botShip.AddCrewMember("Mate 1")
	botShip.AddCrewMember("Mate 2")
	botShip.AddCrewMember("Mate 3")

	// Target at 140m away: (1000, 1140)
	// Base aggro is 120m, but with 4 crew members aggro is 120 + 30 = 150m!
	playerShip := mgr.World().NewShip(999, "Target", 1000, 1140)
	mgr.World().AddEntity(playerShip)
	mgr.Grid().Insert(playerShip.ID(), 1000, 1140)

	for i := 0; i < 10; i++ {
		mgr.BotManager().Step(0.05)
	}
	_, targetID, exists := mgr.BotManager().BotRecord(botShip.ID())
	if !exists || targetID != 999 {
		t.Fatalf("expected 4-crew Corsair with 150m aggro range to acquire target at 140m, got targetID=%d", targetID)
	}
}

func TestBotManager_SimultaneousVolley(t *testing.T) {
	clock := sim.NewFakeClock(time.Now())
	mgr := sim.NewManager(4000, clock)
	mgr.SetMaxPlayers(6)
	mgr.BotManager().Step(0.05)

	ships := mgr.World().Ships()
	botShip := ships[0]
	botShip.SetShipVariant(5) // War Galleon (Capacity: 6)
	botShip.SetPos(1000, 1000)
	mgr.Grid().Update(botShip.ID(), 1000, 1000)
	mgr.BotManager().SetBotArchetype(botShip.ID(), bot.BotArchetypeCorsair)

	// Ensure all 6 crew slots are filled and off cooldown
	for botShip.CrewCount() < 6 {
		botShip.AddCrewMember("Gunner")
	}
	for i := 0; i < 6; i++ {
		botShip.SetCrewCooldown(i, 0)
	}

	// Place an enemy 40m directly starboard (1040, 1000)
	target := mgr.World().NewShip(888, "Enemy", 1040, 1000)
	mgr.World().AddEntity(target)
	mgr.Grid().Insert(target.ID(), 1040, 1000)

	// Step sim to engage in combat (let decision timer fire)
	for i := 0; i < 10; i++ {
		mgr.BotManager().Step(0.05)
		if len(mgr.World().Projectiles()) > 0 {
			break
		}
	}

	projectiles := mgr.World().Projectiles()
	if len(projectiles) != 6 {
		t.Fatalf("expected Galleon with 6 gunners to fire 6 simultaneous cannonballs, got %d", len(projectiles))
	}
	for _, p := range projectiles {
		if p.SourceID() != botShip.ID() {
			t.Fatalf("expected projectile owner to be botShip %d, got %d", botShip.ID(), p.SourceID())
		}
	}
}

func TestBotManager_MultiTargetEngagement(t *testing.T) {
	clock := sim.NewFakeClock(time.Now())
	mgr := sim.NewManager(4000, clock)
	mgr.SetMaxPlayers(2)
	mgr.BotManager().Step(0.05)

	ships := mgr.World().Ships()
	botShip := ships[0]
	botShip.SetShipVariant(1) // Sloop (Capacity: 2)
	botShip.SetPos(1000, 1000)
	mgr.Grid().Update(botShip.ID(), 1000, 1000)
	mgr.BotManager().SetBotArchetype(botShip.ID(), bot.BotArchetypeCorsair)

	for botShip.CrewCount() < 2 {
		botShip.AddCrewMember("Mate")
	}
	for i := 0; i < 2; i++ {
		botShip.SetCrewCooldown(i, 0)
	}

	// Flanked by 2 enemies:
	// Enemy 1 at (1040, 1000) - Starboard
	// Enemy 2 at (960, 1000) - Port
	e1 := mgr.World().NewShip(701, "EnemyPort", 960, 1000)
	e2 := mgr.World().NewShip(702, "EnemyStarboard", 1040, 1000)
	mgr.World().AddEntity(e1)
	mgr.World().AddEntity(e2)
	mgr.Grid().Insert(e1.ID(), 960, 1000)
	mgr.Grid().Insert(e2.ID(), 1040, 1000)

	for i := 0; i < 10; i++ {
		mgr.BotManager().Step(0.05)
		if len(mgr.World().Projectiles()) > 0 {
			break
		}
	}

	projectiles := mgr.World().Projectiles()
	if len(projectiles) != 2 {
		t.Fatalf("expected 2 projectiles from dual-gunner sloop, got %d", len(projectiles))
	}

	// Verify both directions were targeted (one towards +X, one towards -X)
	hasPort := false
	hasStarboard := false
	for _, p := range projectiles {
		if p.TargetX() > 1000 {
			hasStarboard = true
		} else if p.TargetX() < 1000 {
			hasPort = true
		}
	}

	if !hasPort || !hasStarboard {
		t.Fatalf("expected dual gunners to target both port (%v) and starboard (%v) adversaries", hasPort, hasStarboard)
	}
}
