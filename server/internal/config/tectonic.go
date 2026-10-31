package config

import (
	"math"
	"math/rand/v2"
)

// Point2D represents a 2D coordinate on the horizontal ocean surface.
type Point2D struct {
	X float32
	Z float32
}

// evalBezier evaluates a cubic Bézier curve at parameter t in [0, 1]
// and returns the curve position B(t) and normalized perpendicular unit vector.
func evalBezier(p0, p1, p2, p3 Point2D, t float32) (Point2D, Point2D) {
	u := float32(1.0) - t
	tt := t * t
	uu := u * u
	uuu := uu * u
	ttt := tt * t

	// B(t) = (1-t)^3*P0 + 3(1-t)^2*t*P1 + 3(1-t)*t^2*P2 + t^3*P3
	x := uuu*p0.X + 3*uu*t*p1.X + 3*u*tt*p2.X + ttt*p3.X
	z := uuu*p0.Z + 3*uu*t*p1.Z + 3*u*tt*p2.Z + ttt*p3.Z

	// Derivative B'(t)
	dx := 3*uu*(p1.X-p0.X) + 6*u*t*(p2.X-p1.X) + 3*tt*(p3.X-p2.X)
	dz := 3*uu*(p1.Z-p0.Z) + 6*u*t*(p2.Z-p1.Z) + 3*tt*(p3.Z-p2.Z)

	length := float32(math.Hypot(float64(dx), float64(dz)))
	var perp Point2D
	if length > 0.0001 {
		perp = Point2D{X: -dz / length, Z: dx / length}
	} else {
		perp = Point2D{X: 0, Z: 1}
	}

	return Point2D{X: x, Z: z}, perp
}

// GenerateTectonicArchipelago generates a natural island chain archipelago based on
// curved oceanic tectonic arcs, replacing Voronoi cellular partitioning:
// 1. Grand Outer Arc: 4 islands along a primary oceanic ridge curve.
// 2. Inner Crescent: 2 islands along a secondary tighter curve framing central waters.
// 3. Lone Deep-Sea Outpost: 1 isolated pirate haven island situated alone in the deep-water gulf.
// 4. Submerged Ridge Saddles: 3-5 shallow sandbars at arc midpoints between islands.
func GenerateTectonicArchipelago(rng *rand.Rand, worldSize float32, margin float32) ([]Island, []Sandbar) {
	usableSize := worldSize - 2*margin

	// 1. Arc Archetype selection with procedural variations per seed
	archetype := rng.IntN(3)
	var outerP0, outerP1, outerP2, outerP3 Point2D
	var innerP0, innerP1, innerP2, innerP3 Point2D

	randOffset := func(span float32) float32 {
		return float32(rng.Float64()) * span
	}

	switch archetype {
	case 0:
		// Antilles Outer Rim (Sweeping Northwest -> North -> East -> Southeast)
		outerP0 = Point2D{X: margin + 1400 + randOffset(600), Z: worldSize - margin - 1200 + randOffset(400)}
		outerP1 = Point2D{X: margin + 3400 + randOffset(800), Z: worldSize - margin - 400 + randOffset(300)}
		outerP2 = Point2D{X: worldSize - margin - 800 + randOffset(400), Z: margin + 4600 + randOffset(800)}
		outerP3 = Point2D{X: worldSize - margin - 1200 + randOffset(600), Z: margin + 1400 + randOffset(600)}

		// Inner Crescent framing central waters
		innerP0 = Point2D{X: margin + 2800 + randOffset(500), Z: margin + 4800 + randOffset(500)}
		innerP1 = Point2D{X: margin + 4200 + randOffset(600), Z: margin + 4400 + randOffset(500)}
		innerP2 = Point2D{X: margin + 4800 + randOffset(500), Z: margin + 3400 + randOffset(500)}
		innerP3 = Point2D{X: margin + 5000 + randOffset(500), Z: margin + 2400 + randOffset(500)}

	case 1:
		// Diagonal Ridge Crescent (Northwest -> Central Saddle -> East)
		outerP0 = Point2D{X: margin + 1200 + randOffset(600), Z: worldSize - margin - 800 + randOffset(400)}
		outerP1 = Point2D{X: margin + 3800 + randOffset(600), Z: worldSize - margin - 2200 + randOffset(600)}
		outerP2 = Point2D{X: margin + 5400 + randOffset(600), Z: worldSize - margin - 800 + randOffset(500)}
		outerP3 = Point2D{X: worldSize - margin - 600 + randOffset(400), Z: margin + 3200 + randOffset(800)}

		innerP0 = Point2D{X: margin + 3200 + randOffset(500), Z: margin + 3200 + randOffset(500)}
		innerP1 = Point2D{X: margin + 4400 + randOffset(500), Z: margin + 2400 + randOffset(500)}
		innerP2 = Point2D{X: margin + 5200 + randOffset(500), Z: margin + 1800 + randOffset(500)}
		innerP3 = Point2D{X: margin + 6000 + randOffset(500), Z: margin + 1400 + randOffset(500)}

	default:
		// Horseshoe Bay Arc (North -> West -> South)
		outerP0 = Point2D{X: worldSize - margin - 1200 + randOffset(600), Z: worldSize - margin - 1000 + randOffset(400)}
		outerP1 = Point2D{X: margin + 3600 + randOffset(600), Z: worldSize - margin - 400 + randOffset(300)}
		outerP2 = Point2D{X: margin + 1800 + randOffset(500), Z: margin + 4200 + randOffset(600)}
		outerP3 = Point2D{X: margin + 3600 + randOffset(600), Z: margin + 1600 + randOffset(600)}

		innerP0 = Point2D{X: margin + 4200 + randOffset(500), Z: margin + 4600 + randOffset(500)}
		innerP1 = Point2D{X: margin + 5200 + randOffset(500), Z: margin + 3800 + randOffset(500)}
		innerP2 = Point2D{X: margin + 5600 + randOffset(500), Z: margin + 3000 + randOffset(500)}
		innerP3 = Point2D{X: margin + 5800 + randOffset(500), Z: margin + 2200 + randOffset(500)}
	}

	namesPool := GetIslandNames()
	nameIndices := rng.Perm(len(namesPool))
	commodities := GetCommodities()

	islands := make([]Island, 0, 7)

	createIsland := func(candX, candZ float32, minClearance float32) (Island, bool) {
		radius := float32(180 + rng.IntN(80))            // 180 to 260m
		dockRadius := radius + float32(160+rng.IntN(60)) // 340 to 480m

		// Bounds check
		if candX < margin+dockRadius || candX > worldSize-margin-dockRadius ||
			candZ < margin+dockRadius || candZ > worldSize-margin-dockRadius {
			return Island{}, false
		}

		if hitsSpawnZone(candX, candZ, dockRadius) {
			return Island{}, false
		}

		// Keep major islands outside the South-West starter nursery zone
		if candX < 2250 && candZ < 2150 {
			return Island{}, false
		}

		// Pairwise clearance check against already placed islands
		for _, other := range islands {
			dx := candX - other.X
			dz := candZ - other.Z
			dist := float32(math.Hypot(float64(dx), float64(dz)))
			requiredDist := dockRadius + other.DockRadius + minClearance
			if dist < requiredDist {
				return Island{}, false
			}
		}

		bestX := float32(math.Round(float64(candX)/10.0) * 10.0)
		bestZ := float32(math.Round(float64(candZ)/10.0) * 10.0)

		islandID := uint8(len(islands) + 1)
		name := namesPool[nameIndices[len(islands)%len(namesPool)]]

		return Island{
			Id:         islandID,
			Name:       name,
			X:          bestX,
			Z:          bestZ,
			Radius:     radius,
			DockRadius: dockRadius,
		}, true
	}

	// 2. Generate Outer Arc Islands (4 islands along the grand spline)
	outerTValues := []float32{
		0.12 + float32(rng.Float64())*0.08, // ~0.12 - 0.20
		0.34 + float32(rng.Float64())*0.10, // ~0.34 - 0.44
		0.58 + float32(rng.Float64())*0.10, // ~0.58 - 0.68
		0.82 + float32(rng.Float64())*0.08, // ~0.82 - 0.90
	}

	var placedOuterT []float32
	for _, t := range outerTValues {
		pt, perp := evalBezier(outerP0, outerP1, outerP2, outerP3, t)
		placed := false
		for attempt := 0; attempt < 25; attempt++ {
			// Perpendicular organic lateral jitter up to 300m
			latOffset := float32((rng.Float64() - 0.5) * 600.0)
			if attempt == 24 {
				latOffset = 0 // exact spline fallback
			}
			candX := pt.X + perp.X*latOffset
			candZ := pt.Z + perp.Z*latOffset

			isle, ok := createIsland(candX, candZ, 220.0)
			if ok {
				islands = append(islands, isle)
				placedOuterT = append(placedOuterT, t)
				placed = true
				break
			}
		}
		if !placed {
			// Center fallback along arc with guaranteed trade corridor clearance
			candX := pt.X
			candZ := pt.Z
			isle, ok := createIsland(candX, candZ, 220.0)
			if ok {
				islands = append(islands, isle)
				placedOuterT = append(placedOuterT, t)
			}
		}
	}

	// 3. Generate Inner Crescent Islands (2 islands along secondary spline)
	innerTValues := []float32{
		0.25 + float32(rng.Float64())*0.15, // ~0.25 - 0.40
		0.65 + float32(rng.Float64())*0.15, // ~0.65 - 0.80
	}

	var placedInnerT []float32
	for _, t := range innerTValues {
		pt, perp := evalBezier(innerP0, innerP1, innerP2, innerP3, t)
		for attempt := 0; attempt < 25; attempt++ {
			latOffset := float32((rng.Float64() - 0.5) * 400.0)
			if attempt == 24 {
				latOffset = 0
			}
			candX := pt.X + perp.X*latOffset
			candZ := pt.Z + perp.Z*latOffset

			isle, ok := createIsland(candX, candZ, 220.0)
			if ok {
				islands = append(islands, isle)
				placedInnerT = append(placedInnerT, t)
				break
			}
		}
	}

	// 4. Generate Lone Deep-Sea Outpost (1 island alone in the deep-water gulf)
	for attempt := 0; attempt < 200 && len(islands) < 7; attempt++ {
		// Sample in the central-west open gulf region
		candX := margin + 1800 + float32(rng.Float64())*(usableSize*0.60)
		candZ := margin + 1800 + float32(rng.Float64())*(usableSize*0.60)

		isle, ok := createIsland(candX, candZ, 260.0) // spacious clearance from other islands
		if ok {
			islands = append(islands, isle)
			break
		}
	}

	// 5. Open-water filler guarantee: if any constraints left fewer than 7 islands, sample open water with strict clearance
	for attempts := 0; attempts < 1000 && len(islands) < 7; attempts++ {
		candX := margin + 400 + float32(rng.Float64())*(usableSize-800)
		candZ := margin + 400 + float32(rng.Float64())*(usableSize-800)
		isle, ok := createIsland(candX, candZ, 220.0)
		if ok {
			islands = append(islands, isle)
		}
	}

	// 6. Generate Submerged Ridge Saddles (3 to 5 Sandbars along the arc spines)
	// Sandbars form at saddle midpoints between adjacent islands on the Outer and Inner arcs.
	targetSandbars := 3 + rng.IntN(3) // 3 to 5 sandbars
	sandbars := make([]Sandbar, 0, targetSandbars)
	sandbarID := uint8(1)

	// Collect candidate saddle parameters along the Outer Arc
	type saddleCandidate struct {
		p0, p1, p2, p3 Point2D
		tMid           float32
	}
	var saddles []saddleCandidate

	for i := 0; i < len(placedOuterT)-1; i++ {
		tMid := (placedOuterT[i] + placedOuterT[i+1]) * 0.5
		saddles = append(saddles, saddleCandidate{
			p0: outerP0, p1: outerP1, p2: outerP2, p3: outerP3,
			tMid: tMid,
		})
	}
	for i := 0; i < len(placedInnerT)-1; i++ {
		tMid := (placedInnerT[i] + placedInnerT[i+1]) * 0.5
		saddles = append(saddles, saddleCandidate{
			p0: innerP0, p1: innerP1, p2: innerP2, p3: innerP3,
			tMid: tMid,
		})
	}

	// Shuffle candidate saddles
	rng.Shuffle(len(saddles), func(i, j int) {
		saddles[i], saddles[j] = saddles[j], saddles[i]
	})

	for _, saddle := range saddles {
		if len(sandbars) >= targetSandbars {
			break
		}

		pt, perp := evalBezier(saddle.p0, saddle.p1, saddle.p2, saddle.p3, saddle.tMid)
		latOffset := float32((rng.Float64() - 0.5) * 160.0)
		sbX := float32(math.Round(float64(pt.X+perp.X*latOffset)/10.0) * 10.0)
		sbZ := float32(math.Round(float64(pt.Z+perp.Z*latOffset)/10.0) * 10.0)
		sbRadius := float32(100 + rng.IntN(35)) // 100 to 135m

		if hitsSpawnZone(sbX, sbZ, sbRadius) {
			continue
		}

		if sbX < margin+sbRadius || sbX > worldSize-margin-sbRadius ||
			sbZ < margin+sbRadius || sbZ > worldSize-margin-sbRadius {
			continue
		}

		// Ensure sandbar doesn't overlap any island dock ring or hard collision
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

		// Ensure clearance from other sandbars
		clearOfSandbars := true
		for _, existing := range sandbars {
			d := float32(math.Hypot(float64(sbX-existing.X), float64(sbZ-existing.Z)))
			if d < existing.Radius+sbRadius+120.0 {
				clearOfSandbars = false
				break
			}
		}
		if !clearOfSandbars {
			continue
		}

		// Spine orientation along the tectonic arc tangent
		straitAngle := float32(math.Atan2(float64(-perp.X), float64(perp.Z)))
		isCape := sbX < margin*2.5 || sbX > worldSize-margin*2.5 || sbZ < margin*2.5 || sbZ > worldSize-margin*2.5

		var arch SandbarArchetype
		if isCape {
			arch = ArchetypeHook
		} else if saddle.tMid > 0.35 && saddle.tMid < 0.65 {
			arch = ArchetypeCrescent // curving along arc center
		} else if sandbarID%2 == 0 {
			arch = ArchetypeSRidge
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

	// Dynamic catalog and per-island commodity pricing:
	// 1. Partition all commodities across the islands as primary exports.
	//    This guarantees 100% commodity coverage across the archipelago (satisfying validation).
	// 2. Select 3 to 5 imports per island from other islands' exports.
	//    This gives each island 5 to 10 distinct goods with authentic trade specialization
	//    (exports at ~0.65-0.85x discount, imports at ~1.25-1.55x premium).
	if len(islands) > 0 && len(commodities) > 0 {
		commIndices := make([]int, len(commodities))
		for i := range commIndices {
			commIndices[i] = i
		}
		rng.Shuffle(len(commIndices), func(i, j int) {
			commIndices[i], commIndices[j] = commIndices[j], commIndices[i]
		})

		islandExports := make([][]uint8, len(islands))
		exportIdx := 0
		for i := range islands {
			remComm := len(commodities) - exportIdx
			remIslands := len(islands) - i
			numExports := remComm / remIslands
			for k := 0; k < numExports && exportIdx < len(commodities); k++ {
				c := commodities[commIndices[exportIdx]]
				islandExports[i] = append(islandExports[i], c.Id)
				exportIdx++
			}
		}
		for exportIdx < len(commodities) {
			islandExports[exportIdx%len(islands)] = append(islandExports[exportIdx%len(islands)], commodities[commIndices[exportIdx]].Id)
			exportIdx++
		}

		for i := range islands {
			prices := make(map[uint8]uint16)
			catalog := make([]uint8, 0, 10)

			// Producer exports (cheap: 0.65x - 0.85x base price)
			for _, cId := range islandExports[i] {
				c := commodities[cId]
				factor := 0.65 + rng.Float64()*0.20
				islePrice := uint16(math.Max(10, math.Round(float64(c.DefaultPrice)*factor)))
				prices[cId] = islePrice
				catalog = append(catalog, cId)
			}

			// Consumer imports (expensive: 1.25x - 1.55x base price)
			var otherGoods []uint8
			for j, exports := range islandExports {
				if j != i {
					otherGoods = append(otherGoods, exports...)
				}
			}
			rng.Shuffle(len(otherGoods), func(a, b int) {
				otherGoods[a], otherGoods[b] = otherGoods[b], otherGoods[a]
			})

			// 3 to 5 imports per island
			targetImports := 3 + rng.IntN(3)
			for _, cId := range otherGoods {
				if len(catalog) >= len(islandExports[i])+targetImports || len(catalog) >= 10 {
					break
				}
				if _, exists := prices[cId]; !exists {
					c := commodities[cId]
					factor := 1.25 + rng.Float64()*0.30
					islePrice := uint16(math.Max(10, math.Round(float64(c.DefaultPrice)*factor)))
					prices[cId] = islePrice
					catalog = append(catalog, cId)
				}
			}

			islands[i].Catalog = catalog
			islands[i].Prices = prices
		}
	}

	return islands, sandbars
}
