package sim

import (
	"math"
	"math/rand/v2"
	"sync"
)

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
	DefaultMaxPlayers = 32

	// DefaultTargetBots is an alias for DefaultMaxPlayers for backward compatibility.
	DefaultTargetBots = DefaultMaxPlayers

	// BotDecisionIntervalSec controls how frequently bot steering and combat targets are evaluated.
	BotDecisionIntervalSec float32 = 0.25

	// BotCombatAggroRange is the perception bubble for aggressive corsairs (tightened from 220m to 120m).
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
	"Calico Jack", "Barnaby Bones", "Cutthroat Ned", "Mad Anne",
	"Blackheart Pete", "Captain Flint", "Redbeard Morgan", "Scurvy Dan",
	"Silver-Tongue Sam", "Peg-Leg Joe", "Bloody Mary Read", "Ironhook Kidd",
	"Edward Teach", "Samuel Bellamy", "Charles Vane", "Anne Bonny",
	"Henry Every", "William Kidd", "Francois l'Olonnais", "Jean Lafitte",
	"Bartholomew Roberts", "Thomas Tew", "Howell Davis", "Richard Worley",
	"Grace O'Malley", "Cannonball Kelly", "Kraken's Bane",
}

var pirateCaptainNames = append(append(traderCaptainNames, patrolCaptainNames...), corsairCaptainNames...)

type botShipRecord struct {
	shipID         uint32
	archetype      BotArchetype
	targetX        float32
	targetZ        float32
	decisionTimer  float32
	waypointTimer  float32
	combatTargetID uint32
	chaseTimer     float32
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

		// De-Aggro Check: If currently pursuing a target, verify target validity and leash
		if bot.combatTargetID != 0 {
			targetEnt, exists := bm.mgr.world.GetEntity(bot.combatTargetID)
			deAggro := false

			if !exists || targetEnt.Type() != EntityShip {
				deAggro = true
			} else {
				targetShip := targetEnt.(*ShipEntity)
				if targetShip.IsDocked() || targetShip.IsInvulnerable() || targetShip.Health() == 0 {
					deAggro = true
				} else {
					dx := targetShip.X() - ship.X()
					dz := targetShip.Z() - ship.Z()
					dist := float32(math.Hypot(float64(dx), float64(dz)))

					// De-aggro condition 1: target opened distance beyond leash range (175m)
					if dist > BotDeAggroDistance {
						deAggro = true
					}

					// De-aggro condition 2: pursuit lasted too long without hits
					bot.chaseTimer += dt
					if bot.chaseTimer > BotMaxChaseDurationSec {
						deAggro = true
					}
				}
			}

			if deAggro {
				bot.combatTargetID = 0
				bot.chaseTimer = 0
			}
		}

		// Priority D: Combat Target Acquisition & Naval Engagements
		var combatTarget *ShipEntity

		// Trader Behavior: Never initiates combat. If attacked, flees from attacker.
		if bot.archetype == BotArchetypeTrader {
			if ship.CombatLockoutSec() > 0 && ship.LastAttackerID() != 0 {
				if ent, ok := bm.mgr.world.GetEntity(ship.LastAttackerID()); ok && ent.Type() == EntityShip {
					attackerShip := ent.(*ShipEntity)
					if !attackerShip.IsDocked() && attackerShip.Health() > 0 {
						dx := ship.X() - attackerShip.X()
						dz := ship.Z() - attackerShip.Z()
						dist := float32(math.Hypot(float64(dx), float64(dz)))
						if dist < BotDeAggroDistance {
							escapeAngle := float32(math.Atan2(float64(dx), float64(dz)))
							bm.steerAngle(ship, escapeAngle, 4)
							continue
						}
					}
				}
			}
			// Trader does not initiate combat; falls through to Priority E (cruising/salvage)
		} else {
			// Patrol or Corsair:
			// If attacked recently, retaliate against attacker
			if bot.combatTargetID == 0 && ship.CombatLockoutSec() > 0 && ship.LastAttackerID() != 0 {
				if ent, ok := bm.mgr.world.GetEntity(ship.LastAttackerID()); ok && ent.Type() == EntityShip {
					attacker := ent.(*ShipEntity)
					if !attacker.IsDocked() && !attacker.IsInvulnerable() && attacker.Health() > 0 {
						dx := attacker.X() - ship.X()
						dz := attacker.Z() - ship.Z()
						dist := float32(math.Hypot(float64(dx), float64(dz)))
						if dist <= BotDeAggroDistance {
							bot.combatTargetID = attacker.ID()
							bot.chaseTimer = 0
						}
					}
				}
			}

			// If still idle, scan within archetype's aggro radius (80m for patrol, 120m for corsair)
			if bot.combatTargetID == 0 {
				aggroRange := BotPatrolAggroRange
				if bot.archetype == BotArchetypeCorsair {
					aggroRange = BotCombatAggroRange
				}

				var minCombatDist float32 = aggroRange
				for _, id := range bm.mgr.grid.QueryRadius(ship.X(), ship.Z(), aggroRange) {
					if id == ship.ID() {
						continue
					}
					if ent, ok := bm.mgr.world.GetEntity(id); ok && ent.Type() == EntityShip {
						other := ent.(*ShipEntity)
						if other.IsDocked() || other.IsInvulnerable() || other.Health() == 0 {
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
					bot.chaseTimer = 0
				}
			} else {
				if ent, ok := bm.mgr.world.GetEntity(bot.combatTargetID); ok && ent.Type() == EntityShip {
					combatTarget = ent.(*ShipEntity)
				}
			}

			if combatTarget != nil {
				dx := combatTarget.X() - ship.X()
				dz := combatTarget.Z() - ship.Z()
				dist := float32(math.Hypot(float64(dx), float64(dz)))
				aimYaw := float32(math.Atan2(float64(dx), float64(dz)))

				// Pursuit Speed: Pursues at notch 4 (28 knots), allowing human players at notch 5 (35 knots)
				// to pull away, break line of sight, and de-aggro!
				if dist > BotCombatCircleRadius+15.0 {
					bm.steerTowards(ship, combatTarget.X(), combatTarget.Z(), 4)
				} else {
					// Circle with an offset of ~75 degrees from line-of-sight
					circleAngle := aimYaw + bot.circlingDir*(float32(math.Pi)*0.42)
					bm.steerAngle(ship, circleAngle, 3)
				}

				// Fire broadside cannons when within range and ready
				if dist <= CannonMaxRange && ship.ReloadCooldownSec() <= 0 {
					valid, _ := ValidateBroadsideShot(ship.Heading(), aimYaw)
					if valid {
						_, _ = FireBroadside(bm.mgr.world, ship, aimYaw, dist)
						bot.chaseTimer = 0 // reset chase timer on firing
					}
				}
				continue
			}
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

	spawnX, spawnZ := bm.mgr.sessionMgr.FindSafeSpawnCoordinates()

	ship := bm.mgr.world.NewShip(shipID, name, spawnX, spawnZ)
	// Archetype-themed starting cargo & gold for shipwreck salvage
	switch archetype {
	case BotArchetypeTrader:
		ship.AddGold(uint32(120 + rand.IntN(120)))
		ship.AddWood(uint16(20 + rand.IntN(20)))
	case BotArchetypePatrol:
		ship.AddGold(uint32(50 + rand.IntN(60)))
		ship.AddWood(uint16(15 + rand.IntN(15)))
	case BotArchetypeCorsair:
		ship.AddGold(uint32(80 + rand.IntN(90)))
		ship.AddWood(uint16(10 + rand.IntN(15)))
	}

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
		archetype:     archetype,
		targetX:       margin + rand.Float32()*usable,
		targetZ:       margin + rand.Float32()*usable,
		decisionTimer: rand.Float32() * 0.2,
		waypointTimer: 20.0 + rand.Float32()*30.0,
		circlingDir:   circlingDir,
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

