package config_test

import (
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
