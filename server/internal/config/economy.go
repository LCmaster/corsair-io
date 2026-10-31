package config

import (
	"math"
	"math/rand/v2"
)

// AssignArchetypesAndCatalogs assigns the 8 designer archetypes to islands,
// populates exactly 10 distinct catalog goods per island, and computes strict floor prices.
func AssignArchetypesAndCatalogs(rng *rand.Rand, islands []Island, graph *NavGraph) []Island {
	archetypes := GetEconomicArchetypes()
	n := len(islands)
	if n == 0 {
		return islands
	}

	// Deterministic permutation of archetypes
	archetypePerm := rng.Perm(len(archetypes))
	commodities := GetCommodities()
	commMap := make(map[uint8]Commodity, len(commodities))
	for _, c := range commodities {
		commMap[c.Id] = c
	}

	// Track which islands produce which commodities as Signature exports
	producersByCommodity := make(map[uint8][]int)
	for i := 0; i < n; i++ {
		arch := archetypes[archetypePerm[i%len(archetypes)]]
		for _, cId := range arch.Signature {
			producersByCommodity[cId] = append(producersByCommodity[cId], i)
		}
	}

	for i := 0; i < n; i++ {
		arch := archetypes[archetypePerm[i%len(archetypes)]]
		islands[i].Archetype = arch.Name
		catalog := make([]uint8, 0, 10)
		prices := make(map[uint8]uint16, 10)

		// 1. Signature Exports (+5% to +15% above base)
		for _, cId := range arch.Signature {
			c := commMap[cId]
			factor := 1.05 + rng.Float64()*0.10
			islePrice := uint16(math.Round(float64(c.DefaultPrice) * factor))
			if islePrice <= c.DefaultPrice {
				islePrice = c.DefaultPrice + 1
			}
			prices[cId] = islePrice
			catalog = append(catalog, cId)
		}

		// 2. Supporting Goods (+25% to +40% above base)
		for _, cId := range arch.Supporting {
			if _, exists := prices[cId]; exists {
				continue
			}
			c := commMap[cId]
			factor := 1.25 + rng.Float64()*0.15
			islePrice := uint16(math.Round(float64(c.DefaultPrice) * factor))
			if islePrice <= c.DefaultPrice {
				islePrice = c.DefaultPrice + 1
			}
			prices[cId] = islePrice
			catalog = append(catalog, cId)
		}

		// 3. Consumer Imports (+50% to +85% base + distance premium up to +15%)
		for _, cId := range arch.Imports {
			if _, exists := prices[cId]; exists {
				continue
			}
			c := commMap[cId]

			// Find travel time to nearest signature producer of this commodity
			var distPremium float64 = 0.0
			if graph != nil {
				producers := producersByCommodity[cId]
				minTime := float32(1e9)
				for _, pIdx := range producers {
					if pIdx != i {
						t := graph.GetTravelTime(i, pIdx)
						if t < minTime {
							minTime = t
						}
					}
				}
				if minTime < 1e8 {
					distPremium = math.Min(0.15, float64(minTime)/350.0*0.15)
				}
			}

			factor := 1.50 + rng.Float64()*0.35 + distPremium
			islePrice := uint16(math.Round(float64(c.DefaultPrice) * factor))
			if islePrice <= c.DefaultPrice {
				islePrice = c.DefaultPrice + 1
			}
			prices[cId] = islePrice
			catalog = append(catalog, cId)
		}

		islands[i].Catalog = catalog
		islands[i].Prices = prices
	}

	return islands
}

// TradeOpportunity describes a profitable trade route between two island markets.
type TradeOpportunity struct {
	CommodityId  uint8
	SourceId     uint8
	DestId       uint8
	BuyPrice     uint16
	SellPrice    uint16
	ProfitPerCrate uint16
	HopDistance  int
	TravelTime   float32
	Horizon      string // "short", "regional", "long"
}

// EvaluateTradeOpportunities analyzes all profitable catalog trade routes across the islands.
func EvaluateTradeOpportunities(islands []Island, graph *NavGraph) []TradeOpportunity {
	var opportunities []TradeOpportunity

	for cId := uint8(0); cId < 25; cId++ {
		for i := 0; i < len(islands); i++ {
			srcPrice, srcHas := islands[i].Prices[cId]
			if !srcHas {
				continue
			}

			for j := 0; j < len(islands); j++ {
				if i == j {
					continue
				}
				dstPrice, dstHas := islands[j].Prices[cId]
				if !dstHas {
					continue
				}

				if dstPrice > srcPrice {
					hops := 1
					var travelTime float32 = 100.0
					if graph != nil {
						hops = graph.GetHopDistance(i, j)
						travelTime = graph.GetTravelTime(i, j)
					}

					horizon := "short"
					if hops == 1 && travelTime <= 150.0 {
						horizon = "short"
					} else if hops <= 2 && travelTime <= 250.0 {
						horizon = "regional"
					} else {
						horizon = "long"
					}

					opportunities = append(opportunities, TradeOpportunity{
						CommodityId:  cId,
						SourceId:     islands[i].Id,
						DestId:       islands[j].Id,
						BuyPrice:     srcPrice,
						SellPrice:    dstPrice,
						ProfitPerCrate: dstPrice - srcPrice,
						HopDistance:  hops,
						TravelTime:   travelTime,
						Horizon:      horizon,
					})
				}
			}
		}
	}

	return opportunities
}
