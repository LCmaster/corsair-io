package httpapi

import (
	"encoding/json"
	"net/http"
	"sort"

	"github.com/LCmaster/corsair-io/server/internal/config"
)

// MarketCatalogItem represents a commodity listed in a specific market catalog.
type MarketCatalogItem struct {
	Id           uint8  `json:"id"`
	Name         string `json:"name"`
	Price        uint16 `json:"price"`
	DefaultPrice uint16 `json:"defaultPrice"`
	FloorPrice   uint16 `json:"floorPrice"`
}

// Market represents an island port market and its complete catalog.
type Market struct {
	Id         uint8               `json:"id"`
	Name       string              `json:"name"`
	X          float32             `json:"x"`
	Z          float32             `json:"z"`
	Radius     float32             `json:"radius"`
	DockRadius float32             `json:"dockRadius"`
	Catalog    []MarketCatalogItem `json:"catalog"`
}

func (s *Server) handleMarkets(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.Header().Set("Allow", http.MethodGet)
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	if s.sessionConfig == nil {
		http.Error(w, "no active session configuration", http.StatusNotFound)
		return
	}

	// Lookup maps for commodities
	commMap := make(map[uint8]config.Commodity)
	for _, c := range s.sessionConfig.Commodities {
		commMap[c.Id] = c
	}

	var markets []Market
	for _, isle := range s.sessionConfig.Islands {
		var catalogItems []MarketCatalogItem
		for _, cId := range isle.Catalog {
			c, exists := commMap[cId]
			price := isle.Prices[cId]
			defaultPrice := c.DefaultPrice
			if !exists {
				defaultPrice = 0
			}
			floorPrice := s.sessionConfig.FloorPrices[cId]

			catalogItems = append(catalogItems, MarketCatalogItem{
				Id:           cId,
				Name:         c.Name,
				Price:        price,
				DefaultPrice: defaultPrice,
				FloorPrice:   floorPrice,
			})
		}

		// Keep catalog sorted by commodity ID for deterministic consumption
		sort.Slice(catalogItems, func(i, j int) bool {
			return catalogItems[i].Id < catalogItems[j].Id
		})

		markets = append(markets, Market{
			Id:         isle.Id,
			Name:       isle.Name,
			X:          isle.X,
			Z:          isle.Z,
			Radius:     isle.Radius,
			DockRadius: isle.DockRadius,
			Catalog:    catalogItems,
		})
	}

	// Sort markets by island ID
	sort.Slice(markets, func(i, j int) bool {
		return markets[i].Id < markets[j].Id
	})

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(markets)
}
