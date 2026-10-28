package protocol_test

import (
	"errors"
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/protocol"
)

func TestDecodeDispatcher(t *testing.T) {
	// Empty input
	_, err := protocol.Decode(nil)
	if !errors.Is(err, protocol.ErrTruncated) {
		t.Fatalf("expected ErrTruncated for nil/empty packet, got %v", err)
	}

	// Unknown opcode
	badPacket := []byte{0xFF, 0x01, 0x02}
	_, err = protocol.Decode(badPacket)
	if !errors.Is(err, protocol.ErrUnknownOpcode) {
		t.Fatalf("expected ErrUnknownOpcode, got %v", err)
	}

	// Oversize check
	oversizePacket := make([]byte, protocol.MaxPacketSize+1)
	oversizePacket[0] = byte(protocol.CmdAuth)
	_, err = protocol.Decode(oversizePacket)
	if !errors.Is(err, protocol.ErrOversize) {
		t.Fatalf("expected ErrOversize, got %v", err)
	}

	// Valid CmdInput dispatch
	input := &protocol.CmdInputPayload{
		Seq:      50,
		Throttle: 1,
		Rudder:   0,
		AimYaw:   0.5,
		Flags:    protocol.InputFlagFirePort,
	}
	pkt, err := input.Encode()
	if err != nil {
		t.Fatalf("unexpected encode error: %v", err)
	}

	msg, err := protocol.Decode(pkt)
	if err != nil {
		t.Fatalf("unexpected decode error: %v", err)
	}
	if msg.Opcode() != protocol.CmdInput {
		t.Fatalf("expected CmdInput opcode, got %s", msg.Opcode())
	}
	inputMsg, ok := msg.(*protocol.CmdInputPayload)
	if !ok || inputMsg.Seq != 50 {
		t.Fatalf("expected *CmdInputPayload with Seq 50, got %+v", msg)
	}
}

func BenchmarkDecodeCmdInput(b *testing.B) {
	input := &protocol.CmdInputPayload{
		Seq:      100,
		Throttle: 1,
		Rudder:   -1,
		AimYaw:   1.2,
		Flags:    protocol.InputFlagFireStbd,
	}
	pkt, _ := input.Encode()

	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		_, err := protocol.Decode(pkt)
		if err != nil {
			b.Fatal(err)
		}
	}
}
