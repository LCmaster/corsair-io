package protocol_test

import (
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/protocol"
)

func TestOpcodeMetadata(t *testing.T) {
	opcodes := []protocol.Opcode{
		protocol.CmdAuth,
		protocol.CmdInput,
		protocol.CmdPortAction,
		protocol.CmdChat,
		protocol.CmdSocial,
		protocol.CmdAdminMod,
		protocol.MsgWelcome,
		protocol.MsgWorldSnapshot,
		protocol.MsgCombatEvent,
		protocol.MsgLeaderboard,
		protocol.MsgPortMarket,
		protocol.MsgChat,
		protocol.MsgSocialEvent,
		protocol.MsgAdminModEvent,
	}

	for _, op := range opcodes {
		t.Run(op.String(), func(t *testing.T) {
			name := op.String()
			if name == "" || name == "OpcodeUnknown" {
				t.Fatalf("opcode 0x%02x should have a valid name", byte(op))
			}

			maxSize := protocol.MaxOpcodeSize(op)
			if maxSize == 0 {
				t.Fatalf("opcode 0x%02x should have non-zero max size", byte(op))
			}
		})
	}
}

func TestProtocolVersion(t *testing.T) {
	if protocol.Version != 1 {
		t.Fatalf("expected protocol version 1, got %d", protocol.Version)
	}
}
