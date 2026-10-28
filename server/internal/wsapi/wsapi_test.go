package wsapi_test

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/LCmaster/corsair-io/server/internal/auth"
	"github.com/LCmaster/corsair-io/server/internal/config"
	"github.com/LCmaster/corsair-io/server/internal/httpapi"
	"github.com/LCmaster/corsair-io/server/internal/protocol"
	"github.com/LCmaster/corsair-io/server/internal/testkit"
	"github.com/LCmaster/corsair-io/server/internal/wsapi"
	"github.com/coder/websocket"
)

func setupTestServer(t *testing.T) (*httptest.Server, []byte, *config.Session) {
	t.Helper()
	secret := []byte("corsair-test-secret-32-bytes-long")
	session := config.Generate(42)

	server := httpapi.NewServer(httpapi.Config{
		Logger:        slog.New(slog.NewTextHandler(io.Discard, nil)),
		SessionConfig: session,
		TokenSecret:   secret,
		AllowedOrigin: "*",
	})

	ts := httptest.NewServer(server.Handler())
	t.Cleanup(func() {
		_ = server.Shutdown(context.Background())
		ts.Close()
	})

	return ts, secret, session
}

func TestGuestAuthEndpoint(t *testing.T) {
	ts, _, _ := setupTestServer(t)

	// Valid name
	reqBody := `{"name": "Jack Sparrow"}`
	resp, err := http.Post(ts.URL+"/api/auth/guest", "application/json", strings.NewReader(reqBody))
	if err != nil {
		t.Fatalf("request failed: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200, got %d", resp.StatusCode)
	}

	var authRes httpapi.GuestAuthResponse
	if err := json.NewDecoder(resp.Body).Decode(&authRes); err != nil {
		t.Fatalf("decode failed: %v", err)
	}
	if len(authRes.Token) == 0 || authRes.ExpiresInSeconds != 60 {
		t.Fatalf("unexpected auth response: %+v", authRes)
	}

	// Invalid short name
	badReq := `{"name": "ab"}`
	respBad, err := http.Post(ts.URL+"/api/auth/guest", "application/json", strings.NewReader(badReq))
	if err != nil {
		t.Fatalf("request failed: %v", err)
	}
	defer respBad.Body.Close()
	if respBad.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400 for short name, got %d", respBad.StatusCode)
	}
}

func TestWebSocketHandshakeSuccess(t *testing.T) {
	ts, secret, _ := setupTestServer(t)

	// Create valid guest token
	claims := auth.Claims{
		Sub:  "player-1",
		Name: "Anne Bonny",
		Role: "guest",
		Exp:  time.Now().Add(60 * time.Second).Unix(),
	}
	token, _ := auth.Sign(claims, secret)

	wsURL := "ws" + strings.TrimPrefix(ts.URL, "http") + "/ws"
	client, err := testkit.Connect(context.Background(), wsURL)
	if err != nil {
		t.Fatalf("connect failed: %v", err)
	}
	defer client.Close()

	welcome, err := client.Handshake(token)
	if err != nil {
		t.Fatalf("handshake failed: %v", err)
	}

	if welcome.PlayerId == 0 || welcome.ShipId == 0 {
		t.Fatalf("expected non-zero player and ship ID, got %+v", welcome)
	}
	if welcome.WorldSize != 8000 {
		t.Fatalf("expected worldSize 8000, got %d", welcome.WorldSize)
	}
	if len(welcome.Islands) == 0 {
		t.Fatalf("expected islands in welcome message")
	}
}

func TestWebSocketAuthFailure(t *testing.T) {
	ts, _, _ := setupTestServer(t)
	wsURL := "ws" + strings.TrimPrefix(ts.URL, "http") + "/ws"

	t.Run("Wrong protocol version", func(t *testing.T) {
		conn, _, err := websocket.Dial(context.Background(), wsURL, nil)
		if err != nil {
			t.Fatalf("dial failed: %v", err)
		}
		defer conn.Close(websocket.StatusNormalClosure, "")

		badVerPkt, _ := (&protocol.CmdAuthPayload{
			ProtocolVersion: 999,
			Token:           "any-token",
		}).Encode()

		_ = conn.Write(context.Background(), websocket.MessageBinary, badVerPkt)

		_, _, err = conn.Read(context.Background())
		if err == nil {
			t.Fatal("expected read error after bad version close")
		}
		if websocket.CloseStatus(err) != wsapi.CloseBadProtocolVersion {
			t.Fatalf("expected CloseBadProtocolVersion (%d), got %v", wsapi.CloseBadProtocolVersion, err)
		}
	})

	t.Run("Invalid token", func(t *testing.T) {
		conn, _, err := websocket.Dial(context.Background(), wsURL, nil)
		if err != nil {
			t.Fatalf("dial failed: %v", err)
		}
		defer conn.Close(websocket.StatusNormalClosure, "")

		badTokenPkt, _ := (&protocol.CmdAuthPayload{
			ProtocolVersion: protocol.Version,
			Token:           "garbage-invalid-token",
		}).Encode()

		_ = conn.Write(context.Background(), websocket.MessageBinary, badTokenPkt)

		_, _, err = conn.Read(context.Background())
		if err == nil {
			t.Fatal("expected read error after invalid token")
		}
		if websocket.CloseStatus(err) != wsapi.CloseAuthFailed {
			t.Fatalf("expected CloseAuthFailed (%d), got %v", wsapi.CloseAuthFailed, err)
		}
	})

	t.Run("Non-binary first frame", func(t *testing.T) {
		conn, _, err := websocket.Dial(context.Background(), wsURL, nil)
		if err != nil {
			t.Fatalf("dial failed: %v", err)
		}
		defer conn.Close(websocket.StatusNormalClosure, "")

		_ = conn.Write(context.Background(), websocket.MessageText, []byte("hello text"))

		_, _, err = conn.Read(context.Background())
		if err == nil {
			t.Fatal("expected read error after text frame")
		}
		if websocket.CloseStatus(err) != wsapi.ClosePolicyViolation {
			t.Fatalf("expected ClosePolicyViolation, got %v", err)
		}
	})
}

func TestWebSocketHTTPNormalRequestRejected(t *testing.T) {
	ts, _, _ := setupTestServer(t)

	resp, err := http.Get(ts.URL + "/ws")
	if err != nil {
		t.Fatalf("GET /ws failed: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusOK {
		t.Fatalf("expected non-200 for normal HTTP GET /ws, got %d", resp.StatusCode)
	}
}

func TestWebSocketSendInputAfterAuth(t *testing.T) {
	ts, secret, _ := setupTestServer(t)

	claims := auth.Claims{
		Sub:  "player-2",
		Name: "Calico Jack",
		Role: "guest",
		Exp:  time.Now().Add(60 * time.Second).Unix(),
	}
	token, _ := auth.Sign(claims, secret)

	wsURL := "ws" + strings.TrimPrefix(ts.URL, "http") + "/ws"
	client, err := testkit.Connect(context.Background(), wsURL)
	if err != nil {
		t.Fatalf("connect failed: %v", err)
	}
	defer client.Close()

	_, err = client.Handshake(token)
	if err != nil {
		t.Fatalf("handshake failed: %v", err)
	}

	// Send valid CmdInput
	input := &protocol.CmdInputPayload{
		Seq:          1,
		Throttle:     1,
		Rudder:       0,
		AimYaw:       0.0,
		AimPitchDist: 200.0,
		Flags:        protocol.InputFlagFirePort,
	}

	if err := client.Send(input); err != nil {
		t.Fatalf("failed to send CmdInput: %v", err)
	}
}
