package sim_test

import (
	"testing"
	"time"

	"github.com/LCmaster/corsair-io/server/internal/protocol"
	"github.com/LCmaster/corsair-io/server/internal/sim"
)

type mockBroadcaster struct {
	snapshots []*protocol.MsgWorldSnapshotPayload
}

func (m *mockBroadcaster) SendSnapshot(snap *protocol.MsgWorldSnapshotPayload) {
	m.snapshots = append(m.snapshots, snap)
}

func TestSimulationManager_TickAndBroadcast(t *testing.T) {
	clock := sim.NewFakeClock(time.Now())
	mgr := sim.NewManager(2000, clock)

	ship := mgr.World().NewShip(mgr.World().AllocID(), "Captain", 100, 100)
	mgr.World().AddEntity(ship)

	broadcaster := &mockBroadcaster{}
	mgr.RegisterClient(ship.ID(), broadcaster.SendSnapshot)

	mgr.Start()
	defer mgr.Stop()

	// Advance 50ms (1 tick)
	clock.Advance(50 * time.Millisecond)
	for i := 0; i < 20 && len(broadcaster.snapshots) == 0; i++ {
		time.Sleep(5 * time.Millisecond)
	}

	if len(broadcaster.snapshots) != 1 {
		t.Fatalf("expected 1 broadcasted snapshot, got %d", len(broadcaster.snapshots))
	}
	snap := broadcaster.snapshots[0]
	if snap.Self.ShipId != ship.ID() {
		t.Fatalf("expected ship ID %d in snapshot, got %d", ship.ID(), snap.Self.ShipId)
	}
}

func TestSimulationManager_DispatchesCombatEventsAndDeadSnapshot(t *testing.T) {
	clock := sim.NewFakeClock(time.Now())
	mgr := sim.NewManager(2000, clock)

	attackerShip := mgr.World().NewShip(mgr.World().AllocID(), "Attacker", 100, 100)
	victimShip := mgr.World().NewShip(mgr.World().AllocID(), "Victim", 105, 100)
	mgr.World().AddEntity(attackerShip)
	mgr.World().AddEntity(victimShip)
	mgr.Grid().Insert(attackerShip.ID(), attackerShip.X(), attackerShip.Z())
	mgr.Grid().Insert(victimShip.ID(), victimShip.X(), victimShip.Z())

	var victimEvents []*protocol.MsgCombatEventPayload
	var victimSnapshots []*protocol.MsgWorldSnapshotPayload

	mgr.RegisterClient(victimShip.ID(), func(snap *protocol.MsgWorldSnapshotPayload) {
		victimSnapshots = append(victimSnapshots, snap)
	})
	mgr.RegisterEventSink(victimShip.ID(), func(ev *protocol.MsgCombatEventPayload) {
		victimEvents = append(victimEvents, ev)
	})

	// Record a ShipSunk combat event and dead ship record
	mgr.World().RecordEvent(protocol.MsgCombatEventPayload{
		EventType: protocol.CombatEventShipSunk,
		SourceId:  attackerShip.ID(),
		TargetId:  victimShip.ID(),
		X:         victimShip.X(),
		Z:         victimShip.Z(),
	})
	mgr.World().RecordDeadShip(victimShip.ID(), victimShip.X(), victimShip.Z(), victimShip.Heading(), victimShip.MaxHealth())
	mgr.World().RemoveEntity(victimShip.ID())

	mgr.Start()
	defer mgr.Stop()

	// Advance 1 tick
	clock.Advance(50 * time.Millisecond)
	for i := 0; i < 20 && len(victimEvents) == 0; i++ {
		time.Sleep(5 * time.Millisecond)
	}

	// 1. Victim should receive the ShipSunk combat event!
	if len(victimEvents) != 1 {
		t.Fatalf("expected 1 combat event for victim, got %d", len(victimEvents))
	}
	if victimEvents[0].EventType != protocol.CombatEventShipSunk {
		t.Fatalf("expected CombatEventShipSunk (0x02), got 0x%02x", victimEvents[0].EventType)
	}
	if victimEvents[0].TargetId != victimShip.ID() {
		t.Fatalf("expected target ID %d, got %d", victimShip.ID(), victimEvents[0].TargetId)
	}

	// 2. Victim should continue receiving snapshots with Health == 0 while dead!
	if len(victimSnapshots) != 1 {
		t.Fatalf("expected 1 dead snapshot for victim, got %d", len(victimSnapshots))
	}
	if victimSnapshots[0].Self.Health != 0 {
		t.Fatalf("expected Self.Health to be 0 in dead snapshot, got %d", victimSnapshots[0].Self.Health)
	}
	if victimSnapshots[0].Self.ShipId != victimShip.ID() {
		t.Fatalf("expected Self.ShipId %d in dead snapshot, got %d", victimShip.ID(), victimSnapshots[0].Self.ShipId)
	}
}
