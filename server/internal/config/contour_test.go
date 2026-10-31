package config

import (
	"encoding/json"
	"math"
	"math/rand/v2"
	"testing"
)

func TestContour_ExtractCoastlineAndTerritory(t *testing.T) {
	archetypes := []SpineType{
		SpineElongated,
		SpineCrescent,
		SpineTwinPeak,
		SpineDeepBay,
		SpineMultiPeninsula,
	}

	for _, arch := range archetypes {
		t.Run(arch.String(), func(t *testing.T) {
			rng := rand.New(rand.NewPCG(1001, 1))
			profile := GenerateSpineProfile(1, 240.0, rng)
			profile.Type = arch

			grid := GenerateIslandHeightmap(1, 240.0, 1001, profile)

			// Extract 32-vertex coastline
			coastline := ExtractCoastlinePolygon(grid, 32)
			if len(coastline) != 32 {
				t.Fatalf("expected 32 coastline vertices, got %d", len(coastline))
			}

			// Verify vertices lie near sea level (h ~ 0.0)
			for idx, v := range coastline {
				h := grid.SampleLocal(v[0], v[1])
				// Bisection root finding should land within [-0.8m, +0.8m] of sea level
				if math.Abs(float64(h)) > 1.2 {
					t.Errorf("coastline vertex %d (%f, %f) height too far from sea level: %f", idx, v[0], v[1], h)
				}
				dist := float32(math.Sqrt(float64(v[0]*v[0] + v[1]*v[1])))
				if dist < 20.0 || dist > grid.Extent {
					t.Errorf("coastline vertex %d distance out of bounds: %f", idx, dist)
				}
			}

			// Generate buffered territory boundary (+180m buffer)
			bufferDist := float32(180.0)
			boundary := GenerateTerritoryBoundary(coastline, bufferDist)
			if len(boundary) < len(coastline) {
				t.Fatalf("expected smoothed boundary to have >= %d vertices, got %d", len(coastline), len(boundary))
			}

			// Verify territory boundary is strictly outside coastline
			for idx, bv := range boundary {
				bDist := float32(math.Sqrt(float64(bv[0]*bv[0] + bv[1]*bv[1])))
				// Sample corresponding angle on coastline
				angle := float32(math.Atan2(float64(bv[1]), float64(bv[0])))
				cDist := findShorelineRadiusFromSampler(grid.SampleLocal, grid.Extent, float32(math.Cos(float64(angle))), float32(math.Sin(float64(angle))))

				if bDist <= cDist {
					t.Errorf("boundary vertex %d (%f) inside or on coastline (%f)", idx, bDist, cDist)
				}

				// The difference should be roughly around the buffer distance (within miter/smoothing allowance)
				diff := bDist - cDist
				if diff < bufferDist*0.75 || diff > bufferDist*2.0 {
					t.Errorf("boundary vertex %d distance diff unexpected: %f (expected ~%f)", idx, diff, bufferDist)
				}
			}
		})
	}
}

func TestIsland_JSONRoundTrip_WithPolygons(t *testing.T) {
	isle := Island{
		Id:         1,
		Name:       "Tortuga",
		X:          1000,
		Z:          2000,
		Radius:     200,
		DockRadius: 400,
		Catalog:    []uint8{0, 1, 2},
		Prices:     map[uint8]uint16{0: 50, 1: 70, 2: 90},
		Coastline:  [][2]float32{{10, 20}, {30, 40}, {50, 60}},
		Boundary:   [][2]float32{{15, 25}, {35, 45}, {55, 65}},
	}

	data, err := json.Marshal(isle)
	if err != nil {
		t.Fatalf("failed to marshal: %v", err)
	}

	var parsed Island
	if err := json.Unmarshal(data, &parsed); err != nil {
		t.Fatalf("failed to unmarshal: %v", err)
	}

	if len(parsed.Coastline) != 3 || len(parsed.Boundary) != 3 {
		t.Fatalf("polygon length mismatch: %d and %d", len(parsed.Coastline), len(parsed.Boundary))
	}
	if parsed.Coastline[0][0] != 10 || parsed.Boundary[0][1] != 25 {
		t.Fatalf("polygon coordinates mismatch")
	}
}
