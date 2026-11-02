package bot

import (
	"math"
	"math/rand/v2"
	"sync"

	"github.com/LCmaster/corsair-io/server/internal/config"
	"github.com/LCmaster/corsair-io/server/internal/sim/entity"
	"github.com/LCmaster/corsair-io/server/internal/sim/spatial"
)

// Vec2 represents a 2D coordinate in world space.
type Vec2 struct {
	X, Z float32
}

// Host defines the simulation coordination interface required by BotManager.
type Host interface {
	WorldSize() float32
	Islands() []config.Island
	GetEntity(id uint32) (entity.Entity, bool)
	AllocID() uint32
	NewShip(id uint32, name string, x, z float32) *entity.ShipEntity
	AddEntity(e entity.Entity)
	RemoveEntity(id uint32)
	Grid() *spatial.SpatialGrid
	HumanPlayerCount() int
	HumanPlayerPositions() []Vec2
	FindSafeSpawnCoordinates() (float32, float32)
	LaunchHook(ship *entity.ShipEntity, crateID uint32) error
	FireBroadside(ship *entity.ShipEntity, aimYaw, dist float32) (*entity.ProjectileEntity, error)
	FireCrewCannon(ship *entity.ShipEntity, crewIdx int, aimYaw, dist float32) (*entity.ProjectileEntity, error)
}

// BotArchetype defines the behavioral personality of an autonomous vessel.
type BotArchetype uint8

const (
	// BotArchetypeTrader (~50%): Peaceful merchant vessels focusing on salvage and trading. Never initiate combat; flee when attacked.
	BotArchetypeTrader BotArchetype = 0
	// BotArchetypePatrol (~30%): Coastal guard and island patrols. Only engage if approached closely (<=80m) or attacked.
	BotArchetypePatrol BotArchetype = 1
	// BotArchetypeCorsair (~20%): Aggressive pirate hunters seeking combat within 120m.
	BotArchetypeCorsair BotArchetype = 2
)

const (
	// DefaultMaxPlayers is the standard player capacity per server.
	DefaultMaxPlayers = 64

	// DefaultTargetBots is an alias for DefaultMaxPlayers for backward compatibility.
	DefaultTargetBots = DefaultMaxPlayers

	// BotDecisionIntervalSec controls how frequently bot steering and combat targets are evaluated.
	BotDecisionIntervalSec float32 = 0.25

	// BotCombatAggroRange is the perception bubble for aggressive corsairs (120m).
	BotCombatAggroRange float32 = 120.0

	// BotPatrolAggroRange is the tight perception bubble for island patrols (80m).
	BotPatrolAggroRange float32 = 80.0

	// BotDeAggroDistance is the distance beyond which bots break off pursuit and return to cruising.
	BotDeAggroDistance float32 = 175.0

	// BotMaxChaseDurationSec is the maximum continuous chase duration without hits before de-aggroing.
	BotMaxChaseDurationSec float32 = 8.0

	// BotCombatCircleRadius is the preferred circling engagement distance.
	BotCombatCircleRadius float32 = 45.0
)

var traderCaptainNames = []string{
	"Merchant Miller", "Trader Tom", "Honest Barnaby", "Cargo Carl",
	"Navigator Noah", "Purser Pete", "Quartermaster Quinn", "Skipper Sam",
	"Harbor Hans", "Merchant Marie", "Trader Teresa", "Captain Cook",
	"Groggy Higgins", "Salty Sean", "Blind Pew", "Old Billy Bones",
}

var patrolCaptainNames = []string{
	"Commander Drake", "Lieutenant Lawrence", "Governor Woodes", "Watchman Wayne",
	"Captain Sterling", "Sentinel Simon", "Marshal Morris", "Ensign Evans",
	"Officer Owen", "Warden Walter", "Woodes Rogers", "Sir Francis",
}

var corsairCaptainNames = []string{
	"Blackbeard", "Calico Jack", "Anne Bonny", "Henry Morgan",
	"Bartholomew Roberts", "Captain Kidd", "Charles Vane", "Mary Read",
	"Edward Low", "Stede Bonnet", "Redbeard", "Captain Flint",
}

var botCrewNames = []string{
	"Barnaby", "Jack", "William", "Ned", "Tom", "Sean", "Davey", "Henry",
	"Peg-Leg Pete", "One-Eyed Cooper", "Morgan", "Gibbs", "Roger", "Cotton",
	"Ragetti", "Pintel", "Scrum", "Murtogg", "Mullroy", "Cook", "Bones",
	"Black Dog", "Dirk", "O'Brien", "Hands", "Silver", "Israel",
}

type botShipRecord struct {
	shipID          uint32
	archetype       BotArchetype
	targetX         float32
	targetZ         float32
	decisionTimer   float32
	waypointTimer   float32
	combatTargetID  uint32
	circlingDir     float32 // +1.0 for clockwise, -1.0 for counter-clockwise
	chaseTimer      float32 // tracks active pursuit duration for de-aggro
	homeIslandIdx   int
	targetIslandIdx int
	patrolAngle     float32
	dockWaitTimer   float32 // seconds remaining at port before departing
	assignedCrew    int
	crew            []string
}

// BotManager manages AI-driven autonomous ships in the world.
type BotManager struct {
	host        Host
	mu          sync.Mutex
	bots        map[uint32]*botShipRecord
	enabled     bool
	maxCapacity int
}

// NewBotManager creates a new bot manager maintaining capacity matching maxCapacity.
func NewBotManager(host Host, maxCapacity int) *BotManager {
	if maxCapacity <= 0 {
		maxCapacity = DefaultMaxPlayers
	}
	return &BotManager{
		host:        host,
		bots:        make(map[uint32]*botShipRecord),
		enabled:     true,
		maxCapacity: maxCapacity,
	}
}

// SetMaxCapacity dynamically sets the server capacity limit.
func (bm *BotManager) SetMaxCapacity(capacity int) {
	bm.mu.Lock()
	defer bm.mu.Unlock()
	if capacity <= 0 {
		capacity = DefaultMaxPlayers
	}
	bm.maxCapacity = capacity
}

// MaxCapacity returns the current maximum player capacity.
func (bm *BotManager) MaxCapacity() int {
	bm.mu.Lock()
	defer bm.mu.Unlock()
	return bm.maxCapacity
}

// EnsureSlotForPlayer evicts a bot if the server is currently at maximum capacity.
func (bm *BotManager) EnsureSlotForPlayer() {
	bm.mu.Lock()
	defer bm.mu.Unlock()

	activeHumans := bm.host.HumanPlayerCount()
	totalOccupancy := activeHumans + bm.botCountLocked()

	if totalOccupancy >= bm.maxCapacity {
		bm.despawnOneBot()
	}
}

// SetEnabled toggles bot spawning and AI updates.
func (bm *BotManager) SetEnabled(enabled bool) {
	bm.mu.Lock()
	defer bm.mu.Unlock()
	bm.enabled = enabled
}

// BotCount returns the total number of active bot crew members across all ships.
func (bm *BotManager) BotCount() int {
	bm.mu.Lock()
	defer bm.mu.Unlock()
	return bm.botCountLocked()
}

func (bm *BotManager) botCountLocked() int {
	count := 0
	for _, b := range bm.bots {
		count += len(b.crew)
	}
	return count
}

// BotShipCount returns the number of active bot vessels in the world.
func (bm *BotManager) BotShipCount() int {
	bm.mu.Lock()
	defer bm.mu.Unlock()
	return len(bm.bots)
}

// BotCrew returns a copy of the crew member names for a bot ship.
func (bm *BotManager) BotCrew(shipID uint32) ([]string, bool) {
	bm.mu.Lock()
	defer bm.mu.Unlock()
	if rec, ok := bm.bots[shipID]; ok {
		res := make([]string, len(rec.crew))
		copy(res, rec.crew)
		return res, true
	}
	return nil, false
}

// Step advances the bot simulation by dt seconds.
func (bm *BotManager) Step(dt float32) {
	bm.mu.Lock()
	defer bm.mu.Unlock()

	if !bm.enabled {
		return
	}

	// 1. Clean up sunken/despawned bots
	for id := range bm.bots {
		ent, exists := bm.host.GetEntity(id)
		if !exists || ent.Type() != entity.EntityShip {
			delete(bm.bots, id)
		}
	}

	activeHumans := bm.host.HumanPlayerCount()
	targetBots := bm.maxCapacity - activeHumans
	if targetBots < 0 {
		targetBots = 0
	}

	for bm.botCountLocked() < targetBots {
		bm.spawnOrBackfillBot(targetBots)
	}
	for bm.botCountLocked() > targetBots {
		bm.despawnOneBot()
	}

	worldSize := bm.host.WorldSize()
	islands := bm.host.Islands()

	// Update AI behaviors
	for id, bot := range bm.bots {
		ent, exists := bm.host.GetEntity(id)
		if !exists || ent.Type() != entity.EntityShip {
			delete(bm.bots, id)
			continue
		}
		ship := ent.(*entity.ShipEntity)

		if ship.Health() == 0 {
			continue
		}

		bot.decisionTimer -= dt
		if bot.decisionTimer > 0 {
			continue
		}
		bot.decisionTimer = BotDecisionIntervalSec

		bot.waypointTimer -= BotDecisionIntervalSec

		// Priority A: Map Boundary Avoidance (Buffer of 250m)
		if escapeX, escapeZ, needed := CheckBoundaryAvoidance(ship, worldSize); needed {
			bm.steerTowards(ship, escapeX, escapeZ, 4)
			continue
		}

		// Priority B: Island Shoreline Avoidance (Safety radius: island radius + 90m)
		if escapeYaw, needed := CheckIslandAvoidance(ship, islands); needed {
			bm.steerAngle(ship, escapeYaw, 3)
			continue
		}

		// Priority C: Flotsam Crate Salvage (hook nearby crates within 70m)
		if ship.HookState() == entity.HookStateIdle && ship.HookCooldownSec() <= 0 {
			if crateID := bm.scanNearbyCrate(ship); crateID != 0 {
				_ = bm.host.LaunchHook(ship, crateID)
			}
		}

		// De-Aggro Check
		if bm.shouldDeAggro(ship, bot, dt) {
			bot.combatTargetID = 0
			bot.chaseTimer = 0
		}

		// Priority D: Combat Target Acquisition & Naval Engagements
		if bm.stepBotCombat(ship, bot, dt) {
			continue
		}

		// Priority E: Cruising & Living NavGraph Navigation
		if len(islands) >= 2 {
			switch bot.archetype {
			case BotArchetypeTrader:
				bm.stepTraderCruising(ship, bot, islands, dt)
				continue
			case BotArchetypePatrol:
				bm.stepPatrolCruising(ship, bot, islands)
				continue
			case BotArchetypeCorsair:
				bm.stepCorsairCruising(ship, bot, islands)
				continue
			}
		}

		// Fallback open-sea cruising when islands are not generated (e.g. unit tests)
		dx := bot.targetX - ship.X()
		dz := bot.targetZ - ship.Z()
		waypointDist := float32(math.Hypot(float64(dx), float64(dz)))

		if bot.waypointTimer <= 0 || waypointDist < 60.0 {
			margin := float32(800.0)
			usable := worldSize - 2*margin
			bot.targetX = margin + rand.Float32()*usable
			bot.targetZ = margin + rand.Float32()*usable
			bot.waypointTimer = 25.0 + rand.Float32()*35.0
		}

		bm.steerTowards(ship, bot.targetX, bot.targetZ, 3)
	}
}

func (bm *BotManager) spawnOrBackfillBot(targetBots int) {
	needed := targetBots - bm.botCountLocked()
	if needed <= 0 {
		return
	}

	// 1. Backfill any existing bot ship that has lost crew below its vessel capacity
	for _, rec := range bm.bots {
		ent, exists := bm.host.GetEntity(rec.shipID)
		if exists && ent.Type() == entity.EntityShip {
			ship := ent.(*entity.ShipEntity)
			if len(rec.crew) < int(ship.CrewCapacity()) {
				crewMate := botCrewNames[rand.IntN(len(botCrewNames))]
				rec.crew = append(rec.crew, crewMate)
				ship.AddCrewMember(crewMate)
				rec.assignedCrew = len(rec.crew)
				return
			}
		}
	}

	// 2. Otherwise spawn a new vessel fully manned
	bm.spawnBot(targetBots)
}

func (bm *BotManager) spawnBot(targetBots int) {
	needed := targetBots - bm.botCountLocked()
	if needed <= 0 {
		return
	}

	shipID := bm.host.AllocID()

	// Assign archetype: 50% Trader, 30% Patrol, 20% Corsair
	roll := rand.IntN(10)
	var archetype BotArchetype
	var name string

	if roll < 5 {
		archetype = BotArchetypeTrader
		name = traderCaptainNames[rand.IntN(len(traderCaptainNames))]
	} else if roll < 8 {
		archetype = BotArchetypePatrol
		name = patrolCaptainNames[rand.IntN(len(patrolCaptainNames))]
	} else {
		archetype = BotArchetypeCorsair
		name = corsairCaptainNames[rand.IntN(len(corsairCaptainNames))]
	}

	islands := bm.host.Islands()
	var spawnX, spawnZ float32
	homeIdx := 0
	targetIdx := 0
	patrolAngle := rand.Float32() * 2 * float32(math.Pi)
	var targetX, targetZ float32

	circlingDir := float32(1.0)
	if rand.IntN(2) == 0 {
		circlingDir = -1.0
	}

	if len(islands) >= 2 {
		homeIdx = rand.IntN(len(islands))
		minD := float32(math.MaxFloat32)
		for j := range islands {
			if j == homeIdx {
				continue
			}
			dx := islands[j].X - islands[homeIdx].X
			dz := islands[j].Z - islands[homeIdx].Z
			d := float32(math.Hypot(float64(dx), float64(dz)))
			if d < minD {
				minD = d
				targetIdx = j
			}
		}

		home := islands[homeIdx]
		dest := islands[targetIdx]

		switch archetype {
		case BotArchetypeTrader:
			dirX := dest.X - home.X
			dirZ := dest.Z - home.Z
			lenD := float32(math.Hypot(float64(dirX), float64(dirZ)))
			if lenD > 1.0 {
				dirX /= lenD
				dirZ /= lenD
			}
			spawnDist := home.DockRadius + 40.0 + rand.Float32()*60.0
			spawnX = home.X + dirX*spawnDist
			spawnZ = home.Z + dirZ*spawnDist
			targetX = dest.X
			targetZ = dest.Z

		case BotArchetypePatrol:
			orbitR := home.DockRadius + 35.0
			spawnX = home.X + float32(math.Cos(float64(patrolAngle)))*orbitR
			spawnZ = home.Z + float32(math.Sin(float64(patrolAngle)))*orbitR
			targetX = spawnX
			targetZ = spawnZ

		case BotArchetypeCorsair:
			midX := (home.X + dest.X) * 0.5
			midZ := (home.Z + dest.Z) * 0.5
			jitterX := (rand.Float32() - 0.5) * 300.0
			jitterZ := (rand.Float32() - 0.5) * 300.0
			spawnX = midX + jitterX
			spawnZ = midZ + jitterZ
			targetX = home.X
			targetZ = home.Z
		}
	} else {
		spawnX, spawnZ = bm.host.FindSafeSpawnCoordinates()
		targetX = spawnX
		targetZ = spawnZ
	}

	margin := float32(350.0)
	if spawnX < margin {
		spawnX = margin
	}
	if spawnX > bm.host.WorldSize()-margin {
		spawnX = bm.host.WorldSize() - margin
	}
	if spawnZ < margin {
		spawnZ = margin
	}
	if spawnZ > bm.host.WorldSize()-margin {
		spawnZ = bm.host.WorldSize() - margin
	}

	ship := bm.host.NewShip(shipID, name, spawnX, spawnZ)
	switch archetype {
	case BotArchetypeTrader:
		if rand.IntN(10) < 4 {
			ship.SetShipVariant(6) // Trade Galleon
			ship.SetHealth(ship.MaxHealth())
			ship.AddGold(uint32(280 + rand.IntN(200)))
			ship.AddWood(uint16(45 + rand.IntN(30)))
		} else {
			ship.SetShipVariant(0) // Survival Raft
			ship.SetHealth(ship.MaxHealth())
			ship.AddGold(uint32(120 + rand.IntN(100)))
			ship.AddWood(uint16(20 + rand.IntN(15)))
		}
	case BotArchetypePatrol:
		if rand.IntN(10) < 3 {
			ship.SetShipVariant(4) // Heavy Brig
			ship.SetHealth(ship.MaxHealth())
			ship.AddGold(uint32(90 + rand.IntN(60)))
			ship.AddWood(uint16(25 + rand.IntN(20)))
		} else {
			ship.SetShipVariant(1) // Reinforced Sloop
			ship.SetHealth(ship.MaxHealth())
			ship.AddGold(uint32(50 + rand.IntN(50)))
			ship.AddWood(uint16(15 + rand.IntN(15)))
		}
	case BotArchetypeCorsair:
		rollC := rand.IntN(10)
		if rollC < 2 {
			ship.SetShipVariant(5) // War Galleon
			ship.SetHealth(ship.MaxHealth())
			ship.AddGold(uint32(220 + rand.IntN(150)))
			ship.AddWood(uint16(30 + rand.IntN(20)))
		} else if rollC < 6 {
			ship.SetShipVariant(3) // Raider Brig
			ship.SetHealth(ship.MaxHealth())
			ship.AddGold(uint32(140 + rand.IntN(100)))
			ship.AddWood(uint16(20 + rand.IntN(15)))
		} else {
			ship.SetShipVariant(2) // Raider Sloop
			ship.SetHealth(ship.MaxHealth())
			ship.AddGold(uint32(80 + rand.IntN(70)))
			ship.AddWood(uint16(10 + rand.IntN(15)))
		}
	}

	capacity := int(ship.CrewCapacity())
	crewSize := capacity
	if crewSize > needed {
		crewSize = needed
	}
	if crewSize < 1 {
		crewSize = 1
	}

	crew := make([]string, 0, crewSize)
	crew = append(crew, name)
	for i := 1; i < crewSize; i++ {
		crewMate := botCrewNames[rand.IntN(len(botCrewNames))]
		crew = append(crew, crewMate)
		ship.AddCrewMember(crewMate)
	}

	bm.host.AddEntity(ship)
	bm.host.Grid().Insert(ship.ID(), ship.X(), ship.Z())

	bm.bots[shipID] = &botShipRecord{
		shipID:          shipID,
		archetype:       archetype,
		targetX:         targetX,
		targetZ:         targetZ,
		decisionTimer:   rand.Float32() * 0.2,
		waypointTimer:   20.0 + rand.Float32()*25.0,
		circlingDir:     circlingDir,
		homeIslandIdx:   homeIdx,
		targetIslandIdx: targetIdx,
		patrolAngle:     patrolAngle,
		dockWaitTimer:   0,
		assignedCrew:    crewSize,
		crew:            crew,
	}
}

// BotRecord returns the archetype and current combat target ID of a bot.
func (bm *BotManager) BotRecord(shipID uint32) (archetype BotArchetype, combatTargetID uint32, exists bool) {
	bm.mu.Lock()
	defer bm.mu.Unlock()
	if rec, ok := bm.bots[shipID]; ok {
		return rec.archetype, rec.combatTargetID, true
	}
	return 0, 0, false
}

// SetBotArchetype configures a specific bot's archetype (used in deterministic simulation tests).
func (bm *BotManager) SetBotArchetype(shipID uint32, archetype BotArchetype) {
	bm.mu.Lock()
	defer bm.mu.Unlock()
	if rec, ok := bm.bots[shipID]; ok {
		rec.archetype = archetype
	}
}

// despawnOneBot removes the most suitable bot to make room for human players.
func (bm *BotManager) despawnOneBot() {
	if len(bm.bots) == 0 {
		return
	}

	humanPositions := bm.host.HumanPlayerPositions()
	var bestBotID uint32
	var maxScore float32 = -math.MaxFloat32

	for id, bot := range bm.bots {
		ent, exists := bm.host.GetEntity(id)
		if !exists || ent.Type() != entity.EntityShip {
			bestBotID = id
			break
		}
		ship := ent.(*entity.ShipEntity)

		if len(humanPositions) == 0 {
			bestBotID = id
			break
		}

		var minDistToHuman float32 = math.MaxFloat32
		for _, hp := range humanPositions {
			dx := ship.X() - hp.X
			dz := ship.Z() - hp.Z
			dist := float32(math.Hypot(float64(dx), float64(dz)))
			if dist < minDistToHuman {
				minDistToHuman = dist
			}
		}

		score := minDistToHuman
		if bot.combatTargetID != 0 {
			score -= 500.0
		}

		if score > maxScore {
			maxScore = score
			bestBotID = id
		}
	}

	if bestBotID != 0 {
		rec := bm.bots[bestBotID]
		ent, exists := bm.host.GetEntity(bestBotID)
		if exists && ent.Type() == entity.EntityShip {
			ship := ent.(*entity.ShipEntity)
			if len(rec.crew) > 1 {
				rec.crew = rec.crew[:len(rec.crew)-1]
				ship.RemoveLastCrewMember()
				return
			}
		}
		bm.host.RemoveEntity(bestBotID)
		bm.host.Grid().Remove(bestBotID)
		delete(bm.bots, bestBotID)
	}
}
