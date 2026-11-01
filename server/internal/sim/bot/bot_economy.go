package bot

import (
	"github.com/LCmaster/corsair-io/server/internal/sim/entity"
	"math"
	"math/rand/v2"

	"github.com/LCmaster/corsair-io/server/internal/config"
)

// stepTraderCruising handles merchant routes from port to port with cargo trading.
func (bm *BotManager) stepTraderCruising(ship *entity.ShipEntity, bot *botShipRecord, islands []config.Island, dt float32) {
	// If docked at port, hold position/throttle 0 while trading
	if bot.dockWaitTimer > 0 {
		bot.dockWaitTimer -= dt
		ship.SetThrottle(0)
		ship.SetRudder(0)
		if bot.dockWaitTimer <= 0 {
			// Depart for the next island!
			bot.homeIslandIdx = bot.targetIslandIdx
			bot.targetIslandIdx = (bot.targetIslandIdx + 1 + rand.IntN(len(islands)-1)) % len(islands)
			dest := islands[bot.targetIslandIdx]
			bot.targetX = dest.X
			bot.targetZ = dest.Z
		}
		return
	}

	// Check arrival at destination port
	targetIsle := islands[bot.targetIslandIdx]
	dx := targetIsle.X - ship.X()
	dz := targetIsle.Z - ship.Z()
	distToDest := float32(math.Hypot(float64(dx), float64(dz)))

	if distToDest < targetIsle.DockRadius+25.0 {
		// Enter safe harbor & commence trading
		bot.dockWaitTimer = 15.0 + rand.Float32()*15.0
		ship.SetThrottle(0)
		ship.SetRudder(0)
		return
	}

	// Sail along trade corridor towards destination port
	bm.steerTowards(ship, targetIsle.X, targetIsle.Z, 3)
}

// stepPatrolCruising handles coastal defense perimeter patrols around an island.
func (bm *BotManager) stepPatrolCruising(ship *entity.ShipEntity, bot *botShipRecord, islands []config.Island) {
	homeIsle := islands[bot.homeIslandIdx]
	orbitR := homeIsle.DockRadius + 35.0
	bot.patrolAngle += 0.035 * bot.circlingDir
	bot.targetX = homeIsle.X + float32(math.Cos(float64(bot.patrolAngle)))*orbitR
	bot.targetZ = homeIsle.Z + float32(math.Sin(float64(bot.patrolAngle)))*orbitR
	bm.steerTowards(ship, bot.targetX, bot.targetZ, 3)
}

// stepCorsairCruising handles pirate ambush routes along sea lanes.
func (bm *BotManager) stepCorsairCruising(ship *entity.ShipEntity, bot *botShipRecord, islands []config.Island) {
	dx := bot.targetX - ship.X()
	dz := bot.targetZ - ship.Z()
	waypointDist := float32(math.Hypot(float64(dx), float64(dz)))

	if bot.waypointTimer <= 0 || waypointDist < 75.0 {
		home := islands[bot.homeIslandIdx]
		dest := islands[bot.targetIslandIdx]
		t := 0.2 + rand.Float32()*0.6
		bot.targetX = home.X + (dest.X-home.X)*t + (rand.Float32()-0.5)*350.0
		bot.targetZ = home.Z + (dest.Z-home.Z)*t + (rand.Float32()-0.5)*350.0
		bot.waypointTimer = 25.0 + rand.Float32()*25.0
	}
	bm.steerTowards(ship, bot.targetX, bot.targetZ, 3)
}

