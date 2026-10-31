package httpapi

import (
	"encoding/json"
	"fmt"
	"math/rand/v2"
	"net/http"
	"strconv"
	"strings"
	"sync"

	"github.com/LCmaster/corsair-io/server/internal/config"
)

// IslandGeometryResponse represents the complete shape-aware geometry for an island.
type IslandGeometryResponse struct {
	Id         uint8        `json:"id"`
	Name       string       `json:"name"`
	X          float32      `json:"x"`
	Z          float32      `json:"z"`
	Radius     float32      `json:"radius"`
	DockRadius float32      `json:"dockRadius"`
	Coastline  [][2]float32 `json:"coastline"`
	Boundary   [][2]float32 `json:"boundary"`
}

type heightmapCache struct {
	mu    sync.RWMutex
	grids map[uint8]*config.HeightmapGrid
}

func newHeightmapCache() *heightmapCache {
	return &heightmapCache{
		grids: make(map[uint8]*config.HeightmapGrid),
	}
}

func (c *heightmapCache) getOrGenerate(isle config.Island) *config.HeightmapGrid {
	c.mu.RLock()
	grid, exists := c.grids[isle.Id]
	c.mu.RUnlock()
	if exists {
		return grid
	}

	c.mu.Lock()
	defer c.mu.Unlock()
	if grid, exists := c.grids[isle.Id]; exists {
		return grid
	}

	// Deterministic spine generation for this island
	rng := rand.New(rand.NewPCG(uint64(int64(isle.Id)*10007), 0xCAFEF00D))
	profile := config.GenerateSpineProfile(isle.Id, isle.Radius, rng)
	grid = config.GenerateIslandHeightmap(isle.Id, isle.Radius, int64(isle.Id)*73856093, profile)
	c.grids[isle.Id] = grid
	return grid
}

func (s *Server) handleIslandResource(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	if s.sessionConfig == nil {
		http.Error(w, "no active session configuration", http.StatusNotFound)
		return
	}

	// Route path: /api/islands/{id}/{resource}
	// e.g. /api/islands/1/heightmap or /api/islands/1/geometry
	path := strings.TrimPrefix(r.URL.Path, "/api/islands/")
	parts := strings.Split(path, "/")
	if len(parts) < 2 {
		http.Error(w, "invalid island resource path, expected /api/islands/{id}/{geometry|heightmap}", http.StatusBadRequest)
		return
	}

	idVal, err := strconv.Atoi(parts[0])
	if err != nil || idVal <= 0 {
		http.Error(w, "invalid island ID", http.StatusBadRequest)
		return
	}
	isleId := uint8(idVal)
	resource := strings.ToLower(parts[1])

	var targetIsland *config.Island
	for i := range s.sessionConfig.Islands {
		if s.sessionConfig.Islands[i].Id == isleId {
			targetIsland = &s.sessionConfig.Islands[i]
			break
		}
	}

	if targetIsland == nil {
		http.Error(w, fmt.Sprintf("island %d not found", isleId), http.StatusNotFound)
		return
	}

	switch resource {
	case "geometry":
		res := IslandGeometryResponse{
			Id:         targetIsland.Id,
			Name:       targetIsland.Name,
			X:          targetIsland.X,
			Z:          targetIsland.Z,
			Radius:     targetIsland.Radius,
			DockRadius: targetIsland.DockRadius,
			Coastline:  targetIsland.Coastline,
			Boundary:   targetIsland.Boundary,
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(res)

	case "heightmap":
		grid := s.hmCache.getOrGenerate(*targetIsland)
		format := strings.ToLower(r.URL.Query().Get("format"))

		if format == "raw" || format == "binary" {
			// Little-endian Float32 byte stream for high-performance direct WebGL buffer consumption
			rawBytes := grid.ToRawFloat32()
			w.Header().Set("Content-Type", "application/octet-stream")
			w.Header().Set("X-Heightmap-Resolution", strconv.Itoa(grid.Resolution))
			w.Header().Set("X-Heightmap-Extent", fmt.Sprintf("%.2f", grid.Extent))
			w.Header().Set("X-Heightmap-MinH", fmt.Sprintf("%.2f", grid.MinH))
			w.Header().Set("X-Heightmap-MaxH", fmt.Sprintf("%.2f", grid.MaxH))
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write(rawBytes)
			return
		}

		// Default: 16-bit grayscale PNG
		pngBytes, err := grid.ToPNG16()
		if err != nil {
			http.Error(w, "failed to encode PNG heightmap", http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "image/png")
		w.Header().Set("X-Heightmap-Resolution", strconv.Itoa(grid.Resolution))
		w.Header().Set("X-Heightmap-Extent", fmt.Sprintf("%.2f", grid.Extent))
		w.Header().Set("X-Heightmap-MinH", fmt.Sprintf("%.2f", grid.MinH))
		w.Header().Set("X-Heightmap-MaxH", fmt.Sprintf("%.2f", grid.MaxH))
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(pngBytes)

	default:
		http.Error(w, fmt.Sprintf("unknown island resource '%s'", resource), http.StatusNotFound)
	}
}

