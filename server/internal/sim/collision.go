package sim

import (
	"math"

	"github.com/LCmaster/corsair-io/server/internal/config"
)

// ResolveShipCollisions detects overlapping ships.
// Ship-to-ship ramming, physical separation, and speed damping have been removed:
// players pass freely through each other's ships without slowing down or taking collision damage.
func ResolveShipCollisions(ships []*ShipEntity) {
	// No-op: ships pass through each other freely without slowing or taking damage.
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
// automatically reorients the ship along an outward-canted tangential escape path,
// applies angle-based speed retention with a 5-knot gliding floor, and activates
// a 0.5s escape steering lock.
// The hard collision boundary is placed halfway between the island landmass and its docking perimeter ring:
// R_collision = (island.Radius + island.DockRadius) / 2
func ResolveIslandCollision(ship *ShipEntity, island config.Island) {
	dx := ship.X() - island.X
	dz := ship.Z() - island.Z
	distSq := dx*dx + dz*dz

	var colliding bool
	var nx, nz float32
	var clampX, clampZ float32

	if len(island.Coastline) > 0 {
		// Shape-aware 2D coastline polygon collision
		qx, qz, outNx, outNz, edgeDist, inside := ClosestPointOnPolygon(dx, dz, island.Coastline)
		shipR := ship.Radius()

		if inside {
			// Penetrated into land: push out to perimeter + ship radius
			colliding = true
			nx, nz = outNx, outNz
			clampX = island.X + qx + nx*shipR
			clampZ = island.Z + qz + nz*shipR
		} else if edgeDist < shipR {
			// Touching or overlapping shoreline
			colliding = true
			nx, nz = outNx, outNz
			clampX = island.X + qx + nx*shipR
			clampZ = island.Z + qz + nz*shipR
		}
	} else {
		// Legacy circular collision fallback
		collRadius := island.Radius
		if island.DockRadius > island.Radius {
			collRadius = (island.Radius + island.DockRadius) * 0.5
		}
		minDist := collRadius + ship.Radius()

		if distSq < minDist*minDist {
			colliding = true
			dist := float32(math.Sqrt(float64(distSq)))
			if dist > 0.0001 {
				nx = dx / dist
				nz = dz / dist
			} else {
				nx = 1.0
				nz = 0.0
			}
			clampX = island.X + nx*minDist
			clampZ = island.Z + nz*minDist
		}
	}

	if colliding {
		// Firmly clamp ship outside physical island shoreline perimeter
		ship.SetPos(clampX, clampZ)
		ship.SetLateralSpeed(0)

		heading := ship.Heading()
		sinH := float32(math.Sin(float64(heading)))
		cosH := float32(math.Cos(float64(heading)))

		// 1. Momentum-driven tangent selection (CW vs CCW)
		// Tangent vectors: CW = (nz, -nx), CCW = (-nz, nx)
		dotCW := sinH*nz - cosH*nx
		var tx, tz float32
		if dotCW >= 0 {
			tx, tz = nz, -nx
		} else {
			tx, tz = -nz, nx
		}

		// 2. Escape tangent angle with 5-degree outward cant toward open sea
		thetaTan := float32(math.Atan2(float64(tx), float64(tz)))
		thetaNormal := float32(math.Atan2(float64(nx), float64(nz)))
		const outwardCant = float32(5.0 * math.Pi / 180.0) // 5 degrees ~ 0.087 rad

		diff := NormalizeAngle(thetaNormal - thetaTan)
		var targetHeading float32
		if diff > 0 {
			targetHeading = NormalizeAngle(thetaTan + outwardCant)
		} else {
			targetHeading = NormalizeAngle(thetaTan - outwardCant)
		}

		// 3. Swift smooth angular slew (over ~0.25s at 4.0 rad/s = 0.20 rad/tick at 20 Hz)
		const maxSlewStep = float32(0.20)
		deltaAngle := NormalizeAngle(targetHeading - heading)
		if deltaAngle > maxSlewStep {
			deltaAngle = maxSlewStep
		} else if deltaAngle < -maxSlewStep {
			deltaAngle = -maxSlewStep
		}
		ship.SetHeading(NormalizeAngle(heading + deltaAngle))

		// 4. Angle-based speed retention with 5.0 knot gliding floor
		cosAlpha := -(sinH*nx + cosH*nz) // inward normal component
		currentSpeed := ship.Speed()
		if cosAlpha > 0 {
			var eta float32
			if cosAlpha <= 0.3 {
				eta = 0.80 // glancing collision
			} else if cosAlpha >= 0.8 {
				eta = 0.50 // head-on collision
			} else {
				eta = 0.80 - 0.30*((cosAlpha-0.3)/0.5)
			}
			currentSpeed = currentSpeed * eta
		}
		if currentSpeed < 5.0 {
			currentSpeed = 5.0
		}
		ship.SetSpeed(currentSpeed)

		// 5. Temporary 0.5s steering lock along escape trajectory
		ship.SetCollisionEscapeTimer(0.50)
	}
}

// CalculateSandbarModifier returns the speed multiplier based on vessel draft in shallow waters.
func CalculateSandbarModifier(ship *ShipEntity, sandbars []config.Sandbar) float32 {
	for _, sb := range sandbars {
		dx := ship.X() - sb.X
		dz := ship.Z() - sb.Z
		if len(sb.Polygon) >= 3 {
			if PointInPolygon(dx, dz, sb.Polygon) {
				// Sloop has shallow draft (100% rated, minor 0.95 visual drag)
				return 0.95
			}
		} else {
			distSq := dx*dx + dz*dz
			if distSq < sb.Radius*sb.Radius {
				return 0.95
			}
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
