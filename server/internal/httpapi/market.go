package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"sort"
	"strconv"
	"strings"

	"github.com/LCmaster/corsair-io/server/internal/config"
)

// IslandSummary provides location and identity metadata for an island.
type IslandSummary struct {
	Id   uint8   `json:"id"`
	Name string  `json:"name"`
	X    float32 `json:"x"`
	Z    float32 `json:"z"`
}

// MarketRouteItem represents an individual profitable trade route.
type MarketRouteItem struct {
	CommodityId    uint8   `json:"commodityId"`
	CommodityName  string  `json:"commodityName"`
	SourceId       uint8   `json:"sourceId"`
	SourceName     string  `json:"sourceName"`
	DestId         uint8   `json:"destId"`
	DestName       string  `json:"destName"`
	BuyPrice       uint16  `json:"buyPrice"`
	SellPrice      uint16  `json:"sellPrice"`
	ProfitPerCrate uint16  `json:"profitPerCrate"`
	HopDistance    int     `json:"hopDistance"`
	TravelTime     float32 `json:"travelTimeSeconds"`
	Horizon        string  `json:"horizon"` // "short", "regional", "long"
}

// MarketCircuitLeg represents one leg of a 2-way trade circuit.
type MarketCircuitLeg struct {
	CommodityId    uint8  `json:"commodityId"`
	CommodityName  string `json:"commodityName"`
	BuyPrice       uint16 `json:"buyPrice"`
	SellPrice      uint16 `json:"sellPrice"`
	ProfitPerCrate uint16 `json:"profitPerCrate"`
}

// MarketCircuitItem represents a 2-way round trip between two islands where a ship carries goods in both directions.
type MarketCircuitItem struct {
	IslandA              IslandSummary    `json:"islandA"`
	IslandB              IslandSummary    `json:"islandB"`
	Leg1                 MarketCircuitLeg `json:"leg1"`
	Leg2                 MarketCircuitLeg `json:"leg2"`
	TotalCycleProfit     int              `json:"totalCycleProfit"`
	RoundTripTimeSeconds float32          `json:"roundTripTimeSeconds"`
}

// MarketRoutesResponse represents the complete trading report for the active session.
type MarketRoutesResponse struct {
	TotalRoutes       int                 `json:"totalRoutes"`
	ShortCount        int                 `json:"shortCount"`
	RegionalCount     int                 `json:"regionalCount"`
	LongCount         int                 `json:"longCount"`
	Islands           []IslandSummary     `json:"islands"`
	Routes            []MarketRouteItem   `json:"routes"`
	RoundTripCircuits []MarketCircuitItem `json:"roundTripCircuits"`
}

func (s *Server) handleMarketRoutes(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.Header().Set("Allow", http.MethodGet)
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	if s.sessionConfig == nil {
		http.Error(w, "no active session configuration", http.StatusNotFound)
		return
	}

	// Build map lookups
	commNameMap := make(map[uint8]string)
	for _, c := range s.sessionConfig.Commodities {
		commNameMap[c.Id] = c.Name
	}

	isleMap := make(map[uint8]config.Island)
	var islandSummaries []IslandSummary
	for _, isle := range s.sessionConfig.Islands {
		isleMap[isle.Id] = isle
		islandSummaries = append(islandSummaries, IslandSummary{
			Id:   isle.Id,
			Name: isle.Name,
			X:    isle.X,
			Z:    isle.Z,
		})
	}

	graph := config.BuildNavGraph(s.sessionConfig.Islands)
	rawOpps := config.EvaluateTradeOpportunities(s.sessionConfig.Islands, graph)

	// Parse query filters
	query := r.URL.Query()
	horizonFilter := strings.ToLower(query.Get("horizon"))
	islandFilter := query.Get("island")
	sourceFilter := query.Get("source")
	destFilter := query.Get("dest")
	commFilter := strings.ToLower(query.Get("commodity"))
	minProfitFilter := 0
	if mp := query.Get("min_profit"); mp != "" {
		if val, err := strconv.Atoi(mp); err == nil {
			minProfitFilter = val
		}
	}
	limitFilter := 0
	if lim := query.Get("limit"); lim != "" {
		if val, err := strconv.Atoi(lim); err == nil && val > 0 {
			limitFilter = val
		}
	}

	var allRoutes []MarketRouteItem
	shortCount, regionalCount, longCount := 0, 0, 0

	for _, opp := range rawOpps {
		switch opp.Horizon {
		case "short":
			shortCount++
		case "regional":
			regionalCount++
		case "long":
			longCount++
		}

		// Apply filters
		if horizonFilter != "" && opp.Horizon != horizonFilter {
			continue
		}
		if islandFilter != "" {
			isleId, _ := strconv.Atoi(islandFilter)
			if opp.SourceId != uint8(isleId) && opp.DestId != uint8(isleId) {
				continue
			}
		}
		if sourceFilter != "" {
			srcId, _ := strconv.Atoi(sourceFilter)
			if opp.SourceId != uint8(srcId) {
				continue
			}
		}
		if destFilter != "" {
			dstId, _ := strconv.Atoi(destFilter)
			if opp.DestId != uint8(dstId) {
				continue
			}
		}
		cName := commNameMap[opp.CommodityId]
		if commFilter != "" {
			if !strings.Contains(strings.ToLower(cName), commFilter) && strconv.Itoa(int(opp.CommodityId)) != commFilter {
				continue
			}
		}
		if int(opp.ProfitPerCrate) < minProfitFilter {
			continue
		}

		allRoutes = append(allRoutes, MarketRouteItem{
			CommodityId:    opp.CommodityId,
			CommodityName:  cName,
			SourceId:       opp.SourceId,
			SourceName:     isleMap[opp.SourceId].Name,
			DestId:         opp.DestId,
			DestName:       isleMap[opp.DestId].Name,
			BuyPrice:       opp.BuyPrice,
			SellPrice:      opp.SellPrice,
			ProfitPerCrate: opp.ProfitPerCrate,
			HopDistance:    opp.HopDistance,
			TravelTime:     opp.TravelTime,
			Horizon:        opp.Horizon,
		})
	}

	// Sort routes: highest profit first, then shortest travel time
	sort.Slice(allRoutes, func(i, j int) bool {
		if allRoutes[i].ProfitPerCrate != allRoutes[j].ProfitPerCrate {
			return allRoutes[i].ProfitPerCrate > allRoutes[j].ProfitPerCrate
		}
		return allRoutes[i].TravelTime < allRoutes[j].TravelTime
	})

	if limitFilter > 0 && len(allRoutes) > limitFilter {
		allRoutes = allRoutes[:limitFilter]
	}

	// Evaluate 2-way round trips
	var circuits []MarketCircuitItem
	seenPairs := make(map[string]bool)

	for i := 0; i < len(rawOpps); i++ {
		for j := 0; j < len(rawOpps); j++ {
			if rawOpps[i].SourceId == rawOpps[j].DestId && rawOpps[i].DestId == rawOpps[j].SourceId && rawOpps[i].SourceId < rawOpps[i].DestId {
				pairKey := fmt.Sprintf("%d-%d", rawOpps[i].SourceId, rawOpps[i].DestId)
				if seenPairs[pairKey] {
					continue
				}
				seenPairs[pairKey] = true

				isleA := isleMap[rawOpps[i].SourceId]
				isleB := isleMap[rawOpps[i].DestId]
				circuits = append(circuits, MarketCircuitItem{
					IslandA: IslandSummary{Id: isleA.Id, Name: isleA.Name, X: isleA.X, Z: isleA.Z},
					IslandB: IslandSummary{Id: isleB.Id, Name: isleB.Name, X: isleB.X, Z: isleB.Z},
					Leg1: MarketCircuitLeg{
						CommodityId:    rawOpps[i].CommodityId,
						CommodityName:  commNameMap[rawOpps[i].CommodityId],
						BuyPrice:       rawOpps[i].BuyPrice,
						SellPrice:      rawOpps[i].SellPrice,
						ProfitPerCrate: rawOpps[i].ProfitPerCrate,
					},
					Leg2: MarketCircuitLeg{
						CommodityId:    rawOpps[j].CommodityId,
						CommodityName:  commNameMap[rawOpps[j].CommodityId],
						BuyPrice:       rawOpps[j].BuyPrice,
						SellPrice:      rawOpps[j].SellPrice,
						ProfitPerCrate: rawOpps[j].ProfitPerCrate,
					},
					TotalCycleProfit:     int(rawOpps[i].ProfitPerCrate) + int(rawOpps[j].ProfitPerCrate),
					RoundTripTimeSeconds: rawOpps[i].TravelTime * 2.0,
				})
			}
		}
	}

	sort.Slice(circuits, func(i, j int) bool {
		return circuits[i].TotalCycleProfit > circuits[j].TotalCycleProfit
	})

	// Text format for CLI / terminal consumers
	if strings.ToLower(query.Get("format")) == "text" || strings.ToLower(query.Get("format")) == "cli" {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		fmt.Fprintf(w, "=== CORSAIR.IO ACTIVE SESSION TRADE ROUTES ===\n")
		fmt.Fprintf(w, "Total Routes Available: %d (Short: %d | Regional: %d | Long: %d)\n\n", len(rawOpps), shortCount, regionalCount, longCount)
		fmt.Fprintf(w, "TOP ROUTES (Matching Filters):\n")
		for _, r := range allRoutes {
			fmt.Fprintf(w, "[%-8s] %-10s | %-18s (%3d g) -> %-18s (%3d g) | Profit: +%3d g/crate | %d hops | %3.0fs\n",
				r.Horizon, r.CommodityName, r.SourceName, r.BuyPrice, r.DestName, r.SellPrice, r.ProfitPerCrate, r.HopDistance, r.TravelTime)
		}
		fmt.Fprintf(w, "\nTOP 2-WAY ROUND TRIP CIRCUITS:\n")
		for _, c := range circuits {
			fmt.Fprintf(w, "Circuit %-18s <---> %-18s (Total: +%d g/crate | Round-Trip: ~%3.0fs)\n",
				c.IslandA.Name, c.IslandB.Name, c.TotalCycleProfit, c.RoundTripTimeSeconds)
			fmt.Fprintf(w, "  Leg 1: %-10s (%s -> %s) for +%d g/crate\n",
				c.Leg1.CommodityName, c.IslandA.Name, c.IslandB.Name, c.Leg1.ProfitPerCrate)
			fmt.Fprintf(w, "  Leg 2: %-10s (%s -> %s) for +%d g/crate\n",
				c.Leg2.CommodityName, c.IslandB.Name, c.IslandA.Name, c.Leg2.ProfitPerCrate)
		}
		return
	}

	// JSON response
	res := MarketRoutesResponse{
		TotalRoutes:       len(rawOpps),
		ShortCount:        shortCount,
		RegionalCount:     regionalCount,
		LongCount:         longCount,
		Islands:           islandSummaries,
		Routes:            allRoutes,
		RoundTripCircuits: circuits,
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(res)
}
