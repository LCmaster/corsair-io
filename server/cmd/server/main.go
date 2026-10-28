package main

import (
	"context"
	"fmt"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/LCmaster/corsair-io/server/internal/app"
	"github.com/LCmaster/corsair-io/server/internal/httpapi"
	"github.com/LCmaster/corsair-io/server/internal/version"
)

func main() {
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
		"log_level", opts.LogLevel,
	)

	server := httpapi.NewServer(httpapi.Config{
		Addr:   opts.Addr,
		Logger: logger,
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
