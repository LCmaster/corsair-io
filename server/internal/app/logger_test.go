package app

import (
	"log/slog"
	"testing"
)

func TestParseLogLevel(t *testing.T) {
	tests := []struct {
		input    string
		expected slog.Level
		wantErr  bool
	}{
		{"debug", slog.LevelDebug, false},
		{"DEBUG", slog.LevelDebug, false},
		{"info", slog.LevelInfo, false},
		{"INFO", slog.LevelInfo, false},
		{"warn", slog.LevelWarn, false},
		{"warning", slog.LevelWarn, false},
		{"error", slog.LevelError, false},
		{"invalid", slog.LevelInfo, true},
		{"", slog.LevelInfo, true},
	}

	for _, tt := range tests {
		lvl, err := ParseLogLevel(tt.input)
		if (err != nil) != tt.wantErr {
			t.Errorf("ParseLogLevel(%q) error = %v, wantErr %v", tt.input, err, tt.wantErr)
		}
		if !tt.wantErr && lvl != tt.expected {
			t.Errorf("ParseLogLevel(%q) = %v, want %v", tt.input, lvl, tt.expected)
		}
	}
}

func TestRedactSensitive(t *testing.T) {
	tests := []struct {
		key      string
		val      string
		expected string
	}{
		{"token", "secret-jwt-token", "[REDACTED]"},
		{"password", "my-hunter2", "[REDACTED]"},
		{"secret", "sensitive-key", "[REDACTED]"},
		{"authorization", "Bearer 12345", "[REDACTED]"},
		{"username", "captain_jack", "captain_jack"},
		{"addr", ":8080", ":8080"},
	}

	for _, tt := range tests {
		got := RedactSensitive(tt.key, tt.val)
		if got != tt.expected {
			t.Errorf("RedactSensitive(%q, %q) = %q, want %q", tt.key, tt.val, got, tt.expected)
		}
	}
}
