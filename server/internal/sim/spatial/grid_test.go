package spatial_test

import (
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/sim/spatial"
)

func TestSpatialGrid_InsertUpdateQuery(t *testing.T) {
	grid := spatial.NewSpatialGrid(100) // cell size 100

	// Entity 1 at (50, 50)
	grid.Insert(1, 50, 50)
	// Entity 2 at (80, 80)
	grid.Insert(2, 80, 80)
	// Entity 3 far away at (500, 500)
	grid.Insert(3, 500, 500)

	// Query around (60, 60) with radius 50
	nearby := grid.QueryRadius(60, 60, 50)
	hasID := func(id uint32) bool {
		for _, n := range nearby {
			if n == id {
				return true
			}
		}
		return false
	}

	if !hasID(1) || !hasID(2) {
		t.Fatalf("expected IDs 1 and 2 in radius, got %v", nearby)
	}
	if hasID(3) {
		t.Fatalf("expected ID 3 to be excluded (outside radius), got %v", nearby)
	}

	// Move Entity 1 far away
	grid.Update(1, 800, 800)
	nearbyAfterMove := grid.QueryRadius(60, 60, 50)
	for _, n := range nearbyAfterMove {
		if n == 1 {
			t.Fatal("expected moved entity 1 to no longer appear in query")
		}
	}

	// Remove Entity 2
	grid.Remove(2)
	nearbyAfterRemove := grid.QueryRadius(60, 60, 50)
	if len(nearbyAfterRemove) != 0 {
		t.Fatalf("expected 0 entities after removal, got %v", nearbyAfterRemove)
	}
}

func BenchmarkSpatialGrid_QueryRadius(b *testing.B) {
	grid := spatial.NewSpatialGrid(100)
	for i := 0; i < 500; i++ {
		x := float32((i * 37) % 2000)
		z := float32((i * 73) % 2000)
		grid.Insert(uint32(i+1), x, z)
	}

	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		_ = grid.QueryRadius(500, 500, 300)
	}
}
