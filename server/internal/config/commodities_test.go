package config_test

import (
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/config"
)

func TestGetCommodities(t *testing.T) {
	config.ResetCommodities()
	list := config.GetCommodities()

	if len(list) < 20 {
		t.Fatalf("expected at least 20 commodities from commodities.txt, got %d", len(list))
	}

	seen := make(map[string]bool)
	seenIDs := make(map[uint8]bool)
	for i, c := range list {
		if c.Id != uint8(i) {
			t.Errorf("expected commodity index %d to have Id %d, got %d", i, i, c.Id)
		}
		if seenIDs[c.Id] {
			t.Errorf("duplicate commodity Id %d", c.Id)
		}
		seenIDs[c.Id] = true

		if seen[c.Name] {
			t.Errorf("duplicate commodity Name %q", c.Name)
		}
		seen[c.Name] = true

		if c.DefaultPrice == 0 {
			t.Errorf("commodity %q has zero default price", c.Name)
		}
	}

	expected := []string{"Sugar", "Rum", "Tobacco", "Gems", "Spices"}
	for _, exp := range expected {
		if !seen[exp] {
			t.Errorf("expected commodities list to contain %q", exp)
		}
	}
}

func TestSetAndResetCommodities(t *testing.T) {
	custom := []config.Commodity{
		{Id: 0, Name: "Silk", DefaultPrice: 100},
		{Id: 1, Name: "Tea", DefaultPrice: 50},
	}
	config.SetCommodities(custom)

	got := config.GetCommodities()
	if len(got) != 2 || got[1].Name != "Tea" {
		t.Fatalf("expected custom commodities, got %+v", got)
	}

	config.ResetCommodities()
	reloaded := config.GetCommodities()
	if len(reloaded) < 20 {
		t.Fatalf("expected reloaded list to have >= 20 commodities, got %d", len(reloaded))
	}
}

