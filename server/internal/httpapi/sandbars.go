package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"github.com/LCmaster/corsair-io/server/internal/config"
)

// SandbarGeometryResponse represents the complete shape-aware geometry for a sandbar.
type SandbarGeometryResponse struct {
	Id        uint8        `json:"id"`
	X         float32      `json:"x"`
	Z         float32      `json:"z"`
	Radius    float32      `json:"radius"`
	Archetype string       `json:"archetype,omitempty"`
	Polygon   [][2]float32 `json:"polygon"`
}

func (s *Server) handleSandbarResource(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	if s.sessionConfig == nil {
		http.Error(w, "no active session configuration", http.StatusNotFound)
		return
	}

	// Route path: /api/sandbars/{id}/geometry or /api/sandbars/{id}
	path := strings.TrimPrefix(r.URL.Path, "/api/sandbars/")
	parts := strings.Split(path, "/")
	if len(parts) == 0 || parts[0] == "" {
		http.Error(w, "invalid sandbar resource path, expected /api/sandbars/{id}/geometry", http.StatusBadRequest)
		return
	}

	idVal, err := strconv.Atoi(parts[0])
	if err != nil || idVal <= 0 {
		http.Error(w, "invalid sandbar ID", http.StatusBadRequest)
		return
	}
	sbId := uint8(idVal)

	var targetSandbar *config.Sandbar
	for i := range s.sessionConfig.Sandbars {
		if s.sessionConfig.Sandbars[i].Id == sbId {
			targetSandbar = &s.sessionConfig.Sandbars[i]
			break
		}
	}

	if targetSandbar == nil {
		http.Error(w, fmt.Sprintf("sandbar %d not found", sbId), http.StatusNotFound)
		return
	}

	poly := targetSandbar.Polygon
	if len(poly) == 0 {
		poly = config.GenerateOrganicSandbarPolygon(targetSandbar.Radius, 0, int64(targetSandbar.Id)*1013904223)
	}

	res := SandbarGeometryResponse{
		Id:        targetSandbar.Id,
		X:         targetSandbar.X,
		Z:         targetSandbar.Z,
		Radius:    targetSandbar.Radius,
		Archetype: targetSandbar.Archetype,
		Polygon:   poly,
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(res)
}

