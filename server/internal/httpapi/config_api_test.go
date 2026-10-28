package httpapi_test

import (
	"bytes"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/config"
	"github.com/LCmaster/corsair-io/server/internal/httpapi"
)

func TestConfigEndpoints(t *testing.T) {
	session := config.Generate(42)
	server := httpapi.NewServer(httpapi.Config{
		Addr:          ":8080",
		Logger:        slog.New(slog.NewTextHandler(io.Discard, nil)),
		SessionConfig: session,
		AllowedOrigin: "http://localhost:5173",
	})

	handler := server.Handler()

	t.Run("GET /api/config/current", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/config/current", nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d", rec.Code)
		}
		var curr config.Session
		if err := json.Unmarshal(rec.Body.Bytes(), &curr); err != nil {
			t.Fatalf("failed to parse response: %v", err)
		}
		if curr.WorldSize != session.WorldSize || len(curr.Islands) != len(session.Islands) {
			t.Fatalf("returned session mismatch")
		}
		if len(curr.FloorPrices) == 0 {
			t.Fatalf("expected floorPrices in current session response")
		}
	})

	t.Run("POST /api/config/validate valid body", func(t *testing.T) {
		body, _ := json.Marshal(session)
		req := httptest.NewRequest(http.MethodPost, "/api/config/validate", bytes.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d", rec.Code)
		}
		var res config.ValidationResult
		if err := json.Unmarshal(rec.Body.Bytes(), &res); err != nil {
			t.Fatalf("failed to parse: %v", err)
		}
		if !res.Valid || len(res.Errors) > 0 {
			t.Fatalf("expected valid: true, got %+v", res)
		}
		if len(res.FloorPrices) == 0 {
			t.Fatalf("expected floor prices returned")
		}
	})

	t.Run("POST /api/config/validate invalid body returns 200 with errors", func(t *testing.T) {
		invalidCfg := *session
		invalidCfg.WorldSize = 500 // too small
		body, _ := json.Marshal(invalidCfg)

		req := httptest.NewRequest(http.MethodPost, "/api/config/validate", bytes.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200 for validation failure, got %d", rec.Code)
		}
		var res config.ValidationResult
		if err := json.Unmarshal(rec.Body.Bytes(), &res); err != nil {
			t.Fatalf("failed to parse: %v", err)
		}
		if res.Valid || len(res.Errors) == 0 {
			t.Fatalf("expected valid: false with errors, got %+v", res)
		}
	})

	t.Run("POST /api/config/validate malformed JSON returns 400", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/api/config/validate", strings.NewReader("not a json"))
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusBadRequest {
			t.Fatalf("expected 400, got %d", rec.Code)
		}
	})

	t.Run("POST /api/config/validate missing content type returns 415", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/api/config/validate", strings.NewReader("{}"))
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusUnsupportedMediaType {
			t.Fatalf("expected 415, got %d", rec.Code)
		}
	})

	t.Run("POST /api/config/validate body > 1 MiB returns 413", func(t *testing.T) {
		largeBody := bytes.Repeat([]byte("a"), 1024*1024+10)
		req := httptest.NewRequest(http.MethodPost, "/api/config/validate", bytes.NewReader(largeBody))
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusRequestEntityTooLarge {
			t.Fatalf("expected 413, got %d", rec.Code)
		}
	})

	t.Run("CORS headers for allowed origin", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodOptions, "/api/config/current", nil)
		req.Header.Set("Origin", "http://localhost:5173")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusNoContent && rec.Code != http.StatusOK {
			t.Fatalf("expected 200 or 204 for OPTIONS, got %d", rec.Code)
		}
		if rec.Header().Get("Access-Control-Allow-Origin") != "http://localhost:5173" {
			t.Fatalf("expected CORS origin header, got %q", rec.Header().Get("Access-Control-Allow-Origin"))
		}
	})

	t.Run("Rate limit exceeded returns 429", func(t *testing.T) {
		// Exhaust burst of 30 tokens
		for i := 0; i < 35; i++ {
			req := httptest.NewRequest(http.MethodGet, "/api/config/current", nil)
			req.RemoteAddr = "192.168.1.100:12345"
			rec := httptest.NewRecorder()
			handler.ServeHTTP(rec, req)
			if i >= 30 && rec.Code == http.StatusTooManyRequests {
				// Hit rate limit as expected
				return
			}
		}
		t.Fatal("expected 429 rate limit to trigger")
	})
}
