package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/LCmaster/corsair-io/server/internal/auth"
	"github.com/LCmaster/corsair-io/server/internal/config"
	"github.com/LCmaster/corsair-io/server/internal/sim"
	"github.com/LCmaster/corsair-io/server/internal/version"
	"github.com/LCmaster/corsair-io/server/internal/wsapi"
)

// Config configures the HTTP server.
type Config struct {
	Addr          string
	Logger        *slog.Logger
	SessionConfig *config.Session
	AllowedOrigin string
	TokenSecret   []byte
	MaxPlayers    int
}

// HealthResponse represents the payload returned by /api/health.
type HealthResponse struct {
	Status          string  `json:"status"`
	Version         string  `json:"version"`
	Commit          string  `json:"commit"`
	ProtocolVersion uint16  `json:"protocolVersion"`
	UptimeSeconds   float64 `json:"uptimeSeconds"`
	ActivePlayers   int     `json:"activePlayers"`
	MaxPlayers      int     `json:"maxPlayers"`
}

type rateLimiter struct {
	mu      sync.Mutex
	tokens  map[string]float64
	lastRef time.Time
	rate    float64 // tokens per second
	burst   float64
}

func newRateLimiter(rate, burst float64) *rateLimiter {
	return &rateLimiter{
		tokens:  make(map[string]float64),
		lastRef: time.Now(),
		rate:    rate,
		burst:   burst,
	}
}

func (rl *rateLimiter) allow(ip string) bool {
	rl.mu.Lock()
	defer rl.mu.Unlock()

	now := time.Now()
	elapsed := now.Sub(rl.lastRef).Seconds()
	rl.lastRef = now

	tokens, exists := rl.tokens[ip]
	if !exists {
		tokens = rl.burst
	}

	tokens += elapsed * rl.rate
	if tokens > rl.burst {
		tokens = rl.burst
	}

	if tokens >= 1.0 {
		tokens -= 1.0
		rl.tokens[ip] = tokens
		return true
	}

	rl.tokens[ip] = tokens
	return false
}

// Server wraps http.Server and handles routing and middleware.
type Server struct {
	addr          string
	startTime     time.Time
	logger        *slog.Logger
	mux           *http.ServeMux
	server        *http.Server
	sessionConfig *config.Session
	allowedOrigin string
	tokenSecret   []byte
	maxPlayers    int
	wsManager     *wsapi.Manager
	simManager    *sim.Manager
	limiter       *rateLimiter
	hmCache       *heightmapCache
}

// NewServer creates a new HTTP Server instance.
func NewServer(cfg Config) *Server {
	if cfg.Logger == nil {
		cfg.Logger = slog.Default()
	}
	if cfg.AllowedOrigin == "" {
		cfg.AllowedOrigin = "http://localhost:5173"
	}
	if len(cfg.TokenSecret) == 0 {
		cfg.TokenSecret = []byte("corsair-dev-insecure-secret-key-32b")
	}

	maxPlayers := 48
	if cfg.MaxPlayers > 0 {
		maxPlayers = cfg.MaxPlayers
	}

	var worldSize float32 = 8000
	if cfg.SessionConfig != nil && cfg.SessionConfig.WorldSize > 0 {
		worldSize = cfg.SessionConfig.WorldSize
	}
	simMgr := sim.NewManager(worldSize, sim.NewRealClock())
	simMgr.SetMaxPlayers(maxPlayers)
	simMgr.Start()

	wsMgr := wsapi.NewManager(wsapi.ManagerConfig{
		TokenSecret:   cfg.TokenSecret,
		SessionConfig: cfg.SessionConfig,
		SimManager:    simMgr,
		Logger:        cfg.Logger,
		AllowedOrigin: cfg.AllowedOrigin,
		MaxConns:      maxPlayers,
	})

	s := &Server{
		addr:          cfg.Addr,
		startTime:     time.Now(),
		logger:        cfg.Logger,
		mux:           http.NewServeMux(),
		sessionConfig: cfg.SessionConfig,
		allowedOrigin: cfg.AllowedOrigin,
		tokenSecret:   cfg.TokenSecret,
		maxPlayers:    maxPlayers,
		wsManager:     wsMgr,
		simManager:    simMgr,
		limiter:       newRateLimiter(5.0, 30.0), // 5 req/sec, burst 30
		hmCache:       newHeightmapCache(),
	}

	s.routes()
	return s
}

func (s *Server) routes() {
	s.mux.HandleFunc("/api/health", s.handleHealth)
	s.mux.HandleFunc("/api/auth/guest", s.handleAuthGuest)
	s.mux.HandleFunc("/api/config/current", s.handleConfigCurrent)
	s.mux.HandleFunc("/api/config/validate", s.handleConfigValidate)
	s.mux.HandleFunc("/api/markets", s.handleMarkets)
	s.mux.HandleFunc("/api/market", s.handleMarkets)
	s.mux.HandleFunc("/api/islands/", s.handleIslandResource)
	s.mux.HandleFunc("/api/sandbars/", s.handleSandbarResource)
	s.mux.HandleFunc("/api/world/manifest", s.handleWorldManifest)
	s.mux.Handle("/ws", s.wsManager)
}

// GuestAuthRequest defines the payload for POST /api/auth/guest.
type GuestAuthRequest struct {
	Name string `json:"name"`
}

// GuestAuthResponse defines the response returned by POST /api/auth/guest.
type GuestAuthResponse struct {
	Token            string `json:"token"`
	ExpiresInSeconds int    `json:"expiresInSeconds"`
}

func (s *Server) handleAuthGuest(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		w.Header().Set("Allow", http.MethodPost)
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	if s.wsManager != nil && s.wsManager.ActiveConnections() >= s.maxPlayers {
		http.Error(w, "server is full: maximum player limit reached", http.StatusServiceUnavailable)
		return
	}

	var req GuestAuthRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "invalid JSON payload", http.StatusBadRequest)
		return
	}

	trimmed, err := auth.ValidateGuestName(req.Name)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	claims := auth.Claims{
		Sub:  fmt.Sprintf("guest-%d", time.Now().UnixNano()),
		Name: trimmed,
		Role: "guest",
		Exp:  time.Now().Add(60 * time.Second).Unix(),
	}

	token, err := auth.Sign(claims, s.tokenSecret)
	if err != nil {
		http.Error(w, "failed to generate token", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(GuestAuthResponse{
		Token:            token,
		ExpiresInSeconds: 60,
	})
}

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.Header().Set("Allow", http.MethodGet)
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	uptime := time.Since(s.startTime).Seconds()
	activePlayers := 0
	if s.wsManager != nil {
		activePlayers = s.wsManager.ActiveConnections()
	}
	res := HealthResponse{
		Status:          "ok",
		Version:         version.Version,
		Commit:          version.Commit,
		ProtocolVersion: version.ProtocolVersion,
		UptimeSeconds:   uptime,
		ActivePlayers:   activePlayers,
		MaxPlayers:      s.maxPlayers,
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(res)
}

func (s *Server) handleConfigCurrent(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.Header().Set("Allow", http.MethodGet)
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	if s.sessionConfig == nil {
		http.Error(w, "no active session configuration", http.StatusNotFound)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(s.sessionConfig)
}

func (s *Server) handleConfigValidate(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		w.Header().Set("Allow", http.MethodPost)
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	contentType := r.Header.Get("Content-Type")
	if !strings.HasPrefix(contentType, "application/json") {
		http.Error(w, "Content-Type must be application/json", http.StatusUnsupportedMediaType)
		return
	}

	// 1 MiB body limit
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	body, err := io.ReadAll(r.Body)
	if err != nil {
		var maxBytesErr *http.MaxBytesError
		if errors.As(err, &maxBytesErr) {
			http.Error(w, "request payload exceeds 1 MiB", http.StatusRequestEntityTooLarge)
			return
		}
		http.Error(w, "failed to read request body", http.StatusBadRequest)
		return
	}

	// Validate JSON syntax first
	if !json.Valid(body) {
		http.Error(w, "invalid JSON payload", http.StatusBadRequest)
		return
	}

	_, result := config.Parse(body)
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(result)
}

// Handler returns the root HTTP handler wrapped in middleware.
func (s *Server) Handler() http.Handler {
	var h http.Handler = s.mux
	h = s.rateLimitMiddleware(h)
	h = s.corsMiddleware(h)
	h = s.loggingMiddleware(h)
	h = s.recoveryMiddleware(h)
	return h
}

func (s *Server) corsMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin != "" && (origin == s.allowedOrigin || s.allowedOrigin == "*") {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
		}

		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}

		next.ServeHTTP(w, r)
	})
}

func (s *Server) rateLimitMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		host, _, err := net.SplitHostPort(r.RemoteAddr)
		if err != nil {
			host = r.RemoteAddr
		}
		if !s.limiter.allow(host) {
			http.Error(w, "rate limit exceeded", http.StatusTooManyRequests)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (s *Server) recoveryMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if rec := recover(); rec != nil {
				s.logger.Error("panic recovered",
					"panic", rec,
					"path", r.URL.Path,
					"method", r.Method,
				)
				http.Error(w, "internal server error", http.StatusInternalServerError)
			}
		}()
		next.ServeHTTP(w, r)
	})
}

func (s *Server) loggingMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		next.ServeHTTP(w, r)
		duration := time.Since(start)

		s.logger.Debug("http request",
			"method", r.Method,
			"path", r.URL.Path,
			"remote", r.RemoteAddr,
			"duration_ms", duration.Milliseconds(),
		)
	})
}

// Start runs the HTTP server. It blocks until Shutdown is called or an error occurs.
func (s *Server) Start() error {
	s.server = &http.Server{
		Addr:              s.addr,
		Handler:           s.Handler(),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      15 * time.Second,
		IdleTimeout:       60 * time.Second,
		MaxHeaderBytes:    1 << 20, // 1 MB
	}

	s.logger.Info("http server listening", "addr", s.addr)
	if err := s.server.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		return fmt.Errorf("http server failed: %w", err)
	}
	return nil
}

// Shutdown gracefully shuts down the server.
func (s *Server) Shutdown(ctx context.Context) error {
	if s.simManager != nil {
		s.simManager.Stop()
	}
	if s.wsManager != nil {
		s.wsManager.CloseAll()
	}
	if s.server != nil {
		return s.server.Shutdown(ctx)
	}
	return nil
}

// SimManager returns the simulation manager instance.
func (s *Server) SimManager() *sim.Manager {
	return s.simManager
}
