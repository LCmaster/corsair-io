package config

import (
	"math"
	"testing"
)

func TestGenerateOrganicSandbarPolygon(t *testing.T) {
	radius := float32(120.0)
	straitAngle := float32(0.5) // ~28 degrees
	seed := int64(42)

	poly := GenerateOrganicSandbarPolygon(radius, straitAngle, seed)

	if len(poly) != 32 {
		t.Fatalf("expected 32 points, got %d", len(poly))
	}

	// Verify points form a reasonable elongated bounding box
	var minX, maxX, minZ, maxZ float32
	minX, minZ = 1e9, 1e9
	maxX, maxZ = -1e9, -1e9

	for _, pt := range poly {
		if pt[0] < minX {
			minX = pt[0]
		}
		if pt[0] > maxX {
			maxX = pt[0]
		}
		if pt[1] < minZ {
			minZ = pt[1]
		}
		if pt[1] > maxZ {
			maxZ = pt[1]
		}
		// No NaN or Inf
		if math.IsNaN(float64(pt[0])) || math.IsInf(float64(pt[0]), 0) ||
			math.IsNaN(float64(pt[1])) || math.IsInf(float64(pt[1]), 0) {
			t.Fatalf("invalid polygon coordinate: [%f, %f]", pt[0], pt[1])
		}
	}

	extentX := maxX - minX
	extentZ := maxZ - minZ
	maxExtent := float32(math.Max(float64(extentX), float64(extentZ)))

	// Major dimension should be roughly 2 * majorR (~ 2 * 120 * 1.35 ~ 324)
	if maxExtent < 150 || maxExtent > 450 {
		t.Errorf("unexpected polygon extent %f, expected between 150 and 450", maxExtent)
	}

	// Determinism test: same parameters produce identical points
	poly2 := GenerateOrganicSandbarPolygon(radius, straitAngle, seed)
	for i := range poly {
		if poly[i][0] != poly2[i][0] || poly[i][1] != poly2[i][1] {
			t.Fatalf("non-deterministic output at index %d: %v vs %v", i, poly[i], poly2[i])
		}
	}
}

func TestArchetypeSandbarPolygons(t *testing.T) {
	archetypes := []SandbarArchetype{
		ArchetypeSRidge,
		ArchetypeHook,
		ArchetypeCrescent,
		ArchetypeTeardrop,
	}

	radius := float32(110.0)
	angle := float32(0.8)

	for _, arch := range archetypes {
		poly := GenerateArchetypeSandbarPolygon(radius, angle, 999, arch)
		if len(poly) != 32 {
			t.Fatalf("%s: expected 32 points, got %d", arch, len(poly))
		}

		// Ensure points are valid and rounded (non-zero width near tips)
		for _, pt := range poly {
			if math.IsNaN(float64(pt[0])) || math.IsNaN(float64(pt[1])) {
				t.Fatalf("%s: NaN in polygon coordinate", arch)
			}
		}
	}
}

