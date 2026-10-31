package httpapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/config"
)

func TestSandbarGeometryEndpoint(t *testing.T) {
	cfg := &config.Session{
		Sandbars: []config.Sandbar{
			{
				Id:      1,
				X:       500,
				Z:       600,
				Radius:  110,
				Polygon: config.GenerateOrganicSandbarPolygon(110, 0.2, 100),
			},
		},
	}

	server := NewServer(Config{
		Addr:          ":8080",
		SessionConfig: cfg,
	})

	// Valid GET request
	req := httptest.NewRequest(http.MethodGet, "/api/sandbars/1/geometry", nil)
	rr := httptest.NewRecorder()
	server.mux.ServeHTTP(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", rr.Code)
	}

	var res SandbarGeometryResponse
	if err := json.Unmarshal(rr.Body.Bytes(), &res); err != nil {
		t.Fatalf("failed to decode response: %v", err)
	}

	if res.Id != 1 || res.X != 500 || res.Z != 600 || res.Radius != 110 {
		t.Fatalf("unexpected sandbar response data: %+v", res)
	}

	if len(res.Polygon) != 32 {
		t.Fatalf("expected 32 points in polygon, got %d", len(res.Polygon))
	}

	// 404 for non-existent sandbar
	req404 := httptest.NewRequest(http.MethodGet, "/api/sandbars/99/geometry", nil)
	rr404 := httptest.NewRecorder()
	server.mux.ServeHTTP(rr404, req404)

	if rr404.Code != http.StatusNotFound {
		t.Fatalf("expected status 404, got %d", rr404.Code)
	}
}
