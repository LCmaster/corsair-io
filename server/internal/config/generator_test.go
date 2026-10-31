package config_test

import (
	"math"
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/config"
)

func TestProceduralGenerator(t *testing.T) {
	// Determinism test: same seed gives exact same config
	s1 := config.Generate(12345)
	s2 := config.Generate(12345)

	if s1.WorldSize != s2.WorldSize || len(s1.Islands) != len(s2.Islands) {
		t.Fatalf("expected identical configs for same seed")
	}
	for i := range s1.Islands {
		if s1.Islands[i].Name != s2.Islands[i].Name ||
			s1.Islands[i].X != s2.Islands[i].X ||
			s1.Islands[i].Z != s2.Islands[i].Z {
			t.Fatalf("island %d differed for identical seed", i)
		}
		if len(s1.Islands[i].Coastline) != 32 || len(s1.Islands[i].Boundary) != 32 {
			t.Fatalf("expected 32 vertices in island %d polygons, got %d and %d",
				i, len(s1.Islands[i].Coastline), len(s1.Islands[i].Boundary))
		}
	}

	// Different seeds produce different configs
	s3 := config.Generate(99999)
	if s1.Islands[0].X == s3.Islands[0].X && s1.Islands[0].Z == s3.Islands[0].Z {
		t.Fatalf("different seeds should produce different island placements")
	}

	// 1000 seeds validation test
	for seed := int64(0); seed < 1000; seed++ {
		gen := config.Generate(seed)
		res := config.Validate(gen)
		if !res.Valid {
			t.Fatalf("seed %d generated invalid config: %+v", seed, res.Errors)
		}
	}
}

func TestApplyOverrides(t *testing.T) {
	s := config.Generate(42)
	overrides := config.Overrides{
		BankCap:             50000,
		ShipwreckMinMinutes: 10,
		ShipwreckMaxMinutes: 20,
	}

	res := config.ApplyOverrides(s, overrides)
	if !res.Valid {
		t.Fatalf("apply overrides failed: %+v", res.Errors)
	}
	if s.BankCap != 50000 {
		t.Fatalf("expected BankCap 50000, got %d", s.BankCap)
	}
	if s.ShipwreckMinMinutes != 10 || s.ShipwreckMaxMinutes != 20 {
		t.Fatalf("expected shipwreck interval 10-20, got %d-%d", s.ShipwreckMinMinutes, s.ShipwreckMaxMinutes)
	}
}

func TestGeneratedTerrainInsideWorld(t *testing.T) {
	for seed := int64(0); seed < 1000; seed++ {
		s := config.Generate(seed)
		for _, isle := range s.Islands {
			if isle.X-isle.Radius < 0 || isle.X+isle.Radius > s.WorldSize ||
				isle.Z-isle.Radius < 0 || isle.Z+isle.Radius > s.WorldSize {
				t.Fatalf("seed %d: island %q (%v,%v r=%v) outside [0,%v]", seed, isle.Name, isle.X, isle.Z, isle.Radius, s.WorldSize)
			}
		}
		for _, sb := range s.Sandbars {
			if sb.X-sb.Radius < 0 || sb.X+sb.Radius > s.WorldSize ||
				sb.Z-sb.Radius < 0 || sb.Z+sb.Radius > s.WorldSize {
				t.Fatalf("seed %d: sandbar %d outside [0,%v]", seed, sb.Id, s.WorldSize)
			}
		}
	}
}

func TestGeneratedTerrainAvoidsSpawnZone(t *testing.T) {
	// Players spawn at x in [400,1600), z in [400,1480); terrain must keep clear of it.
	const minX, maxX, minZ, maxZ = 300.0, 1700.0, 300.0, 1600.0
	hits := func(x, z, r float32) bool {
		cx := float64(x)
		cz := float64(z)
		nx := math.Max(minX, math.Min(cx, maxX))
		nz := math.Max(minZ, math.Min(cz, maxZ))
		return (cx-nx)*(cx-nx)+(cz-nz)*(cz-nz) < float64(r)*float64(r)
	}
	for seed := int64(0); seed < 1000; seed++ {
		s := config.Generate(seed)
		for _, isle := range s.Islands {
			if hits(isle.X, isle.Z, isle.DockRadius) {
				t.Fatalf("seed %d: island %q dock area overlaps spawn zone", seed, isle.Name)
			}
		}
		for _, sb := range s.Sandbars {
			if hits(sb.X, sb.Z, sb.Radius) {
				t.Fatalf("seed %d: sandbar %d overlaps spawn zone", seed, sb.Id)
			}
		}
	}
}

func TestPoissonArchipelagoDistribution(t *testing.T) {
	commMap := make(map[uint8]config.Commodity)
	for _, c := range config.GetCommodities() {
		commMap[c.Id] = c
	}

	for seed := int64(0); seed < 1000; seed++ {
		s := config.Generate(seed)

		// Assert default island count is exactly 8
		if len(s.Islands) != 8 {
			t.Fatalf("seed %d: expected 8 islands, got %d", seed, len(s.Islands))
		}

		// Assert strictly unique island names
		nameMap := make(map[string]bool)
		for _, isle := range s.Islands {
			if nameMap[isle.Name] {
				t.Fatalf("seed %d: duplicate island name %q", seed, isle.Name)
			}
			nameMap[isle.Name] = true

			// Assert exactly 10 distinct commodities per island
			if len(isle.Catalog) != 10 {
				t.Fatalf("seed %d: island %q has %d catalog items, expected exactly 10", seed, isle.Name, len(isle.Catalog))
			}

			// Assert all catalog prices are strictly > basePrice
			for _, cId := range isle.Catalog {
				c := commMap[cId]
				price, has := isle.Prices[cId]
				if !has {
					t.Fatalf("seed %d: island %q missing price for catalog item %d", seed, isle.Name, cId)
				}
				if price <= c.DefaultPrice {
					t.Fatalf("seed %d: island %q commodity %q price %d <= base %d (strict floor violation)",
						seed, isle.Name, c.Name, price, c.DefaultPrice)
				}
			}
		}

		// Assert sandbars strictly on straits with deep water margin
		for _, sb := range s.Sandbars {
			for _, isle := range s.Islands {
				d := float32(math.Hypot(float64(sb.X-isle.X), float64(sb.Z-isle.Z)))
				if d < isle.DockRadius+sb.Radius {
					t.Fatalf("seed %d: sandbar %d overlaps island %q safe harbor ring", seed, sb.Id, isle.Name)
				}
			}
		}
	}
}

func TestConfigurableIslandCounts(t *testing.T) {
	for _, count := range []int{7, 8, 9} {
		s := config.GenerateWithOptions(12345, count)
		if len(s.Islands) != count {
			t.Fatalf("expected %d islands, got %d", count, len(s.Islands))
		}
		res := config.Validate(s)
		if !res.Valid {
			t.Fatalf("count %d generated invalid session: %+v", count, res.Errors)
		}
	}
}

func TestTradeHorizonCoverage(t *testing.T) {
	s := config.Generate(42)
	graph := config.BuildNavGraph(s.Islands)
	opps := config.EvaluateTradeOpportunities(s.Islands, graph)

	if len(opps) == 0 {
		t.Fatalf("expected profitable trade opportunities, got none")
	}

	shortCount, regionalCount, longCount := 0, 0, 0
	commodityHasProfitableRoute := make(map[uint8]bool)

	for _, opp := range opps {
		commodityHasProfitableRoute[opp.CommodityId] = true
		switch opp.Horizon {
		case "short":
			shortCount++
		case "regional":
			regionalCount++
		case "long":
			longCount++
		}
	}

	// Assert every single one of the 25 commodities has at least one profitable route
	for cId := uint8(0); cId < 25; cId++ {
		if !commodityHasProfitableRoute[cId] {
			t.Fatalf("commodity ID %d has no profitable catalog trade route", cId)
		}
	}

	// Assert active mix across all three horizons
	if shortCount == 0 || regionalCount == 0 || longCount == 0 {
		t.Fatalf("expected trade opportunities across all horizons, got short=%d regional=%d long=%d",
			shortCount, regionalCount, longCount)
	}
}
