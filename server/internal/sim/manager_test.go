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
	time.Sleep(10 * time.Millisecond)

	if len(broadcaster.snapshots) != 1 {
		t.Fatalf("expected 1 broadcasted snapshot, got %d", len(broadcaster.snapshots))
	}
	snap := broadcaster.snapshots[0]
	if snap.Self.ShipId != ship.ID() {
		t.Fatalf("expected ship ID %d in snapshot, got %d", ship.ID(), snap.Self.ShipId)
	}
}
