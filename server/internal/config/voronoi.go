package config

import (
	"math"
	"math/rand/v2"
)

// GenerateVoronoiSectors partitions the world ocean [margin, worldSize-margin]
// into 14 to 16 regional Voronoi sectors, selectively placing a predetermined
// number of islands (6 to 7) within chosen sectors with organic intra-cell offsets,
// leaving the remaining cells as pure deep open sea, and placing tactical sandbars
// strictly along straits / chokepoints between neighboring islands.
func GenerateVoronoiSectors(rng *rand.Rand, worldSize float32, margin float32) ([]Island, []Sandbar) {
	usableSize := worldSize - 2*margin
	sectorCount := 14 + rng.IntN(3) // 14 to 16 total sectors (archipelago + empty cells)

	// 1. Initial stratified seed placement across the ocean domain
	minSeedDist := float32(1100.0)
	seedsX := make([]float32, 0, sectorCount)
	seedsZ := make([]float32, 0, sectorCount)

	for attempts := 0; attempts < 1500 && len(seedsX) < sectorCount; attempts++ {
		candX := margin + 200 + float32(rng.Float64())*(usableSize-400)
		candZ := margin + 200 + float32(rng.Float64())*(usableSize-400)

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

	// Fallback fill if rejection sampling didn't reach target sector count
	for len(seedsX) < sectorCount {
		angle := float64(len(seedsX)) * 2 * math.Pi / float64(sectorCount)
		radius := float64(usableSize * 0.35)
		halfWorld := float64(worldSize) * 0.5
		sx := float32(halfWorld + math.Cos(angle)*radius)
		sz := float32(halfWorld + math.Sin(angle)*radius)
		seedsX = append(seedsX, sx)
		seedsZ = append(seedsZ, sz)
	}

	actualCount := len(seedsX)

	// 2. Damped Lloyd's Relaxation (1 gentle pass)
	// Damping factor (50% seed, 50% centroid) prevents rigid hexagonal crystallization,
	// preserving irregular, organic sector shapes and spacing.
	const gridRes = 64
	cellSize := usableSize / float32(gridRes)

	sumX := make([]float64, actualCount)
	sumZ := make([]float64, actualCount)
	counts := make([]int, actualCount)

	for gx := 0; gx < gridRes; gx++ {
		px := margin + (float32(gx)+0.5)*cellSize
		for gz := 0; gz < gridRes; gz++ {
			pz := margin + (float32(gz)+0.5)*cellSize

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
			centroidX := float32(sumX[i] / float64(counts[i]))
			centroidZ := float32(sumZ[i] / float64(counts[i]))
			// Damped interpolation to preserve natural irregularity
			seedsX[i] = 0.50*seedsX[i] + 0.50*centroidX
			seedsZ[i] = 0.50*seedsZ[i] + 0.50*centroidZ
		}
	}

	// 3. Predetermined Island Selection (6 to 7 islands) & Organic Intra-Cell Placement
	// The remaining cells (7 to 10 cells) remain Empty Open-Sea Sectors.
	targetIslandCount := 6 + rng.IntN(2) // predetermined 6 to 7 islands
	namesPool := GetIslandNames()
	nameIndices := rng.Perm(len(namesPool))
	cellPerm := rng.Perm(actualCount)

	islands := make([]Island, 0, targetIslandCount)

	for _, cellIdx := range cellPerm {
		if len(islands) >= targetIslandCount {
			break
		}

		cx := seedsX[cellIdx]
		cz := seedsZ[cellIdx]

		// Keep major islands outside the South-West starter nursery zone
		if cx < 2250 && cz < 2150 {
			continue
		}

		radius := float32(180 + rng.IntN(80))            // 180 to 260m
		dockRadius := radius + float32(160+rng.IntN(60)) // 340 to 480m

		// Sample organic intra-cell jitter so islands do not sit rigidly at cell centers
		bestX := cx
		bestZ := cz
		placed := false

		for jitterAttempt := 0; jitterAttempt < 35; jitterAttempt++ {
			jitterAngle := rng.Float64() * 2 * math.Pi
			jitterDist := float64(rng.Float32() * 280.0) // up to 280m organic displacement
			if jitterAttempt == 34 {
				jitterDist = 0 // unjittered centroid fallback
			}

			candX := cx + float32(math.Cos(jitterAngle)*jitterDist)
			candZ := cz + float32(math.Sin(jitterAngle)*jitterDist)

			// Bounds clamping with dock radius margin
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
				bestX = float32(math.Round(float64(candX)/10.0) * 10.0)
				bestZ = float32(math.Round(float64(candZ)/10.0) * 10.0)
				placed = true
				break
			}
		}

		if !placed {
			continue
		}

		islandID := uint8(len(islands) + 1)
		name := namesPool[nameIndices[len(islands)]]

		// Dynamic catalog and per-island pricing with variance
		commodities := GetCommodities()
		catalog := make([]uint8, len(commodities))
		prices := make(map[uint8]uint16, len(commodities))
		for cIdx, c := range commodities {
			catalog[cIdx] = c.Id
			factor := 0.70 + rng.Float64()*0.60
			islePrice := uint16(math.Max(10, float64(c.DefaultPrice)*factor))
			prices[c.Id] = islePrice
		}

		islands = append(islands, Island{
			Id:         islandID,
			Name:       name,
			X:          bestX,
			Z:          bestZ,
			Radius:     radius,
			DockRadius: dockRadius,
			Catalog:    catalog,
			Prices:     prices,
		})
	}

	// Fallback if domain constraints left fewer than target
	for len(islands) < 6 {
		name := namesPool[nameIndices[len(islands)%len(nameIndices)]]
		radius := float32(180)
		dockRadius := float32(350)
		candX := float32(3500 + len(islands)*600)
		candZ := float32(4000)
		commodities := GetCommodities()
		catalog := make([]uint8, len(commodities))
		prices := make(map[uint8]uint16, len(commodities))
		for cIdx, c := range commodities {
			catalog[cIdx] = c.Id
			prices[c.Id] = c.DefaultPrice
		}
		islands = append(islands, Island{
			Id:         uint8(len(islands) + 1),
			Name:       name,
			X:          candX,
			Z:          candZ,
			Radius:     radius,
			DockRadius: dockRadius,
			Catalog:    catalog,
			Prices:     prices,
		})
	}

	// 4. Strategic Border Hazards (Sandbars strictly on straits / chokepoints between islands)
	// Empty cells remain pure open sea without sandbars.
	targetSandbarCount := 3 + rng.IntN(3) // 3 to 5 sandbars
	sandbars := make([]Sandbar, 0, targetSandbarCount)
	sandbarID := uint8(1)

	// Collect candidate inter-island straits
	type straitCandidate struct {
		isleA Island
		isleB Island
		dist  float32
	}
	var straits []straitCandidate

	for i := 0; i < len(islands); i++ {
		for j := i + 1; j < len(islands); j++ {
			dx := islands[i].X - islands[j].X
			dz := islands[i].Z - islands[j].Z
			dist := float32(math.Hypot(float64(dx), float64(dz)))
			// Straits exist between islands within navigable corridor range
			if dist >= 1200 && dist <= 3400 {
				straits = append(straits, straitCandidate{
					isleA: islands[i],
					isleB: islands[j],
					dist:  dist,
				})
			}
		}
	}

	// Shuffle candidate straits to vary hazard distribution across seeds
	rng.Shuffle(len(straits), func(i, j int) {
		straits[i], straits[j] = straits[j], straits[i]
	})

	for _, strait := range straits {
		if len(sandbars) >= targetSandbarCount {
			break
		}

		isleA := strait.isleA
		isleB := strait.isleB

		// Strait midpoint between the two islands
		midX := (isleA.X + isleB.X) * 0.5
		midZ := (isleA.Z + isleB.Z) * 0.5

		// Perpendicular axis unit vector to create a split navigation channel
		axisDx := isleB.X - isleA.X
		axisDz := isleB.Z - isleA.Z
		axisLen := strait.dist

		perpX := -axisDz / axisLen
		perpZ := axisDx / axisLen

		offset := float32((rng.Float64() - 0.5) * 220.0)
		sbX := float32(math.Round(float64(midX+perpX*offset)/10.0) * 10.0)
		sbZ := float32(math.Round(float64(midZ+perpZ*offset)/10.0) * 10.0)
		sbRadius := float32(100 + rng.IntN(35)) // 100 to 135m

		if hitsSpawnZone(sbX, sbZ, sbRadius) {
			continue
		}

		// Verify bounds
		if sbX < margin+sbRadius || sbX > worldSize-margin-sbRadius ||
			sbZ < margin+sbRadius || sbZ > worldSize-margin-sbRadius {
			continue
		}

		// Verify clearance from all islands' dock rings
		clearOfIslands := true
		for _, isle := range islands {
			d := float32(math.Hypot(float64(sbX-isle.X), float64(sbZ-isle.Z)))
			if d < isle.DockRadius+sbRadius+100.0 {
				clearOfIslands = false
				break
			}
		}
		if !clearOfIslands {
			continue
		}

		// Verify clearance from already placed sandbars
		clearOfSandbars := true
		for _, existing := range sandbars {
			d := float32(math.Hypot(float64(sbX-existing.X), float64(sbZ-existing.Z)))
			if d < existing.Radius+sbRadius+150.0 {
				clearOfSandbars = false
				break
			}
		}
		if !clearOfSandbars {
			continue
		}

		sandbars = append(sandbars, Sandbar{
			Id:     sandbarID,
			X:      sbX,
			Z:      sbZ,
			Radius: sbRadius,
		})
		sandbarID++
	}

	return islands, sandbars
}
