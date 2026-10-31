package config

import (
	_ "embed"
	"os"
	"strings"
	"sync"
)

//go:embed commodities.txt
var embeddedCommoditiesText string

var (
	commoditiesMu   sync.RWMutex
	commoditiesList []Commodity
)

// Known historical baseline prices for curated pirate goods
var commodityBasePrices = map[string]uint16{
	"Sugar":     40,
	"Coffee":    55,
	"Cocoa":     50,
	"Tobacco":   70,
	"Corn":      25,
	"Rice":      30,
	"Wheat":     35,
	"Meat":      45,
	"Spices":    90,
	"Vanilla":   85,
	"Honey":     60,
	"Rum":       120,
	"Brandy":    110,
	"Wine":      95,
	"Ale":       50,
	"Molasses":  40,
	"Cotton":    65,
	"Leather":   75,
	"Charcoal":  30,
	"Silk":      140,
	"Wool":      60,
	"Carpets":   130,
	"Ivory":     180,
	"Perfume":   160,
	"Incense":   150,
	"Gems":      250,
}

// GetCommodities returns the configured list of commodities.
// It searches candidate file paths on disk (e.g. server/config/commodities.txt)
// and falls back to the embedded commodity list if not found.
func GetCommodities() []Commodity {
	commoditiesMu.RLock()
	if len(commoditiesList) > 0 {
		defer commoditiesMu.RUnlock()
		return commoditiesList
	}
	commoditiesMu.RUnlock()

	commoditiesMu.Lock()
	defer commoditiesMu.Unlock()

	if len(commoditiesList) > 0 {
		return commoditiesList
	}

	candidatePaths := []string{
		os.Getenv("CORSAIR_COMMODITIES"),
		"config/commodities.txt",
		"server/config/commodities.txt",
		"../config/commodities.txt",
		"../../config/commodities.txt",
		"../../../server/config/commodities.txt",
	}

	for _, path := range candidatePaths {
		if path == "" {
			continue
		}
		data, err := os.ReadFile(path)
		if err == nil {
			commodities := parseCommodities(string(data))
			if len(commodities) > 0 {
				commoditiesList = commodities
				return commoditiesList
			}
		}
	}

	// Fallback to embedded commodities
	commoditiesList = parseCommodities(embeddedCommoditiesText)
	return commoditiesList
}

// GetCommodityByID finds and returns a commodity by its numeric ID.
func GetCommodityByID(id uint8) (Commodity, bool) {
	for _, c := range GetCommodities() {
		if c.Id == id {
			return c, true
		}
	}
	return Commodity{}, false
}

// SetCommodities overrides the active commodities list (useful in tests).
func SetCommodities(list []Commodity) {
	commoditiesMu.Lock()
	defer commoditiesMu.Unlock()
	commoditiesList = list
}

// ResetCommodities clears the cached commodities list, forcing a reload on next access.
func ResetCommodities() {
	commoditiesMu.Lock()
	defer commoditiesMu.Unlock()
	commoditiesList = nil
}

func parseCommodities(content string) []Commodity {
	var list []Commodity
	lines := strings.Split(content, "\n")
	seen := make(map[string]bool)

	for _, raw := range lines {
		name := strings.TrimSpace(raw)
		if name == "" || strings.HasPrefix(name, "#") {
			continue
		}
		if seen[name] {
			continue
		}
		seen[name] = true

		id := uint8(len(list))
		price, ok := commodityBasePrices[name]
		if !ok {
			price = uint16(40 + (len(list)*17)%90)
		}

		list = append(list, Commodity{
			Id:           id,
			Name:         name,
			DefaultPrice: price,
		})
	}

	return list
}

