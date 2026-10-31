package config

import (
	"bytes"
	"image/png"
	"math/rand/v2"
	"testing"
)

func TestHeightmap_Determinism(t *testing.T) {
	rng1 := rand.New(rand.NewPCG(12345, 1))
	profile1 := GenerateSpineProfile(1, 250.0, rng1)
	grid1 := GenerateIslandHeightmap(1, 250.0, 12345, profile1)

	rng2 := rand.New(rand.NewPCG(12345, 1))
	profile2 := GenerateSpineProfile(1, 250.0, rng2)
	grid2 := GenerateIslandHeightmap(1, 250.0, 12345, profile2)

	if len(grid1.Elevations) != len(grid2.Elevations) {
		t.Fatalf("length mismatch: %d vs %d", len(grid1.Elevations), len(grid2.Elevations))
	}

	for i := range grid1.Elevations {
		if grid1.Elevations[i] != grid2.Elevations[i] {
			t.Fatalf("mismatch at index %d: %f vs %f", i, grid1.Elevations[i], grid2.Elevations[i])
		}
	}
}

func TestHeightmap_SpineArchetypes(t *testing.T) {
	archetypes := []SpineType{
		SpineElongated,
		SpineCrescent,
		SpineTwinPeak,
		SpineDeepBay,
		SpineMultiPeninsula,
	}

	for _, arch := range archetypes {
		t.Run(arch.String(), func(t *testing.T) {
			rng := rand.New(rand.NewPCG(999, 1))
			profile := GenerateSpineProfile(2, 220.0, rng)
			profile.Type = arch

			grid := GenerateIslandHeightmap(2, 220.0, 999, profile)

			if grid.Resolution != HeightmapResolution {
				t.Errorf("expected resolution %d, got %d", HeightmapResolution, grid.Resolution)
			}
			if len(grid.Elevations) != HeightmapResolution*HeightmapResolution {
				t.Errorf("expected %d elevation cells, got %d", HeightmapResolution*HeightmapResolution, len(grid.Elevations))
			}

			// Must contain ocean shelf (< 0)
			if grid.MinH >= 0 {
				t.Errorf("expected negative minimum ocean elevation, got %f", grid.MinH)
			}
			// Must contain elevated terrain summit (> 10m)
			if grid.MaxH <= 10.0 {
				t.Errorf("expected elevated terrain peak > 10m, got %f", grid.MaxH)
			}

			// Verify presence of land and water cells
			landCount := 0
			waterCount := 0
			for _, h := range grid.Elevations {
				if h >= 0 {
					landCount++
				} else {
					waterCount++
				}
			}

			if landCount == 0 {
				t.Errorf("spine %s produced 0 land cells", arch)
			}
			if waterCount == 0 {
				t.Errorf("spine %s produced 0 ocean cells", arch)
			}
		})
	}
}

func TestHeightmap_SampleLocalBilinear(t *testing.T) {
	rng := rand.New(rand.NewPCG(42, 1))
	profile := GenerateSpineProfile(3, 200.0, rng)
	grid := GenerateIslandHeightmap(3, 200.0, 42, profile)

	// Sample center
	centerH := grid.SampleLocal(0, 0)
	if centerH <= 0 {
		t.Errorf("expected positive island center elevation, got %f", centerH)
	}

	// Sample far outside extent: should return MinOceanElevation
	farH := grid.SampleLocal(grid.Extent*3.0, 0)
	if farH != MinOceanElevation {
		t.Errorf("expected MinOceanElevation outside extent, got %f", farH)
	}
}

func TestHeightmap_BinaryExports(t *testing.T) {
	rng := rand.New(rand.NewPCG(777, 1))
	profile := GenerateSpineProfile(4, 260.0, rng)
	grid := GenerateIslandHeightmap(4, 260.0, 777, profile)

	// Test RawFloat32
	raw := grid.ToRawFloat32()
	expectedBytes := HeightmapResolution * HeightmapResolution * 4
	if len(raw) != expectedBytes {
		t.Errorf("expected %d raw bytes, got %d", expectedBytes, len(raw))
	}

	// Test PNG16
	pngBytes, err := grid.ToPNG16()
	if err != nil {
		t.Fatalf("failed to encode 16-bit PNG: %v", err)
	}
	if len(pngBytes) == 0 {
		t.Fatalf("empty PNG byte stream")
	}

	// Validate PNG decodability
	img, err := png.Decode(bytes.NewReader(pngBytes))
	if err != nil {
		t.Fatalf("decoded PNG failed: %v", err)
	}
	bounds := img.Bounds()
	if bounds.Dx() != HeightmapResolution || bounds.Dy() != HeightmapResolution {
		t.Errorf("expected %dx%d PNG, got %dx%d", HeightmapResolution, HeightmapResolution, bounds.Dx(), bounds.Dy())
	}
}
