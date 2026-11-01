package spatial

import (
	"math"
)

// PolygonBoundingBox calculates the axis-aligned bounding box (minX, minZ, maxX, maxZ) of a 2D polygon.
func PolygonBoundingBox(poly [][2]float32) (minX, minZ, maxX, maxZ float32) {
	if len(poly) == 0 {
		return 0, 0, 0, 0
	}
	minX, maxX = poly[0][0], poly[0][0]
	minZ, maxZ = poly[0][1], poly[0][1]
	for i := 1; i < len(poly); i++ {
		x, z := poly[i][0], poly[i][1]
		if x < minX {
			minX = x
		}
		if x > maxX {
			maxX = x
		}
		if z < minZ {
			minZ = z
		}
		if z > maxZ {
			maxZ = z
		}
	}
	return minX, minZ, maxX, maxZ
}

// AABBIntersectsCircle tests if an axis-aligned bounding box intersects a circle.
func AABBIntersectsCircle(minX, minZ, maxX, maxZ, cx, cz, radius float32) bool {
	// Find closest point on AABB to circle center
	closestX := cx
	if closestX < minX {
		closestX = minX
	} else if closestX > maxX {
		closestX = maxX
	}

	closestZ := cz
	if closestZ < minZ {
		closestZ = minZ
	} else if closestZ > maxZ {
		closestZ = maxZ
	}

	dx := cx - closestX
	dz := cz - closestZ
	return (dx*dx + dz*dz) <= (radius * radius)
}

// AABBIntersectsSegment tests if an axis-aligned bounding box intersects or overlaps the bounding box of segment [p1 -> p2].
func AABBIntersectsSegment(minX, minZ, maxX, maxZ float32, p1, p2 [2]float32) bool {
	segMinX := p1[0]
	segMaxX := p2[0]
	if segMinX > segMaxX {
		segMinX, segMaxX = segMaxX, segMinX
	}
	segMinZ := p1[1]
	segMaxZ := p2[1]
	if segMinZ > segMaxZ {
		segMinZ, segMaxZ = segMaxZ, segMinZ
	}
	return !(segMaxX < minX || segMinX > maxX || segMaxZ < minZ || segMinZ > maxZ)
}

// IntersectSegments calculates the intersection between line segment [p1 -> p2] and [p3 -> p4].
// Returns hit bool, intersection point q, and interpolation parameter t in [0, 1] along [p1 -> p2].
func IntersectSegments(p1, p2, p3, p4 [2]float32) (bool, [2]float32, float32) {
	rx := p2[0] - p1[0]
	rz := p2[1] - p1[1]
	sx := p4[0] - p3[0]
	sz := p4[1] - p3[1]

	denom := rx*sz - rz*sx
	if math.Abs(float64(denom)) < 1e-8 {
		// Parallel or collinear
		return false, [2]float32{}, 0
	}

	qpx := p3[0] - p1[0]
	qpz := p3[1] - p1[1]

	t := (qpx*sz - qpz*sx) / denom
	u := (qpx*rz - qpz*rx) / denom

	if t >= 0.0 && t <= 1.0 && u >= 0.0 && u <= 1.0 {
		contact := [2]float32{
			p1[0] + t*rx,
			p1[1] + t*rz,
		}
		return true, contact, t
	}

	return false, [2]float32{}, 0
}

// SegmentIntersectsPolygon tests a swept line segment [p1 -> p2] against all edges of a polygon.
// Returns hit, earliest contact point, outward edge normal, and normalized tHit parameter in [0, 1].
func SegmentIntersectsPolygon(p1, p2 [2]float32, poly [][2]float32) (bool, [2]float32, [2]float32, float32) {
	n := len(poly)
	if n < 3 {
		return false, [2]float32{}, [2]float32{}, 0
	}

	// Bounding box early rejection
	bMinX, bMinZ, bMaxX, bMaxZ := PolygonBoundingBox(poly)
	if !AABBIntersectsSegment(bMinX, bMinZ, bMaxX, bMaxZ, p1, p2) {
		return false, [2]float32{}, [2]float32{}, 0
	}

	earliestT := float32(2.0)
	earliestContact := [2]float32{}
	earliestNormal := [2]float32{0, 1}
	hit := false

	for i := 0; i < n; i++ {
		p3 := poly[i]
		p4 := poly[(i+1)%n]

		segHit, contact, t := IntersectSegments(p1, p2, p3, p4)
		if segHit && t < earliestT {
			earliestT = t
			earliestContact = contact
			hit = true

			// Outward edge normal (CCW convention: (dz, -dx))
			edgeX := p4[0] - p3[0]
			edgeZ := p4[1] - p3[1]
			normX := edgeZ
			normZ := -edgeX
			normLen := float32(math.Sqrt(float64(normX*normX + normZ*normZ)))
			if normLen > 1e-6 {
				normX /= normLen
				normZ /= normLen
			} else {
				normX, normZ = 0, 1
			}

			// Ensure normal points toward the approaching ray origin p1
			rayDirX := p2[0] - p1[0]
			rayDirZ := p2[1] - p1[1]
			if (normX*rayDirX + normZ*rayDirZ) > 0 {
				normX = -normX
				normZ = -normZ
			}

			earliestNormal = [2]float32{normX, normZ}
		}
	}

	return hit, earliestContact, earliestNormal, earliestT
}

// PolygonSignedArea calculates the signed area of a 2D closed polygon.
// A positive result indicates counter-clockwise (CCW) winding.
func PolygonSignedArea(poly [][2]float32) float32 {
	n := len(poly)
	if n < 3 {
		return 0
	}
	var area float32
	for i := 0; i < n; i++ {
		j := (i + 1) % n
		area += poly[i][0]*poly[j][1] - poly[j][0]*poly[i][1]
	}
	return area * 0.5
}

// EnsureCounterClockwise returns a new polygon guaranteed to have counter-clockwise winding.
func EnsureCounterClockwise(poly [][2]float32) [][2]float32 {
	n := len(poly)
	if n < 3 {
		return poly
	}
	if PolygonSignedArea(poly) >= 0 {
		out := make([][2]float32, n)
		copy(out, poly)
		return out
	}
	// Reverse vertices
	out := make([][2]float32, n)
	for i := 0; i < n; i++ {
		out[i] = poly[n-1-i]
	}
	return out
}

// ExpandPolygon performs a Minkowski-style outward vertex offset of a closed polygon by offset meters.
// Handles convex and concave corners cleanly using outward vertex bisectors.
func ExpandPolygon(poly [][2]float32, offset float32) [][2]float32 {
	n := len(poly)
	if n < 3 || offset <= 0 {
		out := make([][2]float32, n)
		copy(out, poly)
		return out
	}

	ccwPoly := EnsureCounterClockwise(poly)
	expanded := make([][2]float32, n)

	// Precompute edge unit outward normals (CCW: edge (dx, dz) -> normal (dz, -dx))
	edgeNormals := make([][2]float32, n)
	for i := 0; i < n; i++ {
		next := (i + 1) % n
		edgeX := ccwPoly[next][0] - ccwPoly[i][0]
		edgeZ := ccwPoly[next][1] - ccwPoly[i][1]
		lenSq := edgeX*edgeX + edgeZ*edgeZ
		if lenSq > 1e-8 {
			invLen := 1.0 / float32(math.Sqrt(float64(lenSq)))
			edgeNormals[i] = [2]float32{edgeZ * invLen, -edgeX * invLen}
		} else {
			edgeNormals[i] = [2]float32{0, 1}
		}
	}

	for i := 0; i < n; i++ {
		prev := (i - 1 + n) % n
		nPrev := edgeNormals[prev]
		nCurr := edgeNormals[i]

		// Outward bisector direction
		bx := nPrev[0] + nCurr[0]
		bz := nPrev[1] + nCurr[1]
		bLenSq := bx*bx + bz*bz

		if bLenSq < 1e-6 {
			// Collinear or opposite
			bx, bz = nCurr[0], nCurr[1]
		} else {
			invBLen := 1.0 / float32(math.Sqrt(float64(bLenSq)))
			bx *= invBLen
			bz *= invBLen
		}

		// Bisector scale factor = 1 / dot(b, nCurr)
		dot := bx*nCurr[0] + bz*nCurr[1]
		scale := float32(1.0)
		if dot > 0.35 {
			scale = 1.0 / dot
		}
		// Clamp miter scale to avoid acute corner spikes
		if scale > 2.0 {
			scale = 2.0
		} else if scale < 0.7 {
			scale = 0.7
		}

		expanded[i] = [2]float32{
			ccwPoly[i][0] + bx*offset*scale,
			ccwPoly[i][1] + bz*offset*scale,
		}
	}

	return expanded
}

// PointInPolygon tests whether local point (px, pz) lies inside a closed 2D polygon using the ray-casting algorithm.
func PointInPolygon(px, pz float32, poly [][2]float32) bool {
	n := len(poly)
	if n < 3 {
		return false
	}

	inside := false
	for i := 0; i < n; i++ {
		j := (i - 1 + n) % n
		xi, zi := poly[i][0], poly[i][1]
		xj, zj := poly[j][0], poly[j][1]

		intersect := ((zi > pz) != (zj > pz)) &&
			(px < (xj-xi)*(pz-zi)/(zj-zi)+xi)
		if intersect {
			inside = !inside
		}
	}

	return inside
}

// ClosestPointOnSegment projects point P(px, pz) onto line segment AB.
// Returns the projected point Q(qx, qz) clamped to the segment, and squared distance |P - Q|^2.
func ClosestPointOnSegment(px, pz, ax, az, bx, bz float32) (float32, float32, float32) {
	abx := bx - ax
	abz := bz - az
	abLenSq := abx*abx + abz*abz

	if abLenSq < 1e-8 {
		dx := px - ax
		dz := pz - az
		return ax, az, dx*dx + dz*dz
	}

	// Normalized projection scalar t in [0, 1]
	apx := px - ax
	apz := pz - az
	t := (apx*abx + apz*abz) / abLenSq
	if t < 0 {
		t = 0
	} else if t > 1 {
		t = 1
	}

	qx := ax + t*abx
	qz := az + t*abz
	dx := px - qx
	dz := pz - qz
	return qx, qz, dx*dx + dz*dz
}

// ClosestPointOnPolygon finds the closest point Q on the polygon perimeter to local point P(px, pz),
// along with the outward-pointing unit normal at Q, Euclidean distance, and whether P is inside the polygon.
func ClosestPointOnPolygon(px, pz float32, poly [][2]float32) (qx, qz, nx, nz, dist float32, isInside bool) {
	n := len(poly)
	if n < 3 {
		return px, pz, 0, 1, 0, false
	}

	isInside = PointInPolygon(px, pz, poly)
	minDistSq := float32(math.MaxFloat32)
	bestQx, bestQz := px, pz
	bestNx, bestNz := float32(0), float32(1)

	for i := 0; i < n; i++ {
		ax, az := poly[i][0], poly[i][1]
		bx, bz := poly[(i+1)%n][0], poly[(i+1)%n][1]

		sqX, sqZ, dSq := ClosestPointOnSegment(px, pz, ax, az, bx, bz)
		if dSq < minDistSq {
			minDistSq = dSq
			bestQx = sqX
			bestQz = sqZ

			// Segment outward normal (assuming CCW winding: normal = (dz, -dx))
			edgeX := bx - ax
			edgeZ := bz - az
			segNx := edgeZ
			segNz := -edgeX
			normLen := float32(math.Sqrt(float64(segNx*segNx + segNz*segNz)))
			if normLen > 1e-6 {
				bestNx = segNx / normLen
				bestNz = segNz / normLen
			}
		}
	}

	dist = float32(math.Sqrt(float64(minDistSq)))

	// If point is outside and distance > 0, normal should point from Q to P
	if !isInside && dist > 1e-4 {
		bestNx = (px - bestQx) / dist
		bestNz = (pz - bestQz) / dist
	}

	return bestQx, bestQz, bestNx, bestNz, dist, isInside
}

