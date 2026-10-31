package config

import (
	"math"
	"math/rand/v2"
)

// LayoutCandidate represents a generated candidate island layout with its evaluation score.
type LayoutCandidate struct {
	Islands []Island
	Score   float64
}

// GeneratePoissonArchipelago generates exactly targetIslandCount (default 8) islands
// on an 8000x8000 ocean world using blue-noise / Poisson-disc candidate sampling
// and multi-criteria layout scoring.
func GeneratePoissonArchipelago(rng *rand.Rand, worldSize float32, margin float32, targetIslandCount int) ([]Island, []Sandbar) {
	if targetIslandCount <= 0 {
		targetIslandCount = 8
	}

	namesPool := GetIslandNames()
	nameIndices := rng.Perm(len(namesPool))

	usableMinX := margin + 300
	usableMaxX := worldSize - margin - 300
	usableMinZ := margin + 300
	usableMaxZ := worldSize - margin - 300

	minCenterDist := float32(1550.0)
	softMaxNearestNeighbor := float32(3500.0)
	minWaterClearance := float32(500.0) // Clearance between dock rings

	numCandidates := 48
	var bestCandidate *LayoutCandidate

	for candIdx := 0; candIdx < numCandidates; candIdx++ {
		var candidateIslands []Island

		// Attempt to sample targetIslandCount valid points
		for attempts := 0; attempts < 600 && len(candidateIslands) < targetIslandCount; attempts++ {
			x := usableMinX + float32(rng.Float64())*(usableMaxX-usableMinX)
			z := usableMinZ + float32(rng.Float64())*(usableMaxZ-usableMinZ)

			radius := float32(180 + rng.IntN(80))            // 180 to 260m
			dockRadius := radius + float32(160+rng.IntN(60)) // 340 to 480m

			// Nursery spawn zone clearance
			if hitsSpawnZone(x, z, dockRadius+100) {
				continue
			}
			if x < 2250 && z < 2150 {
				continue
			}

			// Pairwise distance and dock ring clearance checks
			valid := true
			for _, existing := range candidateIslands {
				dx := x - existing.X
				dz := z - existing.Z
				dist := float32(math.Hypot(float64(dx), float64(dz)))

				if dist < minCenterDist {
					valid = false
					break
				}
				requiredClearance := dockRadius + existing.DockRadius + minWaterClearance
				if dist < requiredClearance {
					valid = false
					break
				}
			}
			if !valid {
				continue
			}

			snapX := float32(math.Round(float64(x)/10.0) * 10.0)
			snapZ := float32(math.Round(float64(z)/10.0) * 10.0)

			islandID := uint8(len(candidateIslands) + 1)
			name := namesPool[nameIndices[len(candidateIslands)%len(namesPool)]]

			candidateIslands = append(candidateIslands, Island{
				Id:         islandID,
				Name:       name,
				X:          snapX,
				Z:          snapZ,
				Radius:     radius,
				DockRadius: dockRadius,
			})
		}

		if len(candidateIslands) < targetIslandCount {
			continue
		}

		// Evaluate candidate layout
		score := scoreLayout(candidateIslands, worldSize, softMaxNearestNeighbor)
		if bestCandidate == nil || score > bestCandidate.Score {
			bestCandidate = &LayoutCandidate{
				Islands: candidateIslands,
				Score:   score,
			}
		}
	}

	// Fallback guarantee: if strict Poisson sampling didn't produce enough in 48 candidate runs,
	// generate sequentially with decaying clearance.
	var finalIslands []Island
	if bestCandidate != nil && len(bestCandidate.Islands) == targetIslandCount {
		finalIslands = bestCandidate.Islands
	} else {
		finalIslands = generateFallbackIslands(rng, worldSize, margin, targetIslandCount, namesPool, nameIndices)
	}

	// Generate Submerged Ridge Saddles (3 to 5 Sandbars) between adjacent islands
	sandbars := generateSandbarsBetweenIslands(rng, finalIslands, worldSize, margin)

	return finalIslands, sandbars
}

// scoreLayout evaluates a candidate 8-island layout on spacing, navigation, coverage, and open ocean.
func scoreLayout(islands []Island, worldSize float32, softMaxNN float32) float64 {
	n := len(islands)
	if n < 2 {
		return 0
	}

	var totalNN float64
	var minNN float64 = 1e9
	var maxNN float64 = 0

	for i := 0; i < n; i++ {
		nearest := 1e9
		for j := 0; j < n; j++ {
			if i == j {
				continue
			}
			d := math.Hypot(float64(islands[i].X-islands[j].X), float64(islands[i].Z-islands[j].Z))
			if d < nearest {
				nearest = d
			}
		}
		totalNN += nearest
		if nearest < minNN {
			minNN = nearest
		}
		if nearest > maxNN {
			maxNN = nearest
		}
	}
	avgNN := totalNN / float64(n)

	// Spacing score: reward avg nearest neighbor in [1900, 2800]
	spacingScore := 1.0 - math.Abs(avgNN-2350.0)/1500.0
	if spacingScore < 0 {
		spacingScore = 0
	}

	// Navigation score: penalize extreme isolation
	navScore := 1.0
	if maxNN > float64(softMaxNN) {
		navScore -= (maxNN - float64(softMaxNN)) / 2000.0
	}
	if minNN < 1600.0 {
		navScore -= (1600.0 - minNN) / 1000.0
	}
	if navScore < 0 {
		navScore = 0
	}

	// Quadrant dispersion score
	var qCount [2][2]int
	half := float64(worldSize) / 2.0
	for _, isle := range islands {
		qx := 0
		if float64(isle.X) >= half {
			qx = 1
		}
		qz := 0
		if float64(isle.Z) >= half {
			qz = 1
		}
		qCount[qx][qz]++
	}
	coverageScore := 1.0
	for qx := 0; qx < 2; qx++ {
		for qz := 0; qz < 2; qz++ {
			if qCount[qx][qz] == 0 {
				coverageScore -= 0.25
			}
		}
	}

	return 0.35*spacingScore + 0.35*navScore + 0.30*coverageScore
}

func generateFallbackIslands(
	rng *rand.Rand,
	worldSize, margin float32,
	targetCount int,
	namesPool []string,
	nameIndices []int,
) []Island {
	var islands []Island
	minDist := float32(1300.0)

	for attempts := 0; attempts < 3000 && len(islands) < targetCount; attempts++ {
		x := margin + 300 + float32(rng.Float64())*(worldSize-2*margin-600)
		z := margin + 300 + float32(rng.Float64())*(worldSize-2*margin-600)

		radius := float32(180 + rng.IntN(80))
		dockRadius := radius + float32(160+rng.IntN(60))

		if hitsSpawnZone(x, z, dockRadius+100) || (x < 2250 && z < 2150) {
			continue
		}

		valid := true
		for _, existing := range islands {
			d := float32(math.Hypot(float64(x-existing.X), float64(z-existing.Z)))
			if d < minDist || d < dockRadius+existing.DockRadius+300.0 {
				valid = false
				break
			}
		}
		if !valid {
			continue
		}

		snapX := float32(math.Round(float64(x)/10.0) * 10.0)
		snapZ := float32(math.Round(float64(z)/10.0) * 10.0)

		islandID := uint8(len(islands) + 1)
		name := namesPool[nameIndices[len(islands)%len(namesPool)]]

		islands = append(islands, Island{
			Id:         islandID,
			Name:       name,
			X:          snapX,
			Z:          snapZ,
			Radius:     radius,
			DockRadius: dockRadius,
		})
	}

	return islands
}

func generateSandbarsBetweenIslands(rng *rand.Rand, islands []Island, worldSize, margin float32) []Sandbar {
	targetSandbars := 3 + rng.IntN(3) // 3 to 5 sandbars
	var sandbars []Sandbar
	sandbarID := uint8(1)

	// Find closest pairs of islands
	type pair struct {
		a, b Island
		dist float64
	}
	var pairs []pair
	for i := 0; i < len(islands); i++ {
		for j := i + 1; j < len(islands); j++ {
			d := math.Hypot(float64(islands[i].X-islands[j].X), float64(islands[i].Z-islands[j].Z))
			if d < 3600.0 {
				pairs = append(pairs, pair{islands[i], islands[j], d})
			}
		}
	}

	// Shuffle candidate pairs
	rng.Shuffle(len(pairs), func(i, j int) {
		pairs[i], pairs[j] = pairs[j], pairs[i]
	})

	for _, p := range pairs {
		if len(sandbars) >= targetSandbars {
			break
		}

		// Place sandbar near saddle midpoint between islands
		t := 0.40 + rng.Float64()*0.20
		midX := float64(p.a.X)*(1.0-t) + float64(p.b.X)*t
		midZ := float64(p.a.Z)*(1.0-t) + float64(p.b.Z)*t

		// Perpendicular jitter up to 150m
		dx := float64(p.b.X - p.a.X)
		dz := float64(p.b.Z - p.a.Z)
		length := math.Hypot(dx, dz)
		if length < 1e-4 {
			continue
		}
		perpX := -dz / length
		perpZ := dx / length
		latOffset := (rng.Float64() - 0.5) * 200.0

		sbX := float32(math.Round((midX+perpX*latOffset)/10.0) * 10.0)
		sbZ := float32(math.Round((midZ+perpZ*latOffset)/10.0) * 10.0)
		sbRadius := float32(100 + rng.IntN(35))

		if hitsSpawnZone(sbX, sbZ, sbRadius) {
			continue
		}
		if sbX < margin+sbRadius || sbX > worldSize-margin-sbRadius ||
			sbZ < margin+sbRadius || sbZ > worldSize-margin-sbRadius {
			continue
		}

		// Ensure clearance from islands
		clear := true
		for _, isle := range islands {
			d := float32(math.Hypot(float64(sbX-isle.X), float64(sbZ-isle.Z)))
			if d < isle.DockRadius+sbRadius+120.0 {
				clear = false
				break
			}
		}
		if !clear {
			continue
		}

		// Ensure clearance from other sandbars
		for _, existing := range sandbars {
			d := float32(math.Hypot(float64(sbX-existing.X), float64(sbZ-existing.Z)))
			if d < existing.Radius+sbRadius+120.0 {
				clear = false
				break
			}
		}
		if !clear {
			continue
		}

		// Strait angle and geographic classification between host islands
		straitAngle := float32(math.Atan2(float64(p.b.Z-p.a.Z), float64(p.b.X-p.a.X)))
		dist := float32(math.Hypot(float64(p.b.X-p.a.X), float64(p.b.Z-p.a.Z)))

		var arch SandbarArchetype
		isCape := sbX < margin*2.5 || sbX > worldSize-margin*2.5 || sbZ < margin*2.5 || sbZ > worldSize-margin*2.5

		if isCape {
			arch = ArchetypeHook
		} else if dist < 950.0 {
			arch = ArchetypeSRidge
		} else if sandbarID%2 == 0 {
			arch = ArchetypeCrescent
		} else {
			arch = ArchetypeTeardrop
		}

		poly := GenerateArchetypeSandbarPolygon(sbRadius, straitAngle, int64(sandbarID)*1013904223, arch)

		sandbars = append(sandbars, Sandbar{
			Id:        sandbarID,
			X:         sbX,
			Z:         sbZ,
			Radius:    sbRadius,
			Archetype: string(arch),
			Polygon:   poly,
		})
		sandbarID++
	}

	return sandbars
}

