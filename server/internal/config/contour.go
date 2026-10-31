package config

import (
	"math"
)

// ElevationSampler represents an elevation query function at local (lx, lz) coordinates.
type ElevationSampler func(lx, lz float32) float32

// ExtractCoastlinePolygon extracts a closed 2D polygon representing the sea-level (h=0) shoreline
// by ray-marching from the island center across N angular sectors from a rasterized HeightmapGrid.
func ExtractCoastlinePolygon(grid *HeightmapGrid, sectorCount int) [][2]float32 {
	return ExtractCoastlinePolygonFromSampler(grid.SampleLocal, grid.Extent, sectorCount)
}

// ExtractCoastlinePolygonFromSampler extracts a closed 2D polygon representing the sea-level (h=0) shoreline
// using any continuous or rasterized elevation sampler without requiring full grid allocation.
func ExtractCoastlinePolygonFromSampler(sampler ElevationSampler, extent float32, sectorCount int) [][2]float32 {
	if sectorCount < 16 {
		sectorCount = 32
	}

	poly := make([][2]float32, sectorCount)
	step := (2.0 * math.Pi) / float64(sectorCount)

	for i := 0; i < sectorCount; i++ {
		theta := float64(i) * step
		dirX := float32(math.Cos(theta))
		dirZ := float32(math.Sin(theta))

		// Find the outer zero-crossing radius r where elevation transitions from >= 0 to < 0
		rCoast := findShorelineRadiusFromSampler(sampler, extent, dirX, dirZ)
		poly[i] = [2]float32{
			dirX * rCoast,
			dirZ * rCoast,
		}
	}

	return poly
}

// findShorelineRadiusFromSampler finds the outer zero-crossing radius along ray (dirX, dirZ) using coarse search + bisection.
func findShorelineRadiusFromSampler(sampler ElevationSampler, extent float32, dirX, dirZ float32) float32 {
	maxR := extent * 0.95
	stepR := float32(8.0) // 8m coarse step

	lastPositiveR := float32(0.0)
	foundCrossing := false

	for r := float32(4.0); r <= maxR; r += stepR {
		h := sampler(dirX*r, dirZ*r)
		if h >= 0.0 {
			lastPositiveR = r
		} else {
			// Crosses into ocean
			foundCrossing = true
			break
		}
	}

	if !foundCrossing {
		return lastPositiveR
	}

	// Refine crossing via bisection root finding (5 iterations -> sub-meter precision)
	rLow := lastPositiveR
	rHigh := float32(math.Min(float64(rLow+stepR), float64(maxR)))

	for iter := 0; iter < 5; iter++ {
		rMid := (rLow + rHigh) * 0.5
		hMid := sampler(dirX*rMid, dirZ*rMid)
		if hMid >= 0.0 {
			rLow = rMid
		} else {
			rHigh = rMid
		}
	}

	return (rLow + rHigh) * 0.5
}

// GenerateTerritoryBoundary expands a closed 2D coastline polygon outward by a water buffer distance
// and applies smooth low-pass filtering to ensure a clean, smooth, non-self-intersecting docking territory boundary.
func GenerateTerritoryBoundary(coastline [][2]float32, bufferDist float32) [][2]float32 {
	n := len(coastline)
	if n < 3 {
		return coastline
	}

	// 1. Calculate radial distances and angles
	coastRadii := make([]float32, n)
	angles := make([]float64, n)
	for i := 0; i < n; i++ {
		x, z := coastline[i][0], coastline[i][1]
		coastRadii[i] = float32(math.Sqrt(float64(x*x + z*z)))
		angles[i] = math.Atan2(float64(z), float64(x))
	}

	// 2. Base territory radii = coastRadii + bufferDist
	bufferedRadii := make([]float32, n)
	for i := 0; i < n; i++ {
		bufferedRadii[i] = coastRadii[i] + bufferDist
	}

	// 3. Low-pass filter / smooth territory radii across angular neighbors (Gaussian kernel [0.2, 0.6, 0.2])
	smoothedRadii := make([]float32, n)
	for i := 0; i < n; i++ {
		prev := bufferedRadii[(i-1+n)%n]
		curr := bufferedRadii[i]
		next := bufferedRadii[(i+1)%n]
		smoothR := prev*0.20 + curr*0.60 + next*0.20

		// Safety clamp: territory radius must always maintain at least 80% of buffer distance beyond coast
		minAllowed := coastRadii[i] + bufferDist*0.80
		if smoothR < minAllowed {
			smoothR = minAllowed
		}
		smoothedRadii[i] = smoothR
	}

	// 4. Construct smooth territory vertices
	result := make([][2]float32, n)
	for i := 0; i < n; i++ {
		r := smoothedRadii[i]
		theta := angles[i]
		result[i] = [2]float32{
			r * float32(math.Cos(theta)),
			r * float32(math.Sin(theta)),
		}
	}

	return result
}
