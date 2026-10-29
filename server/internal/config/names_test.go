package config_test

import (
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/config"
)

func TestGetIslandNames(t *testing.T) {
	config.ResetIslandNames()
	names := config.GetIslandNames()

	if len(names) < 50 {
		t.Fatalf("expected at least 50 island names from island_names.txt, got %d", len(names))
	}

	seen := make(map[string]bool)
	for _, name := range names {
		if seen[name] {
			t.Errorf("duplicate island name found in loaded list: %q", name)
		}
		seen[name] = true
	}

	// Verify key names exist in the loaded list
	expected := []string{"Tortuga", "Barbados", "Skullbreaker Island", "Starfall Atoll"}
	for _, exp := range expected {
		if !seen[exp] {
			t.Errorf("expected loaded island names to contain %q", exp)
		}
	}
}

func TestSetAndResetIslandNames(t *testing.T) {
	custom := []string{"Alpha Isle", "Beta Cay", "Gamma Atoll", "Delta Reach", "Epsilon Rock", "Zeta Harbor"}
	config.SetIslandNames(custom)

	got := config.GetIslandNames()
	if len(got) != len(custom) {
		t.Fatalf("expected %d custom names, got %d", len(custom), len(got))
	}
	if got[0] != "Alpha Isle" {
		t.Fatalf("expected Alpha Isle, got %q", got[0])
	}

	config.ResetIslandNames()
	reloaded := config.GetIslandNames()
	if len(reloaded) < 50 {
		t.Fatalf("expected reloaded list to have >= 50 names, got %d", len(reloaded))
	}
}
