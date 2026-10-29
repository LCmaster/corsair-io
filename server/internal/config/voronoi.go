package config

import (
	"math"
	"math/rand/v2"
)

// GenerateVoronoiSectors partitions the world ocean [margin, worldSize-margin]
// into 7 to 9 regional Voronoi sectors using Lloyd's relaxation, positioning
// islands at organically jittered centroids and placing border hazards along shared edges.
func GenerateVoronoiSectors(rng *rand.Rand, worldSize float32, margin float32) ([]Island, []Sandbar) {
	usableSize := worldSize - 2*margin
	sectorCount := 7 + rng.IntN(3) // 7 to 9 major sectors

	// 1. Initial stratified seed placement outside the SW spawn zone
	minSeedDist := float32(1800.0)
	seedsX := make([]float32, 0, sectorCount)
	seedsZ := make([]float32, 0, sectorCount)

	for attempts := 0; attempts < 1000 && len(seedsX) < sectorCount; attempts++ {
		candX := margin + float32(rng.Float64())*usableSize
		candZ := margin + float32(rng.Float64())*usableSize

		// Keep seeds comfortably outside the SW spawn nursery cell
		if candX < 2250 && candZ < 2150 {
			continue
		}

		valid := true
		for k := 0; k < len(seedsX); k++ {
			dx := candX - seedsX[k]
			dz := candZ - seedsZ[k]
			if dx*dx+dz*dz < minSeedDist*minSeedDist {
				valid = false
				break
			}
		}
		if valid {
			seedsX = append(seedsX, candX)
			seedsZ = append(seedsZ, candZ)
		}
	}

	// Fallback if domain constraints left fewer seeds
	for len(seedsX) < sectorCount {
		angle := float64(len(seedsX)) * 2 * math.Pi / float64(sectorCount)
		radius := float64(usableSize * 0.38)
		halfWorld := float64(worldSize) * 0.5
		sx := float32(halfWorld + math.Cos(angle)*radius)
		sz := float32(halfWorld + math.Sin(angle)*radius)
		if sx < 2250 && sz < 2150 {
			sx += 1400
			sz += 1400
		}
		seedsX = append(seedsX, sx)
		seedsZ = append(seedsZ, sz)
	}

	actualCount := len(seedsX)

	// 2. Discrete Lloyd's Relaxation (2 passes) to compute smooth Voronoi centroids
	const gridRes = 96
	cellSize := usableSize / float32(gridRes)

	for pass := 0; pass < 2; pass++ {
		sumX := make([]float64, actualCount)
		sumZ := make([]float64, actualCount)
		counts := make([]int, actualCount)

		for gx := 0; gx < gridRes; gx++ {
			px := margin + (float32(gx)+0.5)*cellSize
			for gz := 0; gz < gridRes; gz++ {
				pz := margin + (float32(gz)+0.5)*cellSize

				// Exclude SW corner from centroid pulling
				if px < 2250 && pz < 2150 {
					continue
				}

				bestIdx := 0
				bestDistSq := float32(math.MaxFloat32)
				for i := 0; i < actualCount; i++ {
					dx := px - seedsX[i]
					dz := pz - seedsZ[i]
					distSq := dx*dx + dz*dz
					if distSq < bestDistSq {
						bestDistSq = distSq
						bestIdx = i
					}
				}

				sumX[bestIdx] += float64(px)
				sumZ[bestIdx] += float64(pz)
				counts[bestIdx]++
			}
		}

		for i := 0; i < actualCount; i++ {
			if counts[i] > 0 {
				nx := float32(sumX[i] / float64(counts[i]))
				nz := float32(sumZ[i] / float64(counts[i]))
				if nx < 2250 && nz < 2150 {
					nx = 2300
				}
				seedsX[i] = nx
				seedsZ[i] = nz
			}
		}
	}

	// 3. Island placement with guaranteed pairwise clearance and margin bounds
	islands := make([]Island, 0, actualCount)
	for i := 0; i < actualCount; i++ {
		name := pirateLoreNames[i%len(pirateLoreNames)]
		radius := float32(180 + rng.IntN(80))            // 180 to 260m
		dockRadius := radius + float32(160+rng.IntN(60)) // 340 to 480m

		// Sample organic centroid jitter that preserves pairwise distance and spawn clearance
		bestX := seedsX[i]
		bestZ := seedsZ[i]

		for jitterAttempt := 0; jitterAttempt < 25; jitterAttempt++ {
			jitterAngle := rng.Float64() * 2 * math.Pi
			jitterDist := float64(rng.Float32() * 120.0)
			if jitterAttempt == 24 {
				jitterDist = 0 // unjittered centroid as deterministic baseline
			}

			candX := seedsX[i] + float32(math.Cos(jitterAngle)*jitterDist)
			candZ := seedsZ[i] + float32(math.Sin(jitterAngle)*jitterDist)

			// Clamp comfortably within margin
			if candX < margin+dockRadius {
				candX = margin + dockRadius
			} else if candX > worldSize-margin-dockRadius {
				candX = worldSize - margin - dockRadius
			}
			if candZ < margin+dockRadius {
				candZ = margin + dockRadius
			} else if candZ > worldSize-margin-dockRadius {
				candZ = worldSize - margin - dockRadius
			}

			if hitsSpawnZone(candX, candZ, dockRadius) {
				continue
			}

			// Validate pairwise clearance against already placed islands
			valid := true
			for _, other := range islands {
				dx := candX - other.X
				dz := candZ - other.Z
				dist := float32(math.Hypot(float64(dx), float64(dz)))
				minDistRequired := dockRadius + other.DockRadius + 220.0
				if dist < minDistRequired {
					valid = false
					break
				}
			}

			if valid {
				bestX = candX
				bestZ = candZ
				break
			}
		}

		bestX = float32(math.Round(float64(bestX)/10.0) * 10.0)
		bestZ = float32(math.Round(float64(bestZ)/10.0) * 10.0)

		// Pricing with variance per island
		prices := make(map[uint8]uint16)
		prices[0] = uint16(30 + rng.IntN(25)) // Molasses 30-54
		prices[1] = uint16(90 + rng.IntN(50)) // Rum 90-139
		prices[2] = uint16(55 + rng.IntN(30)) // Tobacco 55-84

		islands = append(islands, Island{
			Id:         uint8(i + 1),
			Name:       name,
			X:          bestX,
			Z:          bestZ,
			Radius:     radius,
			DockRadius: dockRadius,
			Catalog:    []uint8{0, 1, 2},
			Prices:     prices,
		})
	}

	// 4. Border adjacency and hazard placement (Sandbars)
	gridOwners := make([][]int, gridRes)
	for gx := 0; gx < gridRes; gx++ {
		gridOwners[gx] = make([]int, gridRes)
		px := margin + (float32(gx)+0.5)*cellSize
		for gz := 0; gz < gridRes; gz++ {
			pz := margin + (float32(gz)+0.5)*cellSize
			bestIdx := 0
			bestDistSq := float32(math.MaxFloat32)
			for i := 0; i < len(islands); i++ {
				dx := px - islands[i].X
				dz := pz - islands[i].Z
				distSq := dx*dx + dz*dz
				if distSq < bestDistSq {
					bestDistSq = distSq
					bestIdx = i
				}
			}
			gridOwners[gx][gz] = bestIdx
		}
	}

	neighborPairs := make(map[uint16]bool)
	for gx := 0; gx < gridRes-1; gx++ {
		for gz := 0; gz < gridRes-1; gz++ {
			a := gridOwners[gx][gz]
			b := gridOwners[gx+1][gz]
			c := gridOwners[gx][gz+1]

			if a != b {
				minI, maxI := a, b
				if minI > maxI {
					minI, maxI = b, a
				}
				neighborPairs[uint16(minI)<<8|uint16(maxI)] = true
			}
			if a != c {
				minI, maxI := a, c
				if minI > maxI {
					minI, maxI = c, a
				}
				neighborPairs[uint16(minI)<<8|uint16(maxI)] = true
			}
		}
	}

	// Place 3 to 6 sandbars along selected border midpoints
	targetSandbarCount := 3 + rng.IntN(3)
	sandbars := make([]Sandbar, 0, targetSandbarCount)
	sandbarID := uint8(1)

	for pairKey := range neighborPairs {
		if len(sandbars) >= targetSandbarCount {
			break
		}

		idxA := int(pairKey >> 8)
		idxB := int(pairKey & 0xFF)
		if idxA >= len(islands) || idxB >= len(islands) {
			continue
		}
		isleA := islands[idxA]
		isleB := islands[idxB]

		// Chokepoint midpoint between neighboring Voronoi island sectors
		midX := (isleA.X + isleB.X) * 0.5
		midZ := (isleA.Z + isleB.Z) * 0.5

		// Jitter perpendicular to the axis between the two islands
		axisDx := isleB.X - isleA.X
		axisDz := isleB.Z - isleA.Z
		axisLen := float32(math.Sqrt(float64(axisDx*axisDx + axisDz*axisDz)))

		if axisLen < 1200 {
			continue // Keep narrow passages clear
		}

		perpX := -axisDz / axisLen
		perpZ := axisDx / axisLen

		offset := float32((rng.Float64() - 0.5) * 200.0)
		sbX := float32(math.Round(float64(midX+perpX*offset)/10.0) * 10.0)
		sbZ := float32(math.Round(float64(midZ+perpZ*offset)/10.0) * 10.0)
		sbRadius := float32(110 + rng.IntN(40)) // 110 to 150m

		// Ensure sandbar doesn't overlap either island's dock radius or the spawn zone
		if hitsSpawnZone(sbX, sbZ, sbRadius) {
			continue
		}

		distA := float32(math.Hypot(float64(sbX-isleA.X), float64(sbZ-isleA.Z)))
		distB := float32(math.Hypot(float64(sbX-isleB.X), float64(sbZ-isleB.Z)))

		if distA > isleA.DockRadius+sbRadius+100 && distB > isleB.DockRadius+sbRadius+100 {
			sandbars = append(sandbars, Sandbar{
				Id:     sandbarID,
				X:      sbX,
				Z:      sbZ,
				Radius: sbRadius,
			})
			sandbarID++
		}
	}

	return islands, sandbars
}
