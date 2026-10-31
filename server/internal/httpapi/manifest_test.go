package httpapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/config"
)

func TestManifest_Endpoint(t *testing.T) {
	cfg := config.Generate(42)
	server := NewServer(Config{
		SessionConfig: cfg,
	})

	// 1. Initial GET
	req := httptest.NewRequest(http.MethodGet, "/api/world/manifest", nil)
	rr := httptest.NewRecorder()
	server.mux.ServeHTTP(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("expected HTTP 200, got %d", rr.Code)
	}

	etag := rr.Header().Get("ETag")
	if etag == "" {
		t.Fatalf("expected ETag header in manifest response")
	}

	var manifest WorldManifestResponse
	if err := json.Unmarshal(rr.Body.Bytes(), &manifest); err != nil {
		t.Fatalf("failed to decode manifest response: %v", err)
	}

	if len(manifest.Islands) == 0 {
		t.Fatalf("expected manifest to contain islands, got 0")
	}
	if len(manifest.Sandbars) == 0 {
		t.Fatalf("expected manifest to contain sandbars, got 0")
	}

	// Verify coastline and boundary polygons are present
	firstIsland := manifest.Islands[0]
	if len(firstIsland.Coastline) != 32 {
		t.Errorf("expected 32 coastline vertices, got %d", len(firstIsland.Coastline))
	}
	if len(firstIsland.Boundary) < 32 {
		t.Errorf("expected >= 32 boundary vertices, got %d", len(firstIsland.Boundary))
	}

	// Verify sandbar bathymetry and polygon
	firstSandbar := manifest.Sandbars[0]
	if len(firstSandbar.Polygon) != 32 {
		t.Errorf("expected 32 sandbar polygon vertices, got %d", len(firstSandbar.Polygon))
	}
	if firstSandbar.CrestDepth != -0.75 || firstSandbar.EdgeDepth != -2.50 {
		t.Errorf("unexpected sandbar bathymetry: crest %f, edge %f", firstSandbar.CrestDepth, firstSandbar.EdgeDepth)
	}

	// 2. Conditional GET with matching ETag -> HTTP 304 Not Modified
	reqCached := httptest.NewRequest(http.MethodGet, "/api/world/manifest", nil)
	reqCached.Header.Set("If-None-Match", etag)
	rrCached := httptest.NewRecorder()
	server.mux.ServeHTTP(rrCached, reqCached)

	if rrCached.Code != http.StatusNotModified {
		t.Fatalf("expected HTTP 304 Not Modified, got %d", rrCached.Code)
	}
}
