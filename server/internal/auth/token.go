package auth

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"
)

var (
	ErrInvalidToken = errors.New("invalid or tampered token")
	ErrExpiredToken = errors.New("token has expired")
	ErrInvalidName  = errors.New("invalid guest name")
)

var nameRegex = regexp.MustCompile(`^[a-zA-Z0-9_ -]+$`)

// Claims holds standard token payload claims.
type Claims struct {
	Sub  string `json:"sub"`
	Name string `json:"name"`
	Role string `json:"role"`
	Exp  int64  `json:"exp"`
}

// Sign creates an HMAC-SHA256 signature over base64url JSON claims.
func Sign(claims Claims, secret []byte) (string, error) {
	payload, err := json.Marshal(claims)
	if err != nil {
		return "", err
	}

	payloadB64 := base64.RawURLEncoding.EncodeToString(payload)
	mac := hmac.New(sha256.New, secret)
	mac.Write([]byte(payloadB64))
	sig := mac.Sum(nil)
	sigB64 := base64.RawURLEncoding.EncodeToString(sig)

	return fmt.Sprintf("%s.%s", payloadB64, sigB64), nil
}

// Verify validates the HMAC-SHA256 signature and returns the decoded Claims.
func Verify(tokenStr string, secret []byte) (*Claims, error) {
	parts := strings.Split(tokenStr, ".")
	if len(parts) != 2 {
		return nil, ErrInvalidToken
	}

	payloadB64 := parts[0]
	sigB64 := parts[1]

	expectedSig, err := base64.RawURLEncoding.DecodeString(sigB64)
	if err != nil {
		return nil, ErrInvalidToken
	}

	mac := hmac.New(sha256.New, secret)
	mac.Write([]byte(payloadB64))
	actualSig := mac.Sum(nil)

	if !hmac.Equal(actualSig, expectedSig) {
		return nil, ErrInvalidToken
	}

	payload, err := base64.RawURLEncoding.DecodeString(payloadB64)
	if err != nil {
		return nil, ErrInvalidToken
	}

	var claims Claims
	if err := json.Unmarshal(payload, &claims); err != nil {
		return nil, ErrInvalidToken
	}

	if claims.Exp <= time.Now().Unix() {
		return nil, ErrExpiredToken
	}

	return &claims, nil
}

// ValidateGuestName checks length (3-16) and allowed characters.
func ValidateGuestName(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if len(trimmed) < 3 || len(trimmed) > 16 {
		return "", fmt.Errorf("%w: name length %d must be between 3 and 16 characters", ErrInvalidName, len(trimmed))
	}
	if !nameRegex.MatchString(trimmed) {
		return "", fmt.Errorf("%w: name contains disallowed characters", ErrInvalidName)
	}
	return trimmed, nil
}
