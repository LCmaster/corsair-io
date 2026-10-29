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

// ResolveIslandCollisions checks all undocked ships against static island shorelines,
// clamping positions to the shore perimeter, applying tangential sliding, and deflecting heading outward.
func ResolveIslandCollisions(ships []*ShipEntity, islands []config.Island) {
	for _, ship := range ships {
		if ship.IsDocked() {
			continue
		}
		for _, island := range islands {
			ResolveIslandCollision(ship, island)
		}
	}
}

// ResolveIslandCollision pushes a ship outside an island's hard boundary if penetrating,
// dampens speed, cancels penetrating velocity, and gently deflects heading outward for smooth tangential sliding.
// The hard collision boundary is placed halfway between the island landmass and its docking perimeter ring:
// R_collision = (island.Radius + island.DockRadius) / 2
func ResolveIslandCollision(ship *ShipEntity, island config.Island) {
	dx := ship.X() - island.X
	dz := ship.Z() - island.Z
	distSq := dx*dx + dz*dz

	collRadius := island.Radius
	if island.DockRadius > island.Radius {
		collRadius = (island.Radius + island.DockRadius) * 0.5
	}
	minDist := collRadius + ship.Radius()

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

		// Firmly clamp ship outside physical island shoreline perimeter
		ship.SetPos(island.X+nx*minDist, island.Z+nz*minDist)
		ship.SetLateralSpeed(0)

		// Decompose heading velocity to assist outward steering
		heading := ship.Heading()
		vx := float32(math.Sin(float64(heading)))
		vz := float32(math.Cos(float64(heading)))
		dot := vx*nx + vz*nz // inward normal component (negative when sailing into land)

		if dot < 0 {
			// Outward heading assist: nudge bow away from island center towards tangential coast
			normalAngle := float32(math.Atan2(float64(nx), float64(nz)))
			relAngle := NormalizeAngle(heading - normalAngle)
			var deflection float32 = 0.08
			if relAngle > 0 {
				ship.SetHeading(NormalizeAngle(heading + deflection))
			} else {
				ship.SetHeading(NormalizeAngle(heading - deflection))
			}
		}

		// Velocity damping on shore scrape (40% speed reduction)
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

// ClampWorldBounds restricts ship position within [radius, worldSize - radius]
// and applies smooth perimeter sliding without collision damage.
func ClampWorldBounds(ship *ShipEntity, worldSize float32) {
	radius := ship.Radius()
	if radius <= 0 {
		radius = 12.0
	}

	minX := radius
	maxX := worldSize - radius
	minZ := radius
	maxZ := worldSize - radius

	x := ship.X()
	z := ship.Z()

	clampedX := false
	clampedZ := false

	if x <= minX {
		x = minX
		clampedX = true
	} else if x >= maxX {
		x = maxX
		clampedX = true
	}

	if z <= minZ {
		z = minZ
		clampedZ = true
	} else if z >= maxZ {
		z = maxZ
		clampedZ = true
	}

	ship.SetPos(x, z)

	// Smooth Perimeter Sliding:
	// When contacting a boundary, zero out any outward lateral keel drift towards that boundary
	// to ensure smooth, unhindered parallel sliding along the perimeter.
	if clampedX || clampedZ {
		heading := ship.Heading()
		cosH := float32(math.Cos(float64(heading)))
		sinH := float32(math.Sin(float64(heading)))

		latSpeed := ship.LateralSpeed()
		// Outward lateral velocity component: (cosH * latSpeed, -sinH * latSpeed)
		if clampedX && ((x == minX && cosH*latSpeed < 0) || (x == maxX && cosH*latSpeed > 0)) {
			ship.SetLateralSpeed(0)
		}
		if clampedZ && ((z == minZ && -sinH*latSpeed < 0) || (z == maxZ && -sinH*latSpeed > 0)) {
			ship.SetLateralSpeed(0)
		}
	}
}

// ClampCrateBounds restricts floating loot crates within [margin, worldSize - margin].
func ClampCrateBounds(crate *CrateEntity, worldSize float32) {
	const margin float32 = 4.0
	x := crate.X()
	z := crate.Z()

	if x < margin {
		x = margin
	} else if x > worldSize-margin {
		x = worldSize - margin
	}

	if z < margin {
		z = margin
	} else if z > worldSize-margin {
		z = worldSize - margin
	}

	crate.SetPos(x, z)
}
