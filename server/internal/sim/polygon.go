package sim

import (
	"math"
)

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

