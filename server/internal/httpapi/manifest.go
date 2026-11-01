package httpapi

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"

	"github.com/LCmaster/corsair-io/server/internal/config"
	"github.com/LCmaster/corsair-io/server/internal/sim/spatial"
)

// IslandManifestEntry defines an authoritative island for navigation, docking, and client terrain synthesis.
type IslandManifestEntry struct {
	ID         uint8        `json:"id"`
	Name       string       `json:"name"`
	X          float32      `json:"x"`
	Z          float32      `json:"z"`
	Radius     float32      `json:"radius"`
	DockRadius float32      `json:"dockRadius"`
	Archetype  string       `json:"archetype,omitempty"`
	Seed       int64        `json:"seed,omitempty"`
	Coastline  [][2]float32 `json:"coastline"`
	Boundary   [][2]float32 `json:"boundary"`
}

// SandbarManifestEntry defines an authoritative sandbar with footprint polygon and bathymetry descriptors.
type SandbarManifestEntry struct {
	ID         uint8        `json:"id"`
	X          float32      `json:"x"`
	Z          float32      `json:"z"`
	Radius     float32      `json:"radius"`
	Archetype  string       `json:"archetype,omitempty"`
	Seed       int64        `json:"seed,omitempty"`
	CrestDepth float32      `json:"crestDepth"`
	EdgeDepth  float32      `json:"edgeDepth"`
	Polygon    [][2]float32 `json:"polygon"`
}

// WorldManifestResponse represents the single unified world description payload.
type WorldManifestResponse struct {
	Version          int                    `json:"version"`
	WorldSeed        int64                  `json:"worldSeed"`
	WorldSize        float32                `json:"worldSize"`
	GeneratorVersion int                    `json:"generatorVersion"`
	Islands          []IslandManifestEntry  `json:"islands"`
	Sandbars         []SandbarManifestEntry `json:"sandbars"`
}

// handleWorldManifest handles GET /api/world/manifest.
// Returns all island and sandbar descriptors, authoritative collision/docking polygons, and bathymetry in a single call.
func (s *Server) handleWorldManifest(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	var worldSize float32 = 8000
	if s.sessionConfig != nil && s.sessionConfig.WorldSize > 0 {
		worldSize = s.sessionConfig.WorldSize
	}

	var islands []config.Island
	if s.sessionConfig != nil && len(s.sessionConfig.Islands) > 0 {
		islands = s.sessionConfig.Islands
	} else if s.simManager != nil && s.simManager.World() != nil {
		islands = s.simManager.World().Islands()
	}

	var sandbars []config.Sandbar
	if s.sessionConfig != nil && len(s.sessionConfig.Sandbars) > 0 {
		sandbars = s.sessionConfig.Sandbars
	}

	manifestIslands := make([]IslandManifestEntry, len(islands))
	for i, isl := range islands {
		coastline := isl.Coastline
		boundary := isl.Boundary
		if len(boundary) == 0 && len(coastline) > 0 {
			dockRadius := isl.DockRadius
			if dockRadius <= isl.Radius {
				dockRadius = isl.Radius + 50.0
			}
			boundary = spatial.ExpandPolygon(coastline, dockRadius-isl.Radius)
		}

		manifestIslands[i] = IslandManifestEntry{
			ID:         isl.Id,
			Name:       isl.Name,
			X:          isl.X,
			Z:          isl.Z,
			Radius:     isl.Radius,
			DockRadius: isl.DockRadius,
			Archetype:  isl.Archetype,
			Seed:       int64(isl.Id) * 0x9e3779b9,
			Coastline:  coastline,
			Boundary:   boundary,
		}
	}

	manifestSandbars := make([]SandbarManifestEntry, len(sandbars))
	for i, sb := range sandbars {
		poly := sb.Polygon
		if len(poly) == 0 {
			poly = config.GenerateOrganicSandbarPolygon(sb.Radius, 0.0, int64(sb.Id)*0x5A17D8A2)
		}

		manifestSandbars[i] = SandbarManifestEntry{
			ID:         sb.Id,
			X:          sb.X,
			Z:          sb.Z,
			Radius:     sb.Radius,
			Archetype:  sb.Archetype,
			Seed:       int64(sb.Id) * 0x85ebca6b,
			CrestDepth: -0.75,
			EdgeDepth:  -2.50,
			Polygon:    poly,
		}
	}

	manifest := WorldManifestResponse{
		Version:          1,
		WorldSeed:        0x1337C0DE,
		WorldSize:        worldSize,
		GeneratorVersion: 2,
		Islands:          manifestIslands,
		Sandbars:         manifestSandbars,
	}

	data, err := json.Marshal(manifest)
	if err != nil {
		s.logger.Error("failed to serialize world manifest", "error", err)
		http.Error(w, "internal server error", http.StatusInternalServerError)
		return
	}

	// Compute ETag
	hash := sha256.Sum256(data)
	etag := `"` + hex.EncodeToString(hash[:16]) + `"`

	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("ETag", etag)
	w.Header().Set("Cache-Control", "public, max-age=3600, immutable")

	if match := r.Header.Get("If-None-Match"); match == etag {
		w.WriteHeader(http.StatusNotModified)
		return
	}

	w.WriteHeader(http.StatusOK)
	if r.Method != http.MethodHead {
		w.Write(data)
	}
}
