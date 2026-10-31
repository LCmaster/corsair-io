package app

import (
	"flag"
	"io"
	"os"
	"strconv"
)

// Options holds runtime command line and environment options.
type Options struct {
	Addr        string
	LogLevel    string
	ConfigPath  string
	ShowVersion bool
	MaxPlayers  int
}

// ParseFlags parses flags from args with environment variable fallbacks.
func ParseFlags(args []string) (*Options, error) {
	fs := flag.NewFlagSet("corsair-server", flag.ContinueOnError)
	fs.SetOutput(io.Discard)

	defaultAddr := ":8080"
	if env := os.Getenv("CORSAIR_ADDR"); env != "" {
		defaultAddr = env
	}

	defaultLogLevel := "info"
	if env := os.Getenv("CORSAIR_LOG_LEVEL"); env != "" {
		defaultLogLevel = env
	}

	defaultConfig := ""
	if env := os.Getenv("CORSAIR_CONFIG"); env != "" {
		defaultConfig = env
	}

	defaultMaxPlayers := 48
	if env := os.Getenv("CORSAIR_MAX_PLAYERS"); env != "" {
		if val, err := strconv.Atoi(env); err == nil && val > 0 {
			defaultMaxPlayers = val
		}
	} else if env := os.Getenv("MAX_PLAYERS"); env != "" {
		if val, err := strconv.Atoi(env); err == nil && val > 0 {
			defaultMaxPlayers = val
		}
	}

	opts := &Options{}
	fs.StringVar(&opts.Addr, "addr", defaultAddr, "server listen address (e.g. :8080)")
	fs.StringVar(&opts.LogLevel, "log-level", defaultLogLevel, "log level: debug, info, warn, error")
	fs.StringVar(&opts.ConfigPath, "config", defaultConfig, "path to session.json configuration file")
	fs.BoolVar(&opts.ShowVersion, "version", false, "print version information and exit")
	fs.IntVar(&opts.MaxPlayers, "max-players", defaultMaxPlayers, "maximum number of concurrent players (default 48)")
	fs.IntVar(&opts.MaxPlayers, "maxplayers", defaultMaxPlayers, "alias for -max-players")

	if err := fs.Parse(args); err != nil {
		return nil, err
	}

	return opts, nil
}
