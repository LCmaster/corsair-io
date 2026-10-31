package httpapi_test

import (
	"bytes"
	"encoding/json"
	"image/png"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/config"
	"github.com/LCmaster/corsair-io/server/internal/httpapi"
)

func TestIslandResourcesEndpoint(t *testing.T) {
	session := config.Generate(42)
	server := httpapi.NewServer(httpapi.Config{
		Addr:          ":8080",
		Logger:        slog.New(slog.NewTextHandler(io.Discard, nil)),
		SessionConfig: session,
		AllowedOrigin: "http://localhost:5173",
	})
	handler := server.Handler()

	t.Run("GET /api/islands/1/geometry returns 200 and polygons", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/islands/1/geometry", nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d", rec.Code)
		}

		var geo httpapi.IslandGeometryResponse
		if err := json.Unmarshal(rec.Body.Bytes(), &geo); err != nil {
			t.Fatalf("failed to decode geometry JSON: %v", err)
		}

		if geo.Id != 1 {
			t.Errorf("expected island ID 1, got %d", geo.Id)
		}
		if len(geo.Coastline) != 32 {
			t.Errorf("expected 32 coastline vertices, got %d", len(geo.Coastline))
		}
		if len(geo.Boundary) != 32 {
			t.Errorf("expected 32 boundary vertices, got %d", len(geo.Boundary))
		}
	})

	t.Run("GET /api/islands/1/heightmap returns 200 and 16-bit PNG", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/islands/1/heightmap", nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d", rec.Code)
		}

		contentType := rec.Header().Get("Content-Type")
		if contentType != "image/png" {
			t.Errorf("expected Content-Type image/png, got %s", contentType)
		}
		if rec.Header().Get("X-Heightmap-Resolution") != "128" {
			t.Errorf("expected resolution header 128, got %s", rec.Header().Get("X-Heightmap-Resolution"))
		}

		img, err := png.Decode(bytes.NewReader(rec.Body.Bytes()))
		if err != nil {
			t.Fatalf("failed to decode heightmap PNG: %v", err)
		}
		bounds := img.Bounds()
		if bounds.Dx() != 128 || bounds.Dy() != 128 {
			t.Errorf("expected 128x128 image, got %dx%d", bounds.Dx(), bounds.Dy())
		}
	})

	t.Run("GET /api/islands/1/heightmap?format=raw returns 200 and binary float32 array", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/islands/1/heightmap?format=raw", nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d", rec.Code)
		}

		contentType := rec.Header().Get("Content-Type")
		if contentType != "application/octet-stream" {
			t.Errorf("expected application/octet-stream, got %s", contentType)
		}

		expectedBytes := 128 * 128 * 4
		if rec.Body.Len() != expectedBytes {
			t.Errorf("expected %d bytes, got %d", expectedBytes, rec.Body.Len())
		}
	})

	t.Run("GET /api/islands/999/geometry returns 404 for unknown island", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/islands/999/geometry", nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusNotFound {
			t.Fatalf("expected 404, got %d", rec.Code)
		}
	})

	t.Run("GET /api/islands/1/invalid_resource returns 404", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/islands/1/invalid_resource", nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusNotFound {
			t.Fatalf("expected 404, got %d", rec.Code)
		}
	})
}

