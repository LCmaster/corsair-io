package config

import (
	"math"
)

// CruisingSpeedKnots defines the baseline ship speed used for travel time estimation.
const CruisingSpeedKnots = 35.0

// CruisingSpeedUnitsPerSec maps 35 knots to world units per second (~18 u/s).
const CruisingSpeedUnitsPerSec = 18.0

// NavEdge represents an undirected connection between two neighboring islands.
type NavEdge struct {
	From       uint8
	To         uint8
	Distance   float32
	TravelTime float32 // Estimated sailing seconds
}

// NavGraph represents the server-internal navigation graph between islands.
type NavGraph struct {
	Islands      []Island
	Edges        []NavEdge
	Adj          map[uint8][]uint8
	HopDistances [][]int     // Hop count between islands [i][j]
	TravelTimes  [][]float32 // Travel time in seconds [i][j]
}

// BuildNavGraph constructs an internal Relative Neighborhood Graph (RNG)
// across the islands and computes shortest-path hop distances and sailing times.
func BuildNavGraph(islands []Island) *NavGraph {
	n := len(islands)
	g := &NavGraph{
		Islands:      islands,
		Adj:          make(map[uint8][]uint8),
		HopDistances: make([][]int, n),
		TravelTimes:  make([][]float32, n),
	}

	for i := 0; i < n; i++ {
		g.HopDistances[i] = make([]int, n)
		g.TravelTimes[i] = make([]float32, n)
		for j := 0; j < n; j++ {
			if i == j {
				g.HopDistances[i][j] = 0
				g.TravelTimes[i][j] = 0
			} else {
				g.HopDistances[i][j] = 999
				g.TravelTimes[i][j] = 1e9
			}
		}
	}

	// Pairwise Euclidean distances
	distMatrix := make([][]float64, n)
	for i := 0; i < n; i++ {
		distMatrix[i] = make([]float64, n)
		for j := 0; j < n; j++ {
			if i != j {
				distMatrix[i][j] = math.Hypot(float64(islands[i].X-islands[j].X), float64(islands[i].Z-islands[j].Z))
			}
		}
	}

	// Relative Neighborhood Graph (RNG):
	// Edge (i, j) exists iff no island k has max(d(i,k), d(j,k)) < d(i,j).
	for i := 0; i < n; i++ {
		for j := i + 1; j < n; j++ {
			dIJ := distMatrix[i][j]
			isNeighbor := true
			for k := 0; k < n; k++ {
				if k == i || k == j {
					continue
				}
				if math.Max(distMatrix[i][k], distMatrix[j][k]) < dIJ {
					isNeighbor = false
					break
				}
			}
			if isNeighbor {
				travelTime := float32(dIJ / CruisingSpeedUnitsPerSec)
				g.Edges = append(g.Edges, NavEdge{
					From:       islands[i].Id,
					To:         islands[j].Id,
					Distance:   float32(dIJ),
					TravelTime: travelTime,
				})
				g.Adj[islands[i].Id] = append(g.Adj[islands[i].Id], islands[j].Id)
				g.Adj[islands[j].Id] = append(g.Adj[islands[j].Id], islands[i].Id)

				g.HopDistances[i][j] = 1
				g.HopDistances[j][i] = 1
				g.TravelTimes[i][j] = travelTime
				g.TravelTimes[j][i] = travelTime
			}
		}
	}

	// All-pairs shortest paths via Floyd-Warshall
	for k := 0; k < n; k++ {
		for i := 0; i < n; i++ {
			for j := 0; j < n; j++ {
				if g.HopDistances[i][k]+g.HopDistances[k][j] < g.HopDistances[i][j] {
					g.HopDistances[i][j] = g.HopDistances[i][k] + g.HopDistances[k][j]
				}
				if g.TravelTimes[i][k]+g.TravelTimes[k][j] < g.TravelTimes[i][j] {
					g.TravelTimes[i][j] = g.TravelTimes[i][k] + g.TravelTimes[k][j]
				}
			}
		}
	}

	return g
}

// GetTravelTime returns the shortest-path sailing time in seconds between two islands by index.
func (g *NavGraph) GetTravelTime(isleAIdx, isleBIdx int) float32 {
	if isleAIdx < 0 || isleAIdx >= len(g.Islands) || isleBIdx < 0 || isleBIdx >= len(g.Islands) {
		return 0
	}
	return g.TravelTimes[isleAIdx][isleBIdx]
}

// GetHopDistance returns the shortest-path hop count between two islands by index.
func (g *NavGraph) GetHopDistance(isleAIdx, isleBIdx int) int {
	if isleAIdx < 0 || isleAIdx >= len(g.Islands) || isleBIdx < 0 || isleBIdx >= len(g.Islands) {
		return 0
	}
	return g.HopDistances[isleAIdx][isleBIdx]
}

