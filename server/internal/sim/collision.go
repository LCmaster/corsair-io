package sim

import (
	"math"

	"github.com/LCmaster/corsair-io/server/internal/config"
)

// ResolveShipCollisions detects overlapping ships and applies separation and velocity damping.
func ResolveShipCollisions(ships []*ShipEntity) {
	for i := 0; i < len(ships); i++ {
		for j := i + 1; j < len(ships); j++ {
			sA := ships[i]
			sB := ships[j]

			dx := sB.X() - sA.X()
			dz := sB.Z() - sA.Z()
			distSq := dx*dx + dz*dz
			minDist := sA.Radius() + sB.Radius()

			if distSq < minDist*minDist {
				dist := float32(math.Sqrt(float64(distSq)))
				var nx, nz float32
				if dist > 0.0001 {
					nx = dx / dist
					nz = dz / dist
				} else {
					nx = 1.0
					nz = 0.0
					dist = 0.0001
				}

				overlap := minDist - dist
				halfOverlap := overlap * 0.5

				sA.SetPos(sA.X()-nx*halfOverlap, sA.Z()-nz*halfOverlap)
				sB.SetPos(sB.X()+nx*halfOverlap, sB.Z()+nz*halfOverlap)

				// Velocity damping on bump (40% speed reduction)
				sA.SetSpeed(sA.Speed() * 0.60)
				sB.SetSpeed(sB.Speed() * 0.60)
			}
		}
	}
}

// ResolveIslandCollision pushes a ship outside an island's hard boundary if penetrating.
func ResolveIslandCollision(ship *ShipEntity, island config.Island) {
	dx := ship.X() - island.X
	dz := ship.Z() - island.Z
	distSq := dx*dx + dz*dz
	minDist := island.Radius + ship.Radius()

	if distSq < minDist*minDist {
		dist := float32(math.Sqrt(float64(distSq)))
		var nx, nz float32
		if dist > 0.0001 {
			nx = dx / dist
			nz = dz / dist
		} else {
			nx = 1.0
			nz = 0.0
		}

		ship.SetPos(island.X+nx*minDist, island.Z+nz*minDist)
		ship.SetSpeed(ship.Speed() * 0.60)
	}
}

// CalculateSandbarModifier returns the speed multiplier based on vessel draft in shallow waters.
func CalculateSandbarModifier(ship *ShipEntity, sandbars []config.Sandbar) float32 {
	for _, sb := range sandbars {
		dx := ship.X() - sb.X
		dz := ship.Z() - sb.Z
		distSq := dx*dx + dz*dz
		if distSq < sb.Radius*sb.Radius {
			// Sloop has shallow draft (100% rated, minor 0.95 visual drag)
			return 0.95
		}
	}
	return 1.0
}

// ClampWorldBounds restricts ship position within [0, worldSize].
func ClampWorldBounds(ship *ShipEntity, worldSize float32) {
	x := ship.X()
	z := ship.Z()

	if x < 0 {
		x = 0
	} else if x > worldSize {
		x = worldSize
	}

	if z < 0 {
		z = 0
	} else if z > worldSize {
		z = worldSize
	}

	ship.SetPos(x, z)
}
