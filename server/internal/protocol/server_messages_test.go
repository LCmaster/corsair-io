package protocol_test

import (
	"errors"
	"math"
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/protocol"
)

func TestMsgWelcomeCodec(t *testing.T) {
	msg := &protocol.MsgWelcomePayload{
		PlayerId:    101,
		ShipId:      202,
		Role:        protocol.RoleCaptain,
		CurrentTick: 1500,
		WorldSize:   8000,
		BankCap:     10000,
		Islands: []protocol.IslandSnapshot{
			{
				Id:         1,
				Name:       "Tortuga",
				X:          -500.0,
				Z:          200.0,
				Radius:     300.0,
				DockRadius: 500.0,
			},
		},
		Sandbars: []protocol.SandbarSnapshot{
			{
				Id:     1,
				X:      1000.0,
				Z:      -800.0,
				Radius: 200.0,
			},
		},
	}

	packet, err := msg.Encode()
	if err != nil {
		t.Fatalf("encode error: %v", err)
	}

	decoded, err := protocol.DecodeMsgWelcome(packet)
	if err != nil {
		t.Fatalf("decode error: %v", err)
	}

	if decoded.PlayerId != msg.PlayerId || decoded.ShipId != msg.ShipId || decoded.Role != msg.Role ||
		decoded.CurrentTick != msg.CurrentTick || decoded.WorldSize != msg.WorldSize || decoded.BankCap != msg.BankCap {
		t.Fatalf("header mismatch: got %+v, want %+v", decoded, msg)
	}

	if len(decoded.Islands) != 1 || decoded.Islands[0].Name != "Tortuga" ||
		math.Abs(float64(decoded.Islands[0].X-msg.Islands[0].X)) > 1e-4 {
		t.Fatalf("island mismatch: got %+v", decoded.Islands)
	}

	if len(decoded.Sandbars) != 1 || decoded.Sandbars[0].Id != 1 {
		t.Fatalf("sandbar mismatch: got %+v", decoded.Sandbars)
	}
}

func TestMsgCombatEventCodec(t *testing.T) {
	evt := &protocol.MsgCombatEventPayload{
		EventType: protocol.CombatEventCannonHit,
		SourceId:  10,
		TargetId:  20,
		X:         123.4,
		Z:         567.8,
		Gold:      250,
		Wood:      15,
	}

	packet, err := evt.Encode()
	if err != nil {
		t.Fatalf("encode error: %v", err)
	}
	if len(packet) != 25 { // 1 byte opcode + 24 bytes payload
		t.Fatalf("expected 25 bytes total packet, got %d", len(packet))
	}

	decoded, err := protocol.DecodeMsgCombatEvent(packet)
	if err != nil {
		t.Fatalf("decode error: %v", err)
	}

	if decoded.EventType != evt.EventType || decoded.SourceId != evt.SourceId || decoded.TargetId != evt.TargetId ||
		math.Abs(float64(decoded.X-evt.X)) > 1e-4 || math.Abs(float64(decoded.Z-evt.Z)) > 1e-4 ||
		decoded.Gold != evt.Gold || decoded.Wood != evt.Wood {
		t.Fatalf("decoded mismatch: got %+v, want %+v", decoded, evt)
	}

	// Malformed: invalid event type
	rawBad := make([]byte, 25)
	rawBad[0] = byte(protocol.MsgCombatEvent)
	rawBad[1] = 99
	_, err = protocol.DecodeMsgCombatEvent(rawBad)
	if !errors.Is(err, protocol.ErrInvalidEnum) {
		t.Fatalf("expected ErrInvalidEnum, got %v", err)
	}
}

func TestMsgWorldSnapshotCodec(t *testing.T) {
	snap := &protocol.MsgWorldSnapshotPayload{
		ServerTick: 500,
		Self: protocol.SelfStateSnapshot{
			ShipId:    42,
			X:         10.5,
			Z:         -20.5,
			Yaw:       1.57,
			Speed:     12.0,
			Health:    90,
			MaxHealth: 100,
			Wood:      25,
			Gold:      1500,
			Flags:     1,
		},
		Ships: []protocol.ShipSnapshot{
			{
				Id:        99,
				X:         100.0,
				Z:         200.0,
				Yaw:       0.0,
				Speed:     8.0,
				Health:    50,
				MaxHealth: 100,
				Flags:     0,
			},
		},
		Projectiles: []protocol.ProjectileSnapshot{
			{
				Id:      1,
				X:       15.0,
				Z:       25.0,
				Vx:      100.0,
				Vz:      0.0,
				OwnerId: 42,
			},
		},
		Crates: []protocol.CrateSnapshot{
			{
				Id:    10,
				X:     50.0,
				Z:     50.0,
				Value: 120,
				Flags: 1,
			},
		},
	}

	packet, err := snap.Encode()
	if err != nil {
		t.Fatalf("encode error: %v", err)
	}

	decoded, err := protocol.DecodeMsgWorldSnapshot(packet)
	if err != nil {
		t.Fatalf("decode error: %v", err)
	}

	if decoded.ServerTick != snap.ServerTick || decoded.Self.ShipId != snap.Self.ShipId ||
		len(decoded.Ships) != 1 || len(decoded.Projectiles) != 1 || len(decoded.Crates) != 1 ||
		decoded.Crates[0].Flags != 1 {
		t.Fatalf("snapshot mismatch: got %+v", decoded)
	}
}
