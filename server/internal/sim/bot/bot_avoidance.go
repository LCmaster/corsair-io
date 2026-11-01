package bot

import (
	"github.com/LCmaster/corsair-io/server/internal/sim/entity"
	"math"

	"github.com/LCmaster/corsair-io/server/internal/config"
)

// CheckBoundaryAvoidance checks if the vessel is near the world edge (buffer: 250m).
func CheckBoundaryAvoidance(ship *entity.ShipEntity, worldSize float32) (escapeX, escapeZ float32, needed bool) {
	margin := float32(250.0)

	if ship.X() < margin {
		escapeX = margin + 150.0
		escapeZ = ship.Z()
		needed = true
	} else if ship.X() > worldSize-margin {
		escapeX = worldSize - margin - 150.0
		escapeZ = ship.Z()
		needed = true
	}

	if ship.Z() < margin {
		escapeZ = margin + 150.0
		if !needed {
			escapeX = ship.X()
		}
		needed = true
	} else if ship.Z() > worldSize-margin {
		escapeZ = worldSize - margin - 150.0
		if !needed {
			escapeX = ship.X()
		}
		needed = true
	}

	return escapeX, escapeZ, needed
}

// CheckIslandAvoidance checks if the vessel is too close to an island coastline (radius + 90m).
func CheckIslandAvoidance(ship *entity.ShipEntity, islands []config.Island) (escapeYaw float32, needed bool) {
	for _, isle := range islands {
		dx := ship.X() - isle.X
		dz := ship.Z() - isle.Z
		dist := float32(math.Hypot(float64(dx), float64(dz)))
		dangerDist := isle.Radius + 90.0

		if dist < dangerDist && dist > 1.0 {
			escapeYaw = float32(math.Atan2(float64(dx), float64(dz)))
			return escapeYaw, true
		}
	}
	return 0, false
}
