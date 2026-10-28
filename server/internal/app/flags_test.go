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
