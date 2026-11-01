package sim

import (
	"github.com/LCmaster/corsair-io/server/internal/sim/entity"
	"math"
	"math/rand/v2"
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
func (sm *SessionManager) HandlePlayerJoin(playerID, captainName string) (*entity.ShipEntity, error) {
	sm.mu.Lock()
	defer sm.mu.Unlock()

	// 1. Check if player has an existing ship waiting in Hulk state
	if existingShipID, exists := sm.playerToShip[playerID]; exists {
		if _, isHulk := sm.hulks[existingShipID]; isHulk {
			delete(sm.hulks, existingShipID)
			ent, ok := sm.mgr.World().GetEntity(existingShipID)
			if ok && ent.Type() == entity.EntityShip {
				return ent.(*entity.ShipEntity), nil
			}
		}
	}

	// 2. Ensure slot for incoming human player by despawning an AI bot if at capacity
	if sm.mgr.BotManager() != nil {
		sm.mgr.BotManager().EnsureSlotForPlayer()
	}

	// 3. Spawn a new Sloop at safe open-sea coordinates:
	// - Outside all island safe harbor perimeters (dockRadius + 150m)
	// - Separated from existing player ships (>= 600m to prevent spawn camping)
	// - Within ocean world bounds [margin, worldSize - margin]
	shipID := sm.mgr.World().AllocID()
	spawnX, spawnZ := sm.FindSafeSpawnCoordinates()

	ship := sm.mgr.World().NewShip(shipID, captainName, spawnX, spawnZ)
	sm.mgr.World().AddEntity(ship)
	sm.mgr.Grid().Insert(ship.ID(), ship.X(), ship.Z())

	sm.playerToShip[playerID] = shipID
	sm.shipToPlayer[shipID] = playerID

	return ship, nil
}

// RespawnPlayer spawns a fresh Sloop for an active player after their ship has been sunk,
// granting 5.0s of spawn invulnerability.
func (sm *SessionManager) RespawnPlayer(playerID, captainName string) (*entity.ShipEntity, error) {
	sm.mu.Lock()
	defer sm.mu.Unlock()

	if oldShipID, exists := sm.playerToShip[playerID]; exists {
		delete(sm.shipToPlayer, oldShipID)
		delete(sm.hulks, oldShipID)
		sm.mgr.World().RemoveDeadShip(oldShipID)
	}

	shipID := sm.mgr.World().AllocID()
	spawnX, spawnZ := sm.FindSafeSpawnCoordinates()

	ship := sm.mgr.World().NewShip(shipID, captainName, spawnX, spawnZ)
	ship.SetInvulnerableSec(5.0)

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

// FindSafeSpawnCoordinates samples candidate coordinates across the world ocean,
// ensuring the player does not spawn inside island dock rings or within 600m of other players.
func (sm *SessionManager) FindSafeSpawnCoordinates() (float32, float32) {
	world := sm.mgr.World()
	worldSize := world.Size()
	margin := float32(600.0)
	if worldSize <= margin*2 {
		margin = 50.0
	}
	usableSize := worldSize - 2*margin

	islands := world.Islands()
	existingShips := world.Ships()

	// Try up to 100 random open-sea candidates
	bestX := margin + usableSize*0.5
	bestZ := margin + usableSize*0.5
	bestMinDist := float32(-1.0)

	for attempt := 0; attempt < 100; attempt++ {
		candX := margin + float32(rand.Float64())*usableSize
		candZ := margin + float32(rand.Float64())*usableSize

		// 1. Must be outside all island safe harbor dock perimeters + 150m safety margin
		tooCloseToIsland := false
		for _, isle := range islands {
			dx := candX - isle.X
			dz := candZ - isle.Z
			minDist := isle.DockRadius + 150.0
			if dx*dx+dz*dz < minDist*minDist {
				tooCloseToIsland = true
				break
			}
		}
		if tooCloseToIsland {
			continue
		}

		// 2. Check distance to active player ships (must be >= 600m)
		minShipDist := float32(math.MaxFloat32)
		for _, other := range existingShips {
			dx := candX - other.X()
			dz := candZ - other.Z()
			dist := float32(math.Hypot(float64(dx), float64(dz)))
			if dist < minShipDist {
				minShipDist = dist
			}
		}

		if len(existingShips) == 0 || minShipDist >= 600.0 {
			// Found optimal spawn: completely clear of ships and islands
			return float32(math.Round(float64(candX)/10.0) * 10.0), float32(math.Round(float64(candZ)/10.0) * 10.0)
		}

		if minShipDist > bestMinDist {
			bestMinDist = minShipDist
			bestX = candX
			bestZ = candZ
		}
	}

	return float32(math.Round(float64(bestX)/10.0) * 10.0), float32(math.Round(float64(bestZ)/10.0) * 10.0)
}
