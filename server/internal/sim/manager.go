package sim

import (
	"sync"

	"github.com/LCmaster/corsair-io/server/internal/protocol"
)

// SnapshotSink is a callback that delivers a built snapshot to a client connection.
type SnapshotSink func(snap *protocol.MsgWorldSnapshotPayload)

// Manager coordinates the world, spatial indexing, tick loop, and client snapshot streaming.
type Manager struct {
	world      *World
	grid       *SpatialGrid
	builder    *SnapshotBuilder
	loop       *Loop
	sessionMgr *SessionManager
	mu         sync.RWMutex
	clients    map[uint32]SnapshotSink
	worldSize  float32
}

// NewManager constructs a simulation Manager with the given world size and Clock.
func NewManager(worldSize float32, clock Clock) *Manager {
	grid := NewSpatialGrid(100.0)
	builder := NewSnapshotBuilder(grid, 500.0)
	world := NewWorld(worldSize)

	m := &Manager{
		world:     world,
		grid:      grid,
		builder:   builder,
		clients:   make(map[uint32]SnapshotSink),
		worldSize: worldSize,
	}

	m.sessionMgr = NewSessionManager(m)
	m.loop = NewLoop(clock, m.step)
	return m
}

// World returns the simulation world.
func (m *Manager) World() *World {
	return m.world
}

// Grid returns the spatial hash grid.
func (m *Manager) Grid() *SpatialGrid {
	return m.grid
}

// SessionManager returns the session manager.
func (m *Manager) SessionManager() *SessionManager {
	return m.sessionMgr
}

// Start launches the simulation tick loop.
func (m *Manager) Start() {
	m.loop.Start()
}

// Stop gracefully stops the simulation tick loop.
func (m *Manager) Stop() {
	m.loop.Stop()
}

// RegisterClient associates a player's ship ID with a snapshot delivery callback.
func (m *Manager) RegisterClient(shipID uint32, sink SnapshotSink) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.clients[shipID] = sink
}

// UnregisterClient removes a player's snapshot sink.
func (m *Manager) UnregisterClient(shipID uint32) {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.clients, shipID)
}

func (m *Manager) step(tick uint64, dt float32) {
	ships := m.world.Ships()

	// 1. Ship kinematics integration & boundary clamping
	for _, ship := range ships {
		StepShipKinematics(ship, dt)
		StepShipCooldowns(ship, dt)
		ClampWorldBounds(ship, m.worldSize)
		m.grid.Update(ship.ID(), ship.X(), ship.Z())
	}

	// 2. Circle-circle ship collisions
	ResolveShipCollisions(ships)

	// 3. Projectile ballistics
	StepProjectiles(m.world, dt)
	for _, p := range m.world.Projectiles() {
		m.grid.Update(p.ID(), p.X(), p.Z())
	}

	// 4. Crates decay and hook reeling
	StepCrates(m.world, dt)
	ResolveHookContention(m.world, ships)
	StepHooks(m.world, dt)

	// 5. Hulk timers and disconnect cleanup
	m.sessionMgr.StepHulks(dt)

	// 6. Broadcast snapshots to registered clients
	m.mu.RLock()
	defer m.mu.RUnlock()

	tick32 := uint32(tick)
	for shipID, sink := range m.clients {
		entity, ok := m.world.GetEntity(shipID)
		if !ok || entity.Type() != EntityShip {
			continue
		}
		ship := entity.(*ShipEntity)
		snap := m.builder.BuildSnapshot(m.world, ship, tick32)
		sink(snap)
	}
}
