package httpapi

import (
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestHealthEndpoint(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	srv := NewServer(Config{
		Addr:   ":0",
		Logger: logger,
	})

	req := httptest.NewRequest(http.MethodGet, "/api/health", nil)
	rec := httptest.NewRecorder()

	srv.Handler().ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", rec.Code)
	}

	var res HealthResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &res); err != nil {
		t.Fatalf("failed to decode response: %v", err)
	}

	if res.Status != "ok" {
		t.Errorf("expected status ok, got %q", res.Status)
	}
	if res.Version == "" {
		t.Errorf("expected non-empty version")
	}
	if res.ProtocolVersion != 1 {
		t.Errorf("expected protocolVersion 1, got %d", res.ProtocolVersion)
	}
	if res.MaxPlayers != 48 {
		t.Errorf("expected default MaxPlayers 48, got %d", res.MaxPlayers)
	}
	if res.ActivePlayers != 0 {
		t.Errorf("expected ActivePlayers 0, got %d", res.ActivePlayers)
	}
}

func TestHealthEndpoint_MethodNotAllowed(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	srv := NewServer(Config{
		Addr:   ":0",
		Logger: logger,
	})

	for _, method := range []string{http.MethodPost, http.MethodPut, http.MethodDelete} {
		req := httptest.NewRequest(method, "/api/health", nil)
		rec := httptest.NewRecorder()

		srv.Handler().ServeHTTP(rec, req)

		if rec.Code != http.StatusMethodNotAllowed {
			t.Errorf("expected status 405 for %s, got %d", method, rec.Code)
		}
	}
}

func TestPanicRecoveryMiddleware(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	srv := NewServer(Config{
		Addr:   ":0",
		Logger: logger,
	})

	// Add a route that panics
	srv.mux.HandleFunc("/api/panic", func(w http.ResponseWriter, r *http.Request) {
		panic("simulated disaster")
	})

	req := httptest.NewRequest(http.MethodGet, "/api/panic", nil)
	rec := httptest.NewRecorder()

	srv.Handler().ServeHTTP(rec, req)

	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("expected status 500 on panic, got %d", rec.Code)
	}
}

func TestHealthEndpoint_CustomMaxPlayers(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	srv := NewServer(Config{
		Addr:       ":0",
		Logger:     logger,
		MaxPlayers: 64,
	})

	req := httptest.NewRequest(http.MethodGet, "/api/health", nil)
	rec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(rec, req)

	var res HealthResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &res); err != nil {
		t.Fatalf("failed to decode response: %v", err)
	}

	if res.MaxPlayers != 64 {
		t.Errorf("expected MaxPlayers 64, got %d", res.MaxPlayers)
	}
}

func TestMaxPlayers_FullRejection(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	srv := NewServer(Config{
		Addr:       ":0",
		Logger:     logger,
		MaxPlayers: 1, // Cap at 1 player
	})

	// Manually set maxPlayers to 0 to simulate full server
	srv.maxPlayers = 0

	req := httptest.NewRequest(http.MethodPost, "/api/auth/guest", strings.NewReader(`{"name":"Captain Jack"}`))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()

	srv.Handler().ServeHTTP(rec, req)

	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected status 503 when full, got %d", rec.Code)
	}
	if !strings.Contains(rec.Body.String(), "server is full") {
		t.Fatalf("expected 'server is full' in error, got %q", rec.Body.String())
	}
}
