package sim

import (
	"math"
	"math/rand/v2"
	"sync"
)

const (
	// DefaultMaxPlayers is the standard player capacity per server.
	DefaultMaxPlayers = 32

	// DefaultTargetBots is an alias for DefaultMaxPlayers for backward compatibility.
	DefaultTargetBots = DefaultMaxPlayers

	// BotDecisionIntervalSec controls how frequently bot steering and combat targets are evaluated.
	BotDecisionIntervalSec float32 = 0.25

	// BotCombatAggroRange is the perception bubble within which a bot engages enemies.
	BotCombatAggroRange float32 = 220.0

	// BotCombatCircleRadius is the preferred circling engagement distance.
	BotCombatCircleRadius float32 = 45.0
)

var pirateCaptainNames = []string{
	"Calico Jack", "Barnaby Bones", "Cutthroat Ned", "Mad Anne",
	"Blackheart Pete", "Captain Flint", "Redbeard Morgan", "Scurvy Dan",
	"Silver-Tongue Sam", "Peg-Leg Joe", "Bloody Mary Read", "Ironhook Kidd",
	"Corsair Drake", "Salty Sean", "Blind Pew", "Old Billy Bones",
	"One-Eye Bartholomew", "Sharktooth Jack", "Jolly Roger", "Captain Vane",
	"Captain Hornigold", "Stede Bonnet", "Edward Teach", "Samuel Bellamy",
	"Charles Vane", "Mary Read", "Anne Bonny", "Henry Every",
	"William Kidd", "Francois l'Olonnais", "Jean Lafitte", "Bartholomew Roberts",
	"Thomas Tew", "Woodes Rogers", "Howell Davis", "Richard Worley",
	"Grace O'Malley", "Sir Francis", "Gallowglass Red", "Groggy Higgins",
	"Cannonball Kelly", "Scarface Pierre", "Kraken's Bane", "Davy's Phantom",
	"Riptide Russell", "Siren's Call", "Buccaneer Bill", "Broadside Bob",
	"Quartermaster Quinn", "Swashbuckler Sid",
}

type botShipRecord struct {
	shipID         uint32
	targetX        float32
	targetZ        float32
	decisionTimer  float32
	waypointTimer  float32
	combatTargetID uint32
	circlingDir    float32 // +1.0 for starboard circle, -1.0 for port circle
}

// BotManager coordinates autonomous AI pirate ships sailing the open sea.
type BotManager struct {
	mgr         *Manager
	mu          sync.Mutex
	maxCapacity int
	bots        map[uint32]*botShipRecord
	enabled     bool
}

// NewBotManager creates a BotManager instance with the specified total player capacity.
func NewBotManager(mgr *Manager, maxCapacity int) *BotManager {
	if maxCapacity <= 0 {
		maxCapacity = DefaultMaxPlayers
	}
	return &BotManager{
		mgr:         mgr,
		maxCapacity: maxCapacity,
		bots:        make(map[uint32]*botShipRecord),
		enabled:     true,
	}
}

// SetMaxCapacity updates the total server capacity (bots + human players).
func (bm *BotManager) SetMaxCapacity(capacity int) {
	bm.mu.Lock()
	defer bm.mu.Unlock()
	if capacity <= 0 {
		capacity = DefaultMaxPlayers
	}
	bm.maxCapacity = capacity
}

// MaxCapacity returns the configured total player capacity.
func (bm *BotManager) MaxCapacity() int {
	bm.mu.Lock()
	defer bm.mu.Unlock()
	return bm.maxCapacity
}

// EnsureSlotForPlayer ensures there is an open slot for an incoming human player
// by immediately despawning an AI bot if total players (humans + bots) reaches maxCapacity.
func (bm *BotManager) EnsureSlotForPlayer() {
	bm.mu.Lock()
	defer bm.mu.Unlock()

	humanCount := bm.mgr.HumanPlayerCount()
	if len(bm.bots) > 0 && (humanCount+len(bm.bots)) >= bm.maxCapacity {
		bm.despawnOneBot()
	}
}

// SetEnabled toggles bot simulation.
func (bm *BotManager) SetEnabled(enabled bool) {
	bm.mu.Lock()
	defer bm.mu.Unlock()
	bm.enabled = enabled
}

// BotCount returns the number of currently active bots.
func (bm *BotManager) BotCount() int {
	bm.mu.Lock()
	defer bm.mu.Unlock()
	return len(bm.bots)
}

// Step advances all autonomous bot logic, maintains population, and drives naval combat.
func (bm *BotManager) Step(dt float32) {
	bm.mu.Lock()
	defer bm.mu.Unlock()

	if !bm.enabled {
		return
	}

	// 1. Clean up sunken/despawned bots
	for id := range bm.bots {
		entity, exists := bm.mgr.world.GetEntity(id)
		if !exists || entity.Type() != EntityShip {
			delete(bm.bots, id)
		}
	}

	// 2. Dynamically balance bot population against connected human players:
	// Total players (humans + bots) = maxCapacity
	humanCount := bm.mgr.HumanPlayerCount()
	targetBots := bm.maxCapacity - humanCount
	if targetBots < 0 {
		targetBots = 0
	}

	// Despawn excess bots if human players connected
	for len(bm.bots) > targetBots {
		bm.despawnOneBot()
	}

	// Spawn bots if slots are open
	for len(bm.bots) < targetBots {
		bm.spawnBot()
	}

	// 3. Update behavior state machine for each active bot
	worldSize := bm.mgr.worldSize
	margin := float32(300.0)
	islands := bm.mgr.world.Islands()

	for _, bot := range bm.bots {
		entity, exists := bm.mgr.world.GetEntity(bot.shipID)
		if !exists || entity.Type() != EntityShip {
			continue
		}
		ship := entity.(*ShipEntity)

		bot.decisionTimer -= dt
		bot.waypointTimer -= dt

		if bot.decisionTimer > 0 {
			continue
		}
		// Reset decision timer with jitter (0.2s - 0.3s)
		bot.decisionTimer = BotDecisionIntervalSec + rand.Float32()*0.1

		// Priority A: World Boundary Avoidance
		if ship.X() < margin || ship.X() > worldSize-margin || ship.Z() < margin || ship.Z() > worldSize-margin {
			centerX := worldSize * 0.5
			centerZ := worldSize * 0.5
			bm.steerTowards(ship, centerX, centerZ, 4)
			continue
		}

		// Priority B: Island Shoreline Avoidance (Safety radius: island radius + 90m)
		avoidingIsland := false
		for _, isle := range islands {
			dx := ship.X() - isle.X
			dz := ship.Z() - isle.Z
			dist := float32(math.Hypot(float64(dx), float64(dz)))
			dangerDist := isle.Radius + 90.0

			if dist < dangerDist && dist > 1.0 {
				avoidingIsland = true
				// Steer away from island center
				escapeYaw := float32(math.Atan2(float64(dx), float64(dz)))
				bm.steerAngle(ship, escapeYaw, 3)
				break
			}
		}
		if avoidingIsland {
			continue
		}

		// Priority C: Flotsam Crate Salvage (hook nearby crates within 70m)
		if ship.HookState() == HookStateIdle && ship.HookCooldownSec() <= 0 {
			var nearestCrateID uint32
			var minCrateDist float32 = 70.0

			nearbyIDs := bm.mgr.grid.QueryRadius(ship.X(), ship.Z(), 70.0)
			for _, id := range nearbyIDs {
				if ent, ok := bm.mgr.world.GetEntity(id); ok && ent.Type() == EntityCrate {
					cdx := ent.X() - ship.X()
					cdz := ent.Z() - ship.Z()
					d := float32(math.Hypot(float64(cdx), float64(cdz)))
					if d < minCrateDist {
						minCrateDist = d
						nearestCrateID = id
					}
				}
			}
			if nearestCrateID != 0 {
				_ = LaunchHook(bm.mgr.world, ship, nearestCrateID)
			}
		}

		// Priority D: Combat Target Acquisition & Naval Engagements
		var combatTarget *ShipEntity
		var minCombatDist float32 = BotCombatAggroRange

		for _, id := range bm.mgr.grid.QueryRadius(ship.X(), ship.Z(), BotCombatAggroRange) {
			if id == ship.ID() {
				continue
			}
			if ent, ok := bm.mgr.world.GetEntity(id); ok && ent.Type() == EntityShip {
				other := ent.(*ShipEntity)
				if other.IsDocked() || other.IsInvulnerable() {
					continue
				}
				dx := other.X() - ship.X()
				dz := other.Z() - ship.Z()
				d := float32(math.Hypot(float64(dx), float64(dz)))
				if d < minCombatDist {
					minCombatDist = d
					combatTarget = other
				}
			}
		}

		if combatTarget != nil {
			bot.combatTargetID = combatTarget.ID()
			dx := combatTarget.X() - ship.X()
			dz := combatTarget.Z() - ship.Z()
			dist := float32(math.Hypot(float64(dx), float64(dz)))
			aimYaw := float32(math.Atan2(float64(dx), float64(dz)))

			// Broadside Maneuvering:
			// If far, close in at full speed.
			// When within combat range, turn to circle the enemy bringing broadside cannons to bear.
			if dist > BotCombatCircleRadius+15.0 {
				bm.steerTowards(ship, combatTarget.X(), combatTarget.Z(), 5)
			} else {
				// Circle with an offset of ~75 degrees from line-of-sight
				circleAngle := aimYaw + bot.circlingDir*(float32(math.Pi)*0.42)
				bm.steerAngle(ship, circleAngle, 4)
			}

			// Fire broadside cannons when within range and ready
			if dist <= CannonMaxRange && ship.ReloadCooldownSec() <= 0 {
				valid, _ := ValidateBroadsideShot(ship.Heading(), aimYaw)
				if valid {
					_, _ = FireBroadside(bm.mgr.world, ship, aimYaw, dist)
				}
			}
			continue
		}

		// Priority E: Open-Sea Cruising between Waypoints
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

func (bm *BotManager) spawnBot() {
	shipID := bm.mgr.world.AllocID()
	name := pirateCaptainNames[rand.IntN(len(pirateCaptainNames))]

	spawnX, spawnZ := bm.mgr.sessionMgr.FindSafeSpawnCoordinates()

	ship := bm.mgr.world.NewShip(shipID, name, spawnX, spawnZ)
	// Seed initial cargo & gold for shipwreck salvage
	ship.AddGold(uint32(60 + rand.IntN(90)))
	ship.AddWood(uint16(10 + rand.IntN(20)))

	bm.mgr.world.AddEntity(ship)
	bm.mgr.grid.Insert(ship.ID(), ship.X(), ship.Z())

	worldSize := bm.mgr.worldSize
	margin := float32(800.0)
	usable := worldSize - 2*margin

	circlingDir := float32(1.0)
	if rand.IntN(2) == 0 {
		circlingDir = -1.0
	}

	bm.bots[shipID] = &botShipRecord{
		shipID:        shipID,
		targetX:       margin + rand.Float32()*usable,
		targetZ:       margin + rand.Float32()*usable,
		decisionTimer: rand.Float32() * 0.2,
		waypointTimer: 20.0 + rand.Float32()*30.0,
		circlingDir:   circlingDir,
	}
}

// despawnOneBot removes the most suitable bot to make room for human players.
// It prioritizes bots that are furthest from human players and not currently engaged in combat.
func (bm *BotManager) despawnOneBot() {
	if len(bm.bots) == 0 {
		return
	}

	humanPositions := bm.mgr.HumanPlayerPositions()
	var bestBotID uint32
	var maxScore float32 = -math.MaxFloat32

	for id, bot := range bm.bots {
		entity, exists := bm.mgr.world.GetEntity(id)
		if !exists || entity.Type() != EntityShip {
			bestBotID = id
			break
		}
		ship := entity.(*ShipEntity)

		if len(humanPositions) == 0 {
			bestBotID = id
			break
		}

		// Calculate minimum distance to any human player
		var minDistToHuman float32 = math.MaxFloat32
		for _, hp := range humanPositions {
			dx := ship.X() - hp.X
			dz := ship.Z() - hp.Z
			dist := float32(math.Hypot(float64(dx), float64(dz)))
			if dist < minDistToHuman {
				minDistToHuman = dist
			}
		}

		// Prefer bots far away from humans (in fog of war) and not in combat
		score := minDistToHuman
		if bot.combatTargetID != 0 {
			score -= 500.0 // heavily penalize despawning bots in active combat
		}

		if score > maxScore {
			maxScore = score
			bestBotID = id
		}
	}

	if bestBotID != 0 {
		bm.mgr.world.RemoveEntity(bestBotID)
		bm.mgr.grid.Remove(bestBotID)
		delete(bm.bots, bestBotID)
	}
}

func (bm *BotManager) steerTowards(ship *ShipEntity, targetX, targetZ float32, throttle int8) {
	dx := targetX - ship.X()
	dz := targetZ - ship.Z()
	desiredHeading := float32(math.Atan2(float64(dx), float64(dz)))
	bm.steerAngle(ship, desiredHeading, throttle)
}

func (bm *BotManager) steerAngle(ship *ShipEntity, desiredHeading float32, throttle int8) {
	angleDiff := NormalizeAngle(desiredHeading - ship.Heading())

	if angleDiff > 0.08 {
		ship.SetRudder(1)
	} else if angleDiff < -0.08 {
		ship.SetRudder(-1)
	} else {
		ship.SetRudder(0)
	}
	ship.SetThrottle(throttle)
}

