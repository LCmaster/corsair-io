package sim

import (
	"sync"
)

const (
	// HulkStandardTimeoutSec is the duration an unpiloted ship remains before despawning (30s).
	HulkStandardTimeoutSec float32 = 30.0
	// HulkCombatTimeoutSec is extended duration if disconnected while in combat (60s).
	HulkCombatTimeoutSec float32 = 60.0
)

type hulkRecord struct {
	shipID   uint32
	playerID string
	timerSec float32
}

// SessionManager manages active player bindings, ship helm control, and disconnect hulk lifecycles.
type SessionManager struct {
	mgr            *Manager
	mu             sync.RWMutex
	playerToShip   map[string]uint32
	shipToPlayer   map[uint32]string
	hulks          map[uint32]*hulkRecord
	nextSpawnIndex int
}

// NewSessionManager constructs a SessionManager for the given simulation Manager.
func NewSessionManager(mgr *Manager) *SessionManager {
	return &SessionManager{
		mgr:          mgr,
		playerToShip: make(map[string]uint32),
		shipToPlayer: make(map[uint32]string),
		hulks:        make(map[uint32]*hulkRecord),
	}
}

// HandlePlayerJoin binds a player to an existing hulk ship or spawns a new Sloop with the player's Captain Name.
func (sm *SessionManager) HandlePlayerJoin(playerID, captainName string) (*ShipEntity, error) {
	sm.mu.Lock()
	defer sm.mu.Unlock()

	// 1. Check if player has an existing ship waiting in Hulk state
	if existingShipID, exists := sm.playerToShip[playerID]; exists {
		if _, isHulk := sm.hulks[existingShipID]; isHulk {
			delete(sm.hulks, existingShipID)
			entity, ok := sm.mgr.World().GetEntity(existingShipID)
			if ok && entity.Type() == EntityShip {
				return entity.(*ShipEntity), nil
			}
		}
	}

	// 2. Spawn a new Sloop at safe coordinates
	shipID := sm.mgr.World().AllocID()
	spawnX := float32(400 + (sm.nextSpawnIndex*120)%1200)
	spawnZ := float32(400 + (sm.nextSpawnIndex*90)%1200)
	sm.nextSpawnIndex++

	ship := sm.mgr.World().NewShip(shipID, captainName, spawnX, spawnZ)
	sm.mgr.World().AddEntity(ship)
	sm.mgr.Grid().Insert(ship.ID(), ship.X(), ship.Z())

	sm.playerToShip[playerID] = shipID
	sm.shipToPlayer[shipID] = playerID

	return ship, nil
}

// HandlePlayerDisconnect marks the player's vessel as Hulk and starts the disconnect despawn timer.
func (sm *SessionManager) HandlePlayerDisconnect(playerID string) {
	sm.mu.Lock()
	defer sm.mu.Unlock()

	shipID, exists := sm.playerToShip[playerID]
	if !exists {
		return
	}

	sm.hulks[shipID] = &hulkRecord{
		shipID:   shipID,
		playerID: playerID,
		timerSec: HulkStandardTimeoutSec,
	}
}

// IsHulk checks if a ship is currently unpiloted and awaiting reconnection.
func (sm *SessionManager) IsHulk(shipID uint32) bool {
	sm.mu.RLock()
	defer sm.mu.RUnlock()
	_, isHulk := sm.hulks[shipID]
	return isHulk
}

// IsHelmController checks if a player is authorized to steer the given ship.
func (sm *SessionManager) IsHelmController(playerID string, shipID uint32) bool {
	sm.mu.RLock()
	defer sm.mu.RUnlock()
	assignedShipID, exists := sm.playerToShip[playerID]
	return exists && assignedShipID == shipID
}

// StepHulks decrements disconnect timers and despawns ships whose owners did not reconnect in time.
func (sm *SessionManager) StepHulks(dt float32) {
	sm.mu.Lock()
	defer sm.mu.Unlock()

	for shipID, hulk := range sm.hulks {
		hulk.timerSec -= dt
		if hulk.timerSec <= 0 {
			// Despawn ship from world and grid
			sm.mgr.World().RemoveEntity(shipID)
			sm.mgr.Grid().Remove(shipID)
			delete(sm.playerToShip, hulk.playerID)
			delete(sm.shipToPlayer, shipID)
			delete(sm.hulks, shipID)
		}
	}
}
