package main

import (
	"context"
	"fmt"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/LCmaster/corsair-io/server/internal/app"
	"github.com/LCmaster/corsair-io/server/internal/config"
	"github.com/LCmaster/corsair-io/server/internal/httpapi"
	"github.com/LCmaster/corsair-io/server/internal/version"
)

func main() {
	app.LoadDotEnv(".env", "../.env")

	opts, err := app.ParseFlags(os.Args[1:])
	if err != nil {
		fmt.Fprintf(os.Stderr, "error parsing flags: %v\n", err)
		os.Exit(1)
	}

	if opts.ShowVersion {
		fmt.Printf("Corsair.io Server %s (commit: %s, protocol: v%d)\n",
			version.Version, version.Commit, version.ProtocolVersion)
		os.Exit(0)
	}

	logLevel, err := app.ParseLogLevel(opts.LogLevel)
	if err != nil {
		fmt.Fprintf(os.Stderr, "invalid log level: %v\n", err)
		os.Exit(1)
	}

	logger := app.SetupLogger(logLevel, os.Stdout)
	logger.Info("starting Corsair.io server",
		"version", version.Version,
		"protocol", version.ProtocolVersion,
		"addr", opts.Addr,
		"max_players", opts.MaxPlayers,
		"log_level", opts.LogLevel,
	)

	var sessionConfig *config.Session
	if opts.ConfigPath != "" {
		cfg, res, err := config.Load(opts.ConfigPath)
		if err != nil {
			logger.Error("failed to load config file", "path", opts.ConfigPath, "error", err)
			os.Exit(1)
		}
		if !res.Valid {
			logger.Error("configuration validation failed", "path", opts.ConfigPath)
			for _, vErr := range res.Errors {
				fmt.Fprintf(os.Stderr, "  - %s: %s\n", vErr.Path, vErr.Message)
			}
			os.Exit(1)
		}
		sessionConfig = cfg
	} else {
		logger.Info("no config file specified; generating procedural session")
		sessionConfig = config.Generate(time.Now().UnixNano())
	}

	logger.Info("session configuration loaded",
		"world_size", sessionConfig.WorldSize,
		"islands", len(sessionConfig.Islands),
		"commodities", len(sessionConfig.Commodities),
		"sandbars", len(sessionConfig.Sandbars),
		"floor_prices", sessionConfig.FloorPrices,
	)

	tokenSecret := []byte(os.Getenv("CORSAIR_TOKEN_SECRET"))
	if len(tokenSecret) == 0 {
		logger.Warn("CORSAIR_TOKEN_SECRET is not set; generating ephemeral random secret for development session")
		tokenSecret = []byte("corsair-dev-insecure-secret-key-32b")
	}

	server := httpapi.NewServer(httpapi.Config{
		Addr:          opts.Addr,
		Logger:        logger,
		SessionConfig: sessionConfig,
		TokenSecret:   tokenSecret,
		MaxPlayers:    opts.MaxPlayers,
	})

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	serverErr := make(chan error, 1)
	go func() {
		serverErr <- server.Start()
	}()

	select {
	case err := <-serverErr:
		if err != nil {
			logger.Error("server failed", "error", err)
			os.Exit(1)
		}
	case <-ctx.Done():
		logger.Info("shutdown signal received, closing gracefully...")
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()

		if err := server.Shutdown(shutdownCtx); err != nil {
			logger.Error("server shutdown error", "error", err)
		} else {
			logger.Info("server shutdown complete")
		}
	}
}
