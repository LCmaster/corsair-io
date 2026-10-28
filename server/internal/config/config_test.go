package config_test

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/config"
)

func TestLoadValidConfig(t *testing.T) {
	validJSON := `{
		"worldSize": 8000,
		"bankCap": 10000,
		"shipwreckMinMinutes": 15,
		"shipwreckMaxMinutes": 25,
		"commodities": [
			{"id": 0, "name": "Molasses", "defaultPrice": 40},
			{"id": 1, "name": "Rum", "defaultPrice": 120},
			{"id": 2, "name": "Tobacco", "defaultPrice": 70}
		],
		"islands": [
			{
				"id": 1,
				"name": "Port Royal",
				"x": 2800,
				"z": 3200,
				"radius": 200,
				"dockRadius": 400,
				"catalog": [0, 1, 2],
				"prices": {"0": 40, "1": 130, "2": 70}
			},
			{
				"id": 2,
				"name": "Tortuga",
				"x": 5500,
				"z": 5000,
				"radius": 250,
				"dockRadius": 500,
				"catalog": [0, 1],
				"prices": {"0": 55, "1": 110}
			}
		],
		"sandbars": [
			{
				"id": 1,
				"x": 4200,
				"z": 3700,
				"radius": 150
			}
		]
	}`

	cfg, res := config.Parse([]byte(validJSON))
	if !res.Valid {
		t.Fatalf("expected valid config, got errors: %+v", res.Errors)
	}

	if cfg.WorldSize != 8000 {
		t.Fatalf("expected worldSize 8000, got %f", cfg.WorldSize)
	}
	if len(cfg.Islands) != 2 {
		t.Fatalf("expected 2 islands, got %d", len(cfg.Islands))
	}
	if len(cfg.Sandbars) != 1 {
		t.Fatalf("expected 1 sandbar, got %d", len(cfg.Sandbars))
	}

	// Verify floor prices computed
	if cfg.FloorPrices[0] != 40 {
		t.Fatalf("expected floor price for Molasses (0) = 40, got %d", cfg.FloorPrices[0])
	}
	if cfg.FloorPrices[1] != 110 {
		t.Fatalf("expected floor price for Rum (1) = 110, got %d", cfg.FloorPrices[1])
	}
	if cfg.FloorPrices[2] != 70 {
		t.Fatalf("expected floor price for Tobacco (2) = 70, got %d", cfg.FloorPrices[2])
	}
}

func TestDisallowUnknownFields(t *testing.T) {
	unknownJSON := `{
		"worldSize": 8000,
		"bankCap": 10000,
		"shipwreckMinMinutes": 15,
		"shipwreckMaxMinutes": 25,
		"commodities": [],
		"islands": [],
		"sandbars": [],
		"extraField": "not_allowed"
	}`

	_, res := config.Parse([]byte(unknownJSON))
	if res.Valid {
		t.Fatalf("expected invalid result for unknown field")
	}
	found := false
	for _, e := range res.Errors {
		if e.Path == "/extraField" || e.Path == "" {
			found = true
			break
		}
	}
	if !found {
		t.Fatalf("expected unknown field error, got %+v", res.Errors)
	}
}

func TestValidationRules(t *testing.T) {
	baseJSON := `{
		"worldSize": 8000,
		"bankCap": 10000,
		"shipwreckMinMinutes": 15,
		"shipwreckMaxMinutes": 25,
		"commodities": [
			{"id": 0, "name": "Rum", "defaultPrice": 100}
		],
		"islands": [
			{
				"id": 1,
				"name": "Port Royal",
				"x": 4000,
				"z": 4000,
				"radius": 200,
				"dockRadius": 400,
				"catalog": [0],
				"prices": {"0": 100}
			},
			{
				"id": 2,
				"name": "Tortuga",
				"x": 5000,
				"z": 5000,
				"radius": 200,
				"dockRadius": 400,
				"catalog": [0],
				"prices": {"0": 120}
			}
		],
		"sandbars": []
	}`

	t.Run("WorldSizeBounds", func(t *testing.T) {
		cfg, res := config.Parse([]byte(baseJSON))
		if !res.Valid {
			t.Fatal("baseJSON should be valid")
		}
		cfg.WorldSize = 500
		res = config.Validate(cfg)
		if res.Valid || len(res.Errors) == 0 {
			t.Fatal("expected validation error for small worldSize")
		}
	})

	t.Run("IslandOverlap", func(t *testing.T) {
		cfg, _ := config.Parse([]byte(baseJSON))
		// Move Tortuga directly next to Port Royal
		cfg.Islands[1].X = 4250
		cfg.Islands[1].Z = 4000
		res := config.Validate(cfg)
		if res.Valid {
			t.Fatal("expected overlap error")
		}
		found := false
		for _, e := range res.Errors {
			if e.Path == "/islands/1" || e.Path == "/islands/0" {
				found = true
				break
			}
		}
		if !found {
			t.Fatalf("expected overlap error path, got %+v", res.Errors)
		}
	})

	t.Run("IslandOutOfBounds", func(t *testing.T) {
		cfg, _ := config.Parse([]byte(baseJSON))
		cfg.Islands[0].X = 7900 // radius 200 reaches 8100 > 8000
		res := config.Validate(cfg)
		if res.Valid {
			t.Fatal("expected out of bounds error")
		}
	})

	t.Run("InvalidDockRadius", func(t *testing.T) {
		cfg, _ := config.Parse([]byte(baseJSON))
		cfg.Islands[0].DockRadius = 150 // less than radius 200
		res := config.Validate(cfg)
		if res.Valid {
			t.Fatal("expected dockRadius <= radius error")
		}
	})

	t.Run("UnknownCommodityInCatalog", func(t *testing.T) {
		cfg, _ := config.Parse([]byte(baseJSON))
		cfg.Islands[0].Catalog = []uint8{99}
		res := config.Validate(cfg)
		if res.Valid {
			t.Fatal("expected error for unlisted commodity ID in catalog")
		}
	})

	t.Run("CommodityNotTraded", func(t *testing.T) {
		cfg, _ := config.Parse([]byte(baseJSON))
		cfg.Commodities = append(cfg.Commodities, config.Commodity{
			Id:           5,
			Name:         "Silk",
			DefaultPrice: 200,
		})
		res := config.Validate(cfg)
		if res.Valid {
			t.Fatal("expected error for commodity not traded by any island")
		}
	})
}

func TestLoadFromFile(t *testing.T) {
	tempDir := t.TempDir()
	filePath := filepath.Join(tempDir, "session.json")
	validJSON := `{
		"worldSize": 8000,
		"bankCap": 10000,
		"shipwreckMinMinutes": 15,
		"shipwreckMaxMinutes": 25,
		"commodities": [
			{"id": 0, "name": "Rum", "defaultPrice": 100}
		],
		"islands": [
			{
				"id": 1,
				"name": "Port Royal",
				"x": 3500,
				"z": 4000,
				"radius": 200,
				"dockRadius": 400,
				"catalog": [0],
				"prices": {"0": 100}
			},
			{
				"id": 2,
				"name": "Tortuga",
				"x": 4500,
				"z": 4000,
				"radius": 200,
				"dockRadius": 400,
				"catalog": [0],
				"prices": {"0": 110}
			}
		],
		"sandbars": []
	}`
	if err := os.WriteFile(filePath, []byte(validJSON), 0644); err != nil {
		t.Fatalf("failed to write test file: %v", err)
	}

	cfg, res, err := config.Load(filePath)
	if err != nil || !res.Valid {
		t.Fatalf("Load error: %v, res: %+v", err, res)
	}
	if cfg.WorldSize != 8000 {
		t.Fatalf("expected worldSize 8000, got %f", cfg.WorldSize)
	}
}

func TestWorldFrameSouthWestOrigin(t *testing.T) {
	// Canonical frame is [0, worldSize]^2 with origin at the south-west corner.
	t.Run("NegativeCoordinatesRejected", func(t *testing.T) {
		cfg := config.Generate(42)
		cfg.Islands[0].X = -500
		if res := config.Validate(cfg); res.Valid {
			t.Fatal("expected island at negative x to be outside world bounds")
		}
	})
	t.Run("IslandTouchingOriginEdgeRejected", func(t *testing.T) {
		cfg := config.Generate(42)
		cfg.Islands[0].X = cfg.Islands[0].Radius - 1
		if res := config.Validate(cfg); res.Valid {
			t.Fatal("expected island extending past x=0 to be rejected")
		}
	})
	t.Run("FarCornerRejected", func(t *testing.T) {
		cfg := config.Generate(42)
		cfg.Islands[0].Z = cfg.WorldSize
		if res := config.Validate(cfg); res.Valid {
			t.Fatal("expected island centred on z=worldSize to be rejected")
		}
	})
	t.Run("SandbarNegativeRejected", func(t *testing.T) {
		cfg := config.Generate(42)
		cfg.Sandbars[0].Z = -10
		if res := config.Validate(cfg); res.Valid {
			t.Fatal("expected sandbar at negative z to be rejected")
		}
	})
}
