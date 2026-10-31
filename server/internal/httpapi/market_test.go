package httpapi_test

import (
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

func TestMarketRoutesEndpoint(t *testing.T) {
	session := config.Generate(42)
	server := httpapi.NewServer(httpapi.Config{
		Addr:          ":8080",
		Logger:        slog.New(slog.NewTextHandler(io.Discard, nil)),
		SessionConfig: session,
		AllowedOrigin: "http://localhost:5173",
	})
	handler := server.Handler()

	t.Run("GET /api/market/routes returns 200 and routes", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/market/routes", nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d", rec.Code)
		}

		var res httpapi.MarketRoutesResponse
		if err := json.Unmarshal(rec.Body.Bytes(), &res); err != nil {
			t.Fatalf("failed to decode response: %v", err)
		}

		if res.TotalRoutes == 0 {
			t.Fatalf("expected trade routes to be generated, got 0")
		}
		if len(res.Routes) != res.TotalRoutes {
			t.Fatalf("expected len(routes) == totalRoutes, got %d vs %d", len(res.Routes), res.TotalRoutes)
		}
		if len(res.Islands) != 8 {
			t.Fatalf("expected 8 islands, got %d", len(res.Islands))
		}
		if len(res.RoundTripCircuits) == 0 {
			t.Fatalf("expected at least 1 round trip circuit, got 0")
		}

		// First route should have maximum profit
		if res.Routes[0].ProfitPerCrate <= 0 {
			t.Errorf("expected positive profit for first route")
		}
	})

	t.Run("GET /api/market/routes with horizon=short filter", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/market/routes?horizon=short", nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d", rec.Code)
		}

		var res httpapi.MarketRoutesResponse
		if err := json.Unmarshal(rec.Body.Bytes(), &res); err != nil {
			t.Fatalf("failed to decode response: %v", err)
		}

		for _, r := range res.Routes {
			if r.Horizon != "short" {
				t.Errorf("expected only short routes, got %s", r.Horizon)
			}
		}
	})

	t.Run("GET /api/market/routes with min_profit filter", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/market/routes?min_profit=60", nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d", rec.Code)
		}

		var res httpapi.MarketRoutesResponse
		if err := json.Unmarshal(rec.Body.Bytes(), &res); err != nil {
			t.Fatalf("failed to decode response: %v", err)
		}

		for _, r := range res.Routes {
			if r.ProfitPerCrate < 60 {
				t.Errorf("expected profit >= 60, got %d", r.ProfitPerCrate)
			}
		}
	})

	t.Run("GET /api/market/routes with format=text", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/market/routes?format=text", nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d", rec.Code)
		}
		body := rec.Body.String()
		if !strings.Contains(body, "CORSAIR.IO ACTIVE SESSION TRADE ROUTES") {
			t.Errorf("expected text header in response: %s", body)
		}
		if !strings.Contains(body, "TOP 2-WAY ROUND TRIP CIRCUITS") {
			t.Errorf("expected round trips section in text response")
		}
	})

	t.Run("POST /api/market/routes returns 405", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/api/market/routes", nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusMethodNotAllowed {
			t.Fatalf("expected 405, got %d", rec.Code)
		}
	})

	t.Run("GET /api/market/routes with no session returns 404", func(t *testing.T) {
		nilServer := httpapi.NewServer(httpapi.Config{
			Addr:   ":8080",
			Logger: slog.New(slog.NewTextHandler(io.Discard, nil)),
		})
		req := httptest.NewRequest(http.MethodGet, "/api/market/routes", nil)
		rec := httptest.NewRecorder()
		nilServer.Handler().ServeHTTP(rec, req)

		if rec.Code != http.StatusNotFound {
			t.Fatalf("expected 404, got %d", rec.Code)
		}
	})
}
