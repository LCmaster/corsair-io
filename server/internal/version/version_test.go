package version

import "testing"

func TestVersionDefaults(t *testing.T) {
	if Version == "" {
		t.Fatalf("expected non-empty Version, got empty string")
	}
	if ProtocolVersion != 1 {
		t.Fatalf("expected ProtocolVersion 1, got %d", ProtocolVersion)
	}
}
