package auth_test

import (
	"testing"
	"time"

	"github.com/LCmaster/corsair-io/server/internal/auth"
)

func TestTokenSigningAndVerification(t *testing.T) {
	secret := []byte("super-secret-corsair-test-key-32b")

	claims := auth.Claims{
		Sub:  "guest-12345",
		Name: "Blackbeard",
		Role: "guest",
		Exp:  time.Now().Add(60 * time.Second).Unix(),
	}

	tokenStr, err := auth.Sign(claims, secret)
	if err != nil {
		t.Fatalf("sign failed: %v", err)
	}

	verified, err := auth.Verify(tokenStr, secret)
	if err != nil {
		t.Fatalf("verify failed: %v", err)
	}

	if verified.Sub != claims.Sub || verified.Name != claims.Name || verified.Role != claims.Role {
		t.Fatalf("claims mismatch: got %+v, want %+v", verified, claims)
	}

	// Tampered token
	tampered := tokenStr + "x"
	_, err = auth.Verify(tampered, secret)
	if err == nil {
		t.Fatal("expected error for tampered token")
	}

	// Wrong secret
	wrongSecret := []byte("wrong-secret-key-that-does-not-match")
	_, err = auth.Verify(tokenStr, wrongSecret)
	if err == nil {
		t.Fatal("expected error for wrong secret")
	}

	// Expired token
	expiredClaims := auth.Claims{
		Sub:  "guest-12345",
		Name: "Blackbeard",
		Role: "guest",
		Exp:  time.Now().Add(-10 * time.Second).Unix(),
	}
	expiredToken, _ := auth.Sign(expiredClaims, secret)
	_, err = auth.Verify(expiredToken, secret)
	if err == nil {
		t.Fatal("expected error for expired token")
	}
}

func TestValidateGuestName(t *testing.T) {
	tests := []struct {
		name    string
		valid   bool
		trimmed string
	}{
		{"Jack Sparrow", true, "Jack Sparrow"},
		{"  Anne Bonny  ", true, "Anne Bonny"},
		{"Captain123", true, "Captain123"},
		{"ab", false, ""},                            // too short (< 3)
		{"ThisNameIsWayTooLongForPirate", false, ""}, // too long (> 16)
		{"Pirate@#$!", false, ""},                    // invalid characters
	}

	for _, tc := range tests {
		trimmed, err := auth.ValidateGuestName(tc.name)
		if tc.valid && err != nil {
			t.Errorf("expected valid for %q, got error: %v", tc.name, err)
		}
		if !tc.valid && err == nil {
			t.Errorf("expected error for %q, got valid", tc.name)
		}
		if tc.valid && trimmed != tc.trimmed {
			t.Errorf("expected trimmed %q, got %q", tc.trimmed, trimmed)
		}
	}
}
