package app

import (
	"os"
	"path/filepath"
	"testing"
)

func TestLoadDotEnv(t *testing.T) {
	tempDir := t.TempDir()
	envPath := filepath.Join(tempDir, ".env")

	content := `
# Comment line
TEST_KEY_ONE=value_one
TEST_KEY_TWO="quoted_value"
TEST_KEY_THREE='single_quoted'
INVALID_LINE_NO_EQUALS
   # another comment
TEST_KEY_EMPTY=
`
	if err := os.WriteFile(envPath, []byte(content), 0644); err != nil {
		t.Fatalf("failed to write test .env: %v", err)
	}

	// Preset an existing env var to verify it is NOT overwritten
	t.Setenv("TEST_KEY_ONE", "pre_existing")

	LoadDotEnv(envPath)

	if got := os.Getenv("TEST_KEY_ONE"); got != "pre_existing" {
		t.Errorf("expected TEST_KEY_ONE to remain pre_existing, got %s", got)
	}
	if got := os.Getenv("TEST_KEY_TWO"); got != "quoted_value" {
		t.Errorf("expected TEST_KEY_TWO to be quoted_value, got %s", got)
	}
	if got := os.Getenv("TEST_KEY_THREE"); got != "single_quoted" {
		t.Errorf("expected TEST_KEY_THREE to be single_quoted, got %s", got)
	}
}
