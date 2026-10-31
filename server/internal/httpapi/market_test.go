package httpapi_test

import (
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/config"
	"github.com/LCmaster/corsair-io/server/internal/httpapi"
)

func TestMarketsEndpoint(t *testing.T) {
	session := config.Generate(42)
	server := httpapi.NewServer(httpapi.Config{
		Addr:          ":8080",
		Logger:        slog.New(slog.NewTextHandler(io.Discard, nil)),
		SessionConfig: session,
		AllowedOrigin: "http://localhost:5173",
	})
	handler := server.Handler()

	t.Run("GET /api/markets returns 200 and markets array", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/markets", nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d", rec.Code)
		}

		var markets []httpapi.Market
		if err := json.Unmarshal(rec.Body.Bytes(), &markets); err != nil {
			t.Fatalf("failed to decode response: %v", err)
		}

		if len(markets) != 8 {
			t.Fatalf("expected 8 markets, got %d", len(markets))
		}

		for _, m := range markets {
			if m.Id == 0 || m.Name == "" {
				t.Errorf("expected valid market id and name, got %d %s", m.Id, m.Name)
			}
			if len(m.Catalog) != 10 {
				t.Errorf("expected 10 items in catalog for market %s, got %d", m.Name, len(m.Catalog))
			}
			for _, item := range m.Catalog {
				if item.Name == "" {
					t.Errorf("expected commodity name for item %d in market %s", item.Id, m.Name)
				}
				if item.Price <= 0 {
					t.Errorf("expected positive price for item %d in market %s, got %d", item.Id, m.Name, item.Price)
				}
				if item.DefaultPrice <= 0 {
					t.Errorf("expected positive defaultPrice for item %d in market %s, got %d", item.Id, m.Name, item.DefaultPrice)
				}
			}
		}
	})

	t.Run("GET /api/market alias also works", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/market", nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d", rec.Code)
		}

		var markets []httpapi.Market
		if err := json.Unmarshal(rec.Body.Bytes(), &markets); err != nil {
			t.Fatalf("failed to decode response: %v", err)
		}

		if len(markets) != 8 {
			t.Fatalf("expected 8 markets, got %d", len(markets))
		}
	})

	t.Run("POST /api/markets returns 405", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/api/markets", nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusMethodNotAllowed {
			t.Fatalf("expected 405, got %d", rec.Code)
		}
	})

	t.Run("GET /api/markets with no session returns 404", func(t *testing.T) {
		nilServer := httpapi.NewServer(httpapi.Config{
			Addr:   ":8080",
			Logger: slog.New(slog.NewTextHandler(io.Discard, nil)),
		})
		req := httptest.NewRequest(http.MethodGet, "/api/markets", nil)
		rec := httptest.NewRecorder()
		nilServer.Handler().ServeHTTP(rec, req)

		if rec.Code != http.StatusNotFound {
			t.Fatalf("expected 404, got %d", rec.Code)
		}
	})
}
