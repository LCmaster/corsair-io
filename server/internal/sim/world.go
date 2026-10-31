package sim

import (
	"sync"
	"sync/atomic"

	"github.com/LCmaster/corsair-io/server/internal/config"
	"github.com/LCmaster/corsair-io/server/internal/protocol"
)

// EntityType identifies the kind of entity in the simulation world.
type EntityType uint8

const (
	EntityShip EntityType = iota + 1
	EntityProjectile
	EntityCrate
)

// Entity is the common interface implemented by all simulated objects.
type Entity interface {
	ID() uint32
	Type() EntityType
	X() float32
	Z() float32
}

// DeadShipRecord holds the state of a sunk ship so snapshots can continue centering on the wreck.
type DeadShipRecord struct {
	ShipID    uint32
	X, Z      float32
	Heading   float32
	MaxHealth uint16
}

// World holds all live simulation entities and handles ID allocation.
type World struct {
	size        float32
	nextID      atomic.Uint32
	mu          sync.RWMutex
	entities    map[uint32]Entity
	ships       map[uint32]*ShipEntity
	projectiles map[uint32]*ProjectileEntity
	crates      map[uint32]*CrateEntity
	deadShips   map[uint32]*DeadShipRecord
	events      []protocol.MsgCombatEventPayload
	islands     []config.Island
}

// NewWorld constructs a new World instance.
func NewWorld(size float32) *World {
	w := &World{
		size:        size,
		entities:    make(map[uint32]Entity),
		ships:       make(map[uint32]*ShipEntity),
		projectiles: make(map[uint32]*ProjectileEntity),
		crates:      make(map[uint32]*CrateEntity),
		deadShips:   make(map[uint32]*DeadShipRecord),
	}
	w.nextID.Store(1)
	return w
}

// Size returns the edge dimension of the world in meters.
func (w *World) Size() float32 {
	return w.size
}

// AllocID returns a unique entity identifier.
func (w *World) AllocID() uint32 {
	return w.nextID.Add(1)
}

// AddEntity registers a new entity into the world.
func (w *World) AddEntity(e Entity) {
	w.mu.Lock()
	defer w.mu.Unlock()

	w.entities[e.ID()] = e
	switch v := e.(type) {
	case *ShipEntity:
		w.ships[v.ID()] = v
	case *ProjectileEntity:
		w.projectiles[v.ID()] = v
	case *CrateEntity:
		w.crates[v.ID()] = v
	}
}

// RemoveEntity removes an entity by ID from the world.
func (w *World) RemoveEntity(id uint32) {
	w.mu.Lock()
	defer w.mu.Unlock()

	delete(w.entities, id)
	delete(w.ships, id)
	delete(w.projectiles, id)
	delete(w.crates, id)
}

// GetEntity returns an entity by ID if present.
func (w *World) GetEntity(id uint32) (Entity, bool) {
	w.mu.RLock()
	defer w.mu.RUnlock()

	e, ok := w.entities[id]
	return e, ok
}

// RecordEvent buffers a combat event to be dispatched in snapshots.
func (w *World) RecordEvent(ev protocol.MsgCombatEventPayload) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.events = append(w.events, ev)
}

// DrainEvents retrieves all buffered events and resets the buffer.
func (w *World) DrainEvents() []protocol.MsgCombatEventPayload {
	w.mu.Lock()
	defer w.mu.Unlock()
	if len(w.events) == 0 {
		return nil
	}
	evs := w.events
	w.events = nil
	return evs
}

// RecordDeadShip saves the final wreck location and stats of a sunk ship.
func (w *World) RecordDeadShip(shipID uint32, x, z, heading float32, maxHealth uint16) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.deadShips[shipID] = &DeadShipRecord{
		ShipID:    shipID,
		X:         x,
		Z:         z,
		Heading:   heading,
		MaxHealth: maxHealth,
	}
}

// GetDeadShip retrieves a dead ship's wreck record.
func (w *World) GetDeadShip(shipID uint32) (*DeadShipRecord, bool) {
	w.mu.RLock()
	defer w.mu.RUnlock()
	rec, ok := w.deadShips[shipID]
	return rec, ok
}

// RemoveDeadShip removes the dead ship record upon respawn or disconnect.
func (w *World) RemoveDeadShip(shipID uint32) {
	w.mu.Lock()
	defer w.mu.Unlock()
	delete(w.deadShips, shipID)
}

// NewShip constructs a new ShipEntity in the world context.
func (w *World) NewShip(id uint32, captain string, x, z float32) *ShipEntity {
	return NewShipEntity(id, captain, x, z)
}

// Ships returns a snapshot slice of all active ships.
func (w *World) Ships() []*ShipEntity {
	w.mu.RLock()
	defer w.mu.RUnlock()

	res := make([]*ShipEntity, 0, len(w.ships))
	for _, s := range w.ships {
		res = append(res, s)
	}
	return res
}

// Projectiles returns a snapshot slice of all active projectiles.
func (w *World) Projectiles() []*ProjectileEntity {
	w.mu.RLock()
	defer w.mu.RUnlock()

	res := make([]*ProjectileEntity, 0, len(w.projectiles))
	for _, p := range w.projectiles {
		res = append(res, p)
	}
	return res
}

// Crates returns a snapshot slice of all active floating crates.
func (w *World) Crates() []*CrateEntity {
	w.mu.RLock()
	defer w.mu.RUnlock()

	res := make([]*CrateEntity, 0, len(w.crates))
	for _, c := range w.crates {
		res = append(res, c)
	}
	return res
}

// SetIslands configures the static islands in the world.
func (w *World) SetIslands(islands []config.Island) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.islands = make([]config.Island, len(islands))
	copy(w.islands, islands)
}

// Islands returns a copy of the static islands in the world.
func (w *World) Islands() []config.Island {
	w.mu.RLock()
	defer w.mu.RUnlock()
	res := make([]config.Island, len(w.islands))
	copy(res, w.islands)
	return res
}
