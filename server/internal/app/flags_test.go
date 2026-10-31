package app

import (
	"os"
	"testing"
)

func TestParseFlags_Defaults(t *testing.T) {
	opts, err := ParseFlags([]string{})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	if opts.Addr != ":8080" {
		t.Errorf("expected default Addr :8080, got %q", opts.Addr)
	}
	if opts.LogLevel != "info" {
		t.Errorf("expected default LogLevel info, got %q", opts.LogLevel)
	}
	if opts.ConfigPath != "" {
		t.Errorf("expected default ConfigPath empty, got %q", opts.ConfigPath)
	}
	if opts.MaxPlayers != 48 {
		t.Errorf("expected default MaxPlayers 48, got %d", opts.MaxPlayers)
	}
}

func TestParseFlags_ExplicitFlags(t *testing.T) {
	args := []string{
		"-addr", ":9090",
		"-log-level", "debug",
		"-config", "custom_session.json",
	}

	opts, err := ParseFlags(args)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	if opts.Addr != ":9090" {
		t.Errorf("expected Addr :9090, got %q", opts.Addr)
	}
	if opts.LogLevel != "debug" {
		t.Errorf("expected LogLevel debug, got %q", opts.LogLevel)
	}
	if opts.ConfigPath != "custom_session.json" {
		t.Errorf("expected ConfigPath custom_session.json, got %q", opts.ConfigPath)
	}
}

func TestParseFlags_EnvFallback(t *testing.T) {
	os.Setenv("CORSAIR_ADDR", ":7070")
	os.Setenv("CORSAIR_LOG_LEVEL", "warn")
	os.Setenv("CORSAIR_CONFIG", "env_session.json")
	defer func() {
		os.Unsetenv("CORSAIR_ADDR")
		os.Unsetenv("CORSAIR_LOG_LEVEL")
		os.Unsetenv("CORSAIR_CONFIG")
	}()

	opts, err := ParseFlags([]string{})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	if opts.Addr != ":7070" {
		t.Errorf("expected env Addr :7070, got %q", opts.Addr)
	}
	if opts.LogLevel != "warn" {
		t.Errorf("expected env LogLevel warn, got %q", opts.LogLevel)
	}
	if opts.ConfigPath != "env_session.json" {
		t.Errorf("expected env ConfigPath env_session.json, got %q", opts.ConfigPath)
	}
}

func TestParseFlags_FlagOverridesEnv(t *testing.T) {
	os.Setenv("CORSAIR_ADDR", ":7070")
	defer os.Unsetenv("CORSAIR_ADDR")

	opts, err := ParseFlags([]string{"-addr", ":8888"})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	if opts.Addr != ":8888" {
		t.Errorf("expected flag override :8888, got %q", opts.Addr)
	}
}

func TestParseFlags_MaxPlayers(t *testing.T) {
	// 1. Explicit flag -max-players
	opts, err := ParseFlags([]string{"-max-players", "64"})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if opts.MaxPlayers != 64 {
		t.Errorf("expected MaxPlayers 64, got %d", opts.MaxPlayers)
	}

	// 2. Explicit flag -maxplayers alias
	opts, err = ParseFlags([]string{"-maxplayers", "16"})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if opts.MaxPlayers != 16 {
		t.Errorf("expected MaxPlayers 16, got %d", opts.MaxPlayers)
	}

	// 3. Env variable CORSAIR_MAX_PLAYERS
	os.Setenv("CORSAIR_MAX_PLAYERS", "50")
	opts, err = ParseFlags([]string{})
	os.Unsetenv("CORSAIR_MAX_PLAYERS")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if opts.MaxPlayers != 50 {
		t.Errorf("expected MaxPlayers 50 from CORSAIR_MAX_PLAYERS, got %d", opts.MaxPlayers)
	}

	// 4. Env variable MAX_PLAYERS
	os.Setenv("MAX_PLAYERS", "24")
	opts, err = ParseFlags([]string{})
	os.Unsetenv("MAX_PLAYERS")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if opts.MaxPlayers != 24 {
		t.Errorf("expected MaxPlayers 24 from MAX_PLAYERS, got %d", opts.MaxPlayers)
	}

	// 5. Flag overrides Env variable
	os.Setenv("CORSAIR_MAX_PLAYERS", "48")
	defer os.Unsetenv("CORSAIR_MAX_PLAYERS")
	opts, err = ParseFlags([]string{"-max-players", "128"})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if opts.MaxPlayers != 128 {
		t.Errorf("expected flag to override env with 128, got %d", opts.MaxPlayers)
	}
}
