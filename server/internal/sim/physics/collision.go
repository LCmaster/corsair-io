package physics

import (
	"math"

	"github.com/LCmaster/corsair-io/server/internal/config"
	"github.com/LCmaster/corsair-io/server/internal/sim/entity"
	"github.com/LCmaster/corsair-io/server/internal/sim/spatial"
)

// ResolveShipCollisions detects overlapping ships.
// Ship-to-ship ramming, physical separation, and speed damping have been removed:
// players pass freely through each other's ships without slowing down or taking collision damage.
func ResolveShipCollisions(ships []*entity.ShipEntity) {
	// No-op: ships pass through each other freely without slowing or taking damage.
}

// ResolveIslandCollisions checks all undocked ships against static island shorelines,
// clamping positions to the shore perimeter, applying tangential sliding, and deflecting heading outward.
func ResolveIslandCollisions(ships []*entity.ShipEntity, islands []config.Island) {
	for _, ship := range ships {
		if ship.IsDocked() {
			continue
		}
		for _, island := range islands {
			ResolveIslandCollision(ship, island)
		}
	}
}

// ResolveIslandCollision pushes a ship outside an island's hard boundary if penetrating or sweeping through,
// automatically reorients the ship along an outward-canted tangential escape path,
// applies angle-based speed retention with a 5-knot gliding floor, and activates
// a 0.5s escape steering lock.
// Uses swept segment anti-tunneling against the expanded collision polygon.
func ResolveIslandCollision(ship *entity.ShipEntity, island config.Island) {
	shipR := ship.Radius()
	if shipR <= 0 {
		shipR = 12.0
	}

	prevX, prevZ := ship.PrevX(), ship.PrevZ()
	if prevX == 0 && prevZ == 0 {
		prevX, prevZ = ship.X(), ship.Z()
	}
	currX, currZ := ship.X(), ship.Z()

	// Island local coordinates
	pPrev := [2]float32{prevX - island.X, prevZ - island.Z}
	pCurr := [2]float32{currX - island.X, currZ - island.Z}

	var colliding bool
	var nx, nz float32
	var clampX, clampZ float32

	if len(island.Coastline) >= 3 {
		// 1. Expand coastline polygon by vessel radius to form the authoritative Minkowski collision envelope
		collPoly := spatial.ExpandPolygon(island.Coastline, shipR)

		// 2. Swept segment vs collision polygon anti-tunneling check
		hit, contact, sweepNormal, _ := spatial.SegmentIntersectsPolygon(pPrev, pCurr, collPoly)

		// 3. Point-in-polygon penetration check for current position
		insideCurr := spatial.PointInPolygon(pCurr[0], pCurr[1], collPoly)

		if hit {
			colliding = true
			nx, nz = sweepNormal[0], sweepNormal[1]
			// Safe placement just outside the collision boundary (+0.05m separation margin)
			clampX = island.X + contact[0] + nx*0.05
			clampZ = island.Z + contact[1] + nz*0.05
		} else if insideCurr {
			// Inside collision envelope without swept intersection (e.g. spawned/teleported inside)
			qx, qz, outNx, outNz, _, _ := spatial.ClosestPointOnPolygon(pCurr[0], pCurr[1], collPoly)
			colliding = true
			nx, nz = outNx, outNz
			clampX = island.X + qx + nx*0.05
			clampZ = island.Z + qz + nz*0.05
		} else {
			// Proximity check to coastline
			qx, qz, outNx, outNz, edgeDist, insideCoast := spatial.ClosestPointOnPolygon(pCurr[0], pCurr[1], island.Coastline)
			if insideCoast || edgeDist < shipR {
				colliding = true
				nx, nz = outNx, outNz
				clampX = island.X + qx + nx*(shipR+0.05)
				clampZ = island.Z + qz + nz*(shipR+0.05)
			}
		}

		// Multi-contact sub-step resolution for acute concave corners / fjords (Track S3)
		if colliding {
			// Test if tangential projection would immediately penetrate an adjacent wall in this tick
			heading := ship.Heading()
			sinH := float32(math.Sin(float64(heading)))
			cosH := float32(math.Cos(float64(heading)))

			// Determine primary escape tangent
			dotCW := sinH*nz - cosH*nx
			var tx, tz float32
			if dotCW >= 0 {
				tx, tz = nz, -nx
			} else {
				tx, tz = -nz, nx
			}

			// Sub-step check along sliding tangent
			subP1 := [2]float32{clampX - island.X, clampZ - island.Z}
			subDist := float32(math.Max(2.0, float64(ship.Speed()*0.05)))
			subP2 := [2]float32{subP1[0] + tx*subDist, subP1[1] + tz*subDist}

			subHit, subContact, subNorm, _ := spatial.SegmentIntersectsPolygon(subP1, subP2, collPoly)
			if subHit {
				// Secondary collision detected in the same tick: evaluate crease angle
				cosCrease := nx*subNorm[0] + nz*subNorm[1]
				if cosCrease < -0.65 {
					// Acute wedge / dead-end bay: clamp firmly at corner contact
					clampX = island.X + subContact[0] + (nx+subNorm[0])*0.05
					clampZ = island.Z + subContact[1] + (nz+subNorm[1])*0.05
					// Reverse or cancel inward momentum
					ship.SetSpeed(5.0)
				}
			}
		}

	} else {
		// Legacy circular collision fallback
		collRadius := island.Radius
		if island.DockRadius > island.Radius {
			collRadius = (island.Radius + island.DockRadius) * 0.5
		}
		minDist := collRadius + shipR

		dx := currX - island.X
		dz := currZ - island.Z
		distSq := dx*dx + dz*dz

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

// EvaluateSandbarDepth returns the continuous water depth in meters (negative elevation) at (worldX, worldZ)
// under the influence of sandbar sb, and whether the point is within the sandbar footprint.
// Matches the continuous bathymetric slope of the client SandbarMesh down to -12.0m seafloor.
func EvaluateSandbarDepth(worldX, worldZ float32, sb config.Sandbar) (depth float32, inside bool) {
	dx := worldX - sb.X
	dz := worldZ - sb.Z

	const ambientDepth float32 = -12.0 // Deep ocean seabed
	const crestDepth float32 = -0.75   // Shallowest sandbar ridge crest
	const rimDepth float32 = -2.50     // Outer footprint perimeter depth

	if len(sb.Polygon) >= 3 {
		_, _, _, _, dist, isInside := spatial.ClosestPointOnPolygon(dx, dz, sb.Polygon)
		if isInside {
			// Inside footprint: interpolate from crestDepth at spine to rimDepth at perimeter
			centerDist := float32(math.Sqrt(float64(dx*dx + dz*dz)))
			maxR := sb.Radius
			if maxR <= 0 {
				maxR = 50.0
			}
			t := centerDist / maxR
			if t > 1.0 {
				t = 1.0
			}
			// Cubic smoothstep curve: 3*t^2 - 2*t^3
			s := t * t * (3.0 - 2.0*t)
			return crestDepth + (rimDepth-crestDepth)*s, true
		}

		// Submerged submarine apron extending out to 1.45 * Radius (matching SandbarMesh bathymetric slope)
		apronWidth := sb.Radius * 0.45
		if apronWidth <= 0 {
			apronWidth = 25.0
		}
		if dist < apronWidth {
			u := dist / apronWidth
			s := u * u * (3.0 - 2.0*u)
			return rimDepth + (ambientDepth-rimDepth)*s, false
		}
		return ambientDepth, false
	}

	// Circular fallback
	distSq := dx*dx + dz*dz
	rSq := sb.Radius * sb.Radius
	if distSq <= rSq {
		dist := float32(math.Sqrt(float64(distSq)))
		t := dist / sb.Radius
		s := t * t * (3.0 - 2.0*t)
		return crestDepth + (rimDepth-crestDepth)*s, true
	}
	dist := float32(math.Sqrt(float64(distSq)))
	apronWidth := sb.Radius * 0.45
	if dist < sb.Radius+apronWidth {
		u := (dist - sb.Radius) / apronWidth
		s := u * u * (3.0 - 2.0*u)
		return rimDepth + (ambientDepth-rimDepth)*s, false
	}

	return ambientDepth, false
}

// CalculateSandbarModifier returns the speed multiplier based on vessel draft in shallow waters.
// Clearance C = |waterDepth| - draft:
// - C > 0.60m: full speed (multiplier 1.0)
// - 0.0 < C <= 0.60m: shallow water turbulence drag (0.85 to 1.0)
// - C <= 0.0m: keel grounding on sand (0.35 to 0.60 progressive braking)
func CalculateSandbarModifier(ship *entity.ShipEntity, sandbars []config.Sandbar) float32 {
	if len(sandbars) == 0 {
		return 1.0
	}

	// Find minimum depth (shallowest shoal) at vessel position
	minDepth := float32(-12.0)
	hasShoal := false

	for _, sb := range sandbars {
		depth, _ := EvaluateSandbarDepth(ship.X(), ship.Z(), sb)
		if depth > -12.0 {
			if !hasShoal || depth > minDepth {
				minDepth = depth
				hasShoal = true
			}
		}
	}

	if !hasShoal {
		return 1.0
	}

	// Water depth is absolute magnitude |minDepth|
	waterDepth := float32(math.Abs(float64(minDepth)))
	draft := ship.Draft()
	clearance := waterDepth - draft

	if clearance > 0.60 {
		return 1.0
	}
	if clearance > 0.0 {
		// Shallow turbulence: 0.85 at C=0 to 1.0 at C=0.60
		ratio := clearance / 0.60
		return 0.85 + 0.15*ratio
	}

	// Grounding: clearance <= 0 (keel is scraping or lodged into sand)
	// Progressive drag between 0.35 (severe grounding) and 0.60 (touching)
	groundRatio := float32(math.Max(0.0, float64(1.0+clearance)))
	return 0.35 + 0.25*groundRatio
}

// ClampWorldBounds restricts ship position within [radius, worldSize - radius]
// and applies smooth perimeter sliding without collision damage.
func ClampWorldBounds(ship *entity.ShipEntity, worldSize float32) {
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
func ClampCrateBounds(crate *entity.CrateEntity, worldSize float32) {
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
