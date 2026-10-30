package protocol_test

import (
	"encoding/hex"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/protocol"
)

func TestFixturesCompatibility(t *testing.T) {
	fixturePath := filepath.Join("..", "..", "..", "docs", "fixtures", "cmd_port_action.hex")
	content, err := os.ReadFile(fixturePath)
	if err != nil {
		t.Fatalf("failed to read fixture file: %v", err)
	}

	hexStr := strings.TrimSpace(string(content))
	rawBytes, err := hex.DecodeString(hexStr)
	if err != nil {
		t.Fatalf("failed to hex decode fixture: %v", err)
	}

	msg, err := protocol.Decode(rawBytes)
	if err != nil {
		t.Fatalf("failed to decode protocol message: %v", err)
	}

	action, ok := msg.(*protocol.CmdPortActionPayload)
	if !ok {
		t.Fatalf("expected *CmdPortActionPayload, got %T", msg)
	}

	if action.ActionType != protocol.PortActionDepositGold {
		t.Fatalf("expected PortActionDepositGold, got %d", action.ActionType)
	}
	if action.ItemIdOrTargetId != 3 {
		t.Fatalf("expected itemId 3, got %d", action.ItemIdOrTargetId)
	}
	if action.QuantityOrAmount != 20 {
		t.Fatalf("expected quantity 20, got %d", action.QuantityOrAmount)
	}
}
