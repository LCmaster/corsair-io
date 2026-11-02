package sim

import (
	"github.com/LCmaster/corsair-io/server/internal/sim/physics"
	"github.com/LCmaster/corsair-io/server/internal/sim/economy"
	"github.com/LCmaster/corsair-io/server/internal/sim/entity"
	"github.com/LCmaster/corsair-io/server/internal/sim/spatial"
	"sort"
	"sync"
	"time"

	"github.com/LCmaster/corsair-io/server/internal/config"
	"github.com/LCmaster/corsair-io/server/internal/protocol"
	"github.com/LCmaster/corsair-io/server/internal/sim/bot"
)

// SnapshotSink is a callback that delivers a built snapshot to a client connection.
type SnapshotSink func(snap *protocol.MsgWorldSnapshotPayload)

// EventSink is a callback that delivers combat events to a client connection.
type EventSink func(ev *protocol.MsgCombatEventPayload)

// Manager coordinates the world, spatial indexing, tick loop, and client snapshot streaming.
type Manager struct {
	world          *World
	grid           *spatial.SpatialGrid
	builder        *SnapshotBuilder
	loop           *Loop
	sessionMgr     *SessionManager
	crateSpawner   *CrateSpawner
	botMgr         *bot.BotManager
	maxPlayers     int
	mu             sync.RWMutex
	clients        map[uint32]SnapshotSink
	eventSinks     map[uint32]EventSink
	worldSize      float32
	tickDurations  []time.Duration
	tickDurationMu sync.RWMutex
}

// NewManager constructs a simulation Manager with the given world size and Clock.
func NewManager(worldSize float32, clock Clock) *Manager {
	grid := spatial.NewSpatialGrid(100.0)
	builder := NewSnapshotBuilder(grid, DetectionRadius)
	world := NewWorld(worldSize)

	spawner := NewCrateSpawner(TargetAmbientCrates, DefaultGoldenCrateIntervalSec)
	spawner.SetTimer(DefaultGoldenCrateIntervalSec - 5.0)

	m := &Manager{
		world:         world,
		grid:          grid,
		builder:       builder,
		crateSpawner:  spawner,
		clients:       make(map[uint32]SnapshotSink),
		eventSinks:    make(map[uint32]EventSink),
		worldSize:     worldSize,
		tickDurations: make([]time.Duration, 0, 1024),
		maxPlayers:    bot.DefaultMaxPlayers,
	}

	m.sessionMgr = NewSessionManager(m)
	m.botMgr = bot.NewBotManager(m, bot.DefaultMaxPlayers)
	m.loop = NewLoop(clock, m.step)
	return m
}

// World returns the simulation world.
func (m *Manager) World() *World {
	return m.world
}

// CrateSpawner returns the ambient and golden crate spawner.
func (m *Manager) CrateSpawner() *CrateSpawner {
	return m.crateSpawner
}

// Grid returns the spatial hash grid.
func (m *Manager) Grid() *spatial.SpatialGrid {
	return m.grid
}

// SessionManager returns the session manager.
func (m *Manager) SessionManager() *SessionManager {
	return m.sessionMgr
}

// BotManager returns the AI bot population manager.
func (m *Manager) BotManager() *bot.BotManager {
	return m.botMgr
}

// SetMaxPlayers updates the maximum players capacity and syncs with bot.BotManager.
func (m *Manager) SetMaxPlayers(max int) {
	if max <= 0 {
		max = bot.DefaultMaxPlayers
	}
	m.mu.Lock()
	m.maxPlayers = max
	m.mu.Unlock()
	if m.botMgr != nil {
		m.botMgr.SetMaxCapacity(max)
	}
}

// MaxPlayers returns the maximum player capacity.
func (m *Manager) MaxPlayers() int {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.maxPlayers
}

// HumanPlayerCount returns the number of active human player connections.
func (m *Manager) HumanPlayerCount() int {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return len(m.clients)
}

// Vec2 represents a 2D coordinate in world space.
type Vec2 = bot.Vec2

// HumanPlayerPositions returns coordinates of all active human player ships.
func (m *Manager) HumanPlayerPositions() []Vec2 {
	m.mu.RLock()
	defer m.mu.RUnlock()

	positions := make([]Vec2, 0, len(m.clients))
	for shipID := range m.clients {
		if ent, ok := m.world.GetEntity(shipID); ok && ent.Type() == entity.EntityShip {
			positions = append(positions, Vec2{X: ent.X(), Z: ent.Z()})
		}
	}
	return positions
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

// RegisterEventSink associates a player's ship ID with a combat event callback.
func (m *Manager) RegisterEventSink(shipID uint32, sink EventSink) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.eventSinks[shipID] = sink
}

// UnregisterClient removes a player's snapshot and event sinks.
func (m *Manager) UnregisterClient(shipID uint32) {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.clients, shipID)
	delete(m.eventSinks, shipID)
}

// P99TickDuration computes the 99th percentile of recorded tick execution durations,
// excluding initial initialization/warmup ticks.
func (m *Manager) P99TickDuration() time.Duration {
	m.tickDurationMu.RLock()
	defer m.tickDurationMu.RUnlock()

	n := len(m.tickDurations)
	if n < 5 {
		return 0
	}

	durations := m.tickDurations[3:]
	n = len(durations)

	cpy := make([]time.Duration, n)
	copy(cpy, durations)
	sort.Slice(cpy, func(i, j int) bool {
		return cpy[i] < cpy[j]
	})

	idx := int(float64(n-1) * 0.99)
	if idx >= n {
		idx = n - 1
	}
	return cpy[idx]
}

// Loop returns the underlying simulation loop.
func (m *Manager) Loop() *Loop {
	return m.loop
}

// TickCount returns the total ticks executed by the loop.
func (m *Manager) TickCount() uint64 {
	return m.loop.Tick()
}

func (m *Manager) step(tick uint64, dt float32) {
	start := time.Now()
	defer func() {
		dur := time.Since(start)
		m.tickDurationMu.Lock()
		m.tickDurations = append(m.tickDurations, dur)
		m.tickDurationMu.Unlock()
	}()

	// 0. Autonomous AI bots update & population maintenance
	if m.botMgr != nil {
		m.botMgr.Step(dt)
	}

	ships := m.world.Ships()

	// 1. Ship kinematics integration & boundary clamping
	for _, ship := range ships {
		physics.StepShipKinematics(ship, dt)
		StepShipCooldowns(ship, dt)
		physics.ClampWorldBounds(ship, m.worldSize)
		m.grid.Update(ship.ID(), ship.X(), ship.Z())
	}
	economy.StepDocking(m.world.Islands(), m.world.Ships(), dt)

	// 2. Static island collisions & circle-circle ship collisions
	islands := m.world.Islands()
	physics.ResolveIslandCollisions(ships, islands)
	physics.ResolveShipCollisions(ships)

	// 3. Projectile ballistics
	StepProjectiles(m.world, dt)
	for _, p := range m.world.Projectiles() {
		m.grid.Update(p.ID(), p.X(), p.Z())
	}

	// 4. Crates decay, ocean drift, spawning, and hook reeling
	StepCrates(m.world, dt)
	if m.crateSpawner != nil {
		m.crateSpawner.Step(m.world, dt)
	}
	for _, c := range m.world.Crates() {
		physics.ClampCrateBounds(c, m.worldSize)
		m.grid.Update(c.ID(), c.X(), c.Z())
	}
	ResolveHookContention(m.world, ships)
	StepHooks(m.world, dt)

	// 5. Hulk timers and disconnect cleanup
	m.sessionMgr.StepHulks(dt)

	// 6. Drain and broadcast combat events to participants and nearby observers
	events := m.world.DrainEvents()
	if len(events) > 0 {
		m.mu.RLock()
		for _, ev := range events {
			evCopy := ev
			for clientShipID, evSink := range m.eventSinks {
				// Deliver immediately if client is target or source
				if clientShipID == ev.TargetId || clientShipID == ev.SourceId {
					evSink(&evCopy)
					continue
				}
				// Deliver to observers in detection range
				if entity, ok := m.world.GetEntity(clientShipID); ok {
					dx := entity.X() - ev.X
					dz := entity.Z() - ev.Z
					if dx*dx+dz*dz <= DetectionRadius*DetectionRadius {
						evSink(&evCopy)
					}
				}
			}
		}
		m.mu.RUnlock()
	}

	// 7. Broadcast snapshots to registered clients
	m.mu.RLock()
	defer m.mu.RUnlock()

	tick32 := uint32(tick)
	for shipID, sink := range m.clients {
		ent, ok := m.world.GetEntity(shipID)
		if ok && ent.Type() == entity.EntityShip {
			ship := ent.(*entity.ShipEntity)
			snap := m.builder.BuildSnapshot(m.world, ship, tick32)
			sink(snap)
		} else if deadRec, isDead := m.world.GetDeadShip(shipID); isDead {
			snap := m.builder.BuildDeadSnapshot(m.world, deadRec.ShipID, deadRec.X, deadRec.Z, deadRec.Heading, deadRec.MaxHealth, tick32)
			sink(snap)
		}
	}
}

// FindSafeSpawnCoordinates returns safe coordinates for ship spawning away from island shores.
func (m *Manager) FindSafeSpawnCoordinates() (float32, float32) {
	return m.sessionMgr.FindSafeSpawnCoordinates()
}

// LaunchHook fires a grappling hook from ship toward a targeted flotsam crate.
func (m *Manager) LaunchHook(ship *entity.ShipEntity, crateID uint32) error {
	return LaunchHook(m.world, ship, crateID)
}

// FireBroadside fires broadside cannons from ship toward aim coordinates.
func (m *Manager) FireBroadside(ship *entity.ShipEntity, aimYaw, dist float32) (*entity.ProjectileEntity, error) {
	return FireBroadside(m.world, ship, aimYaw, dist)
}

// FireCrewCannon fires an individual cannon manned by a specific crew member.
func (m *Manager) FireCrewCannon(ship *entity.ShipEntity, crewIdx int, aimYaw, dist float32) (*entity.ProjectileEntity, error) {
	return FireCrewCannon(m.world, ship, crewIdx, aimYaw, dist)
}

// WorldSize returns edge dimension in world units.
func (m *Manager) WorldSize() float32 {
	return m.worldSize
}

// Islands returns all islands in the world.
func (m *Manager) Islands() []config.Island {
	return m.world.Islands()
}

// GetEntity retrieves an entity by ID.
func (m *Manager) GetEntity(id uint32) (entity.Entity, bool) {
	return m.world.GetEntity(id)
}

// AllocID allocates a new unique entity ID.
func (m *Manager) AllocID() uint32 {
	return m.world.AllocID()
}

// NewShip instantiates a new ship entity.
func (m *Manager) NewShip(id uint32, name string, x, z float32) *entity.ShipEntity {
	return m.world.NewShip(id, name, x, z)
}

// AddEntity registers an entity into the simulation world.
func (m *Manager) AddEntity(e entity.Entity) {
	m.world.AddEntity(e)
}

// RemoveEntity removes an entity from the simulation world.
func (m *Manager) RemoveEntity(id uint32) {
	m.world.RemoveEntity(id)
}
