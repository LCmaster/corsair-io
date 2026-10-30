package protocol_test

import (
	"errors"
	"math"
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/protocol"
)

func TestCmdAuthCodec(t *testing.T) {
	// Valid CmdAuth
	auth := &protocol.CmdAuthPayload{
		ProtocolVersion: protocol.Version,
		Token:           "test-guest-token-12345",
	}

	packet, err := auth.Encode()
	if err != nil {
		t.Fatalf("unexpected encode error: %v", err)
	}

	decoded, err := protocol.DecodeCmdAuth(packet)
	if err != nil {
		t.Fatalf("unexpected decode error: %v", err)
	}
	if decoded.ProtocolVersion != auth.ProtocolVersion || decoded.Token != auth.Token {
		t.Fatalf("decoded mismatch: got %+v, want %+v", decoded, auth)
	}

	// Wrong protocol version
	badVerAuth := &protocol.CmdAuthPayload{
		ProtocolVersion: 999,
		Token:           "valid-token",
	}
	badPacket, _ := badVerAuth.Encode()
	_, err = protocol.DecodeCmdAuth(badPacket)
	if !errors.Is(err, protocol.ErrBadVersion) {
		t.Fatalf("expected ErrBadVersion, got %v", err)
	}

	// Empty token
	emptyTokenPacket := []byte{byte(protocol.CmdAuth), 0x01, 0x00, 0x00}
	_, err = protocol.DecodeCmdAuth(emptyTokenPacket)
	if !errors.Is(err, protocol.ErrInvalidValue) {
		t.Fatalf("expected ErrInvalidValue for empty token, got %v", err)
	}
}

func TestCmdInputCodec(t *testing.T) {
	input := &protocol.CmdInputPayload{
		Seq:          1001,
		Throttle:     1,
		Rudder:       -1,
		AimYaw:       1.57,
		AimPitchDist: 250.0,
		Flags:        protocol.InputFlagFirePort | protocol.InputFlagToggleDock,
	}

	packet, err := input.Encode()
	if err != nil {
		t.Fatalf("encode error: %v", err)
	}
	if len(packet) != 16 { // 1 byte opcode + 15 bytes payload
		t.Fatalf("expected 16 bytes total packet, got %d", len(packet))
	}

	decoded, err := protocol.DecodeCmdInput(packet)
	if err != nil {
		t.Fatalf("decode error: %v", err)
	}
	if decoded.Seq != input.Seq || decoded.Throttle != input.Throttle || decoded.Rudder != input.Rudder ||
		math.Abs(float64(decoded.AimYaw-input.AimYaw)) > 1e-4 ||
		math.Abs(float64(decoded.AimPitchDist-input.AimPitchDist)) > 1e-4 ||
		decoded.Flags != input.Flags {
		t.Fatalf("decoded mismatch: got %+v, want %+v", decoded, input)
	}

	// Valid Throttle = 5 (Full Sails)
	fullInput := *input
	fullInput.Throttle = 5
	fullPkt, err := fullInput.Encode()
	if err != nil {
		t.Fatalf("unexpected encode error for throttle=5: %v", err)
	}
	decodedFull, err := protocol.DecodeCmdInput(fullPkt)
	if err != nil || decodedFull.Throttle != 5 {
		t.Fatalf("failed to decode throttle=5: %v", err)
	}

	// Malformed: Throttle out of range (-1 and 6)
	badInput := *input
	badInput.Throttle = -1
	_, err = badInput.Encode()
	if !errors.Is(err, protocol.ErrInvalidValue) {
		t.Fatalf("expected ErrInvalidValue for bad throttle encode (-1), got %v", err)
	}

	badInput6 := *input
	badInput6.Throttle = 6
	_, err = badInput6.Encode()
	if !errors.Is(err, protocol.ErrInvalidValue) {
		t.Fatalf("expected ErrInvalidValue for bad throttle encode (6), got %v", err)
	}

	// Malformed decode: raw packet with bad throttle
	rawBadThrottle := make([]byte, 16)
	rawBadThrottle[0] = byte(protocol.CmdInput)
	rawBadThrottle[5] = 0xFF // -1 as int8
	_, err = protocol.DecodeCmdInput(rawBadThrottle)
	if !errors.Is(err, protocol.ErrInvalidValue) {
		t.Fatalf("expected ErrInvalidValue for bad throttle decode, got %v", err)
	}

	rawBadThrottle6 := make([]byte, 16)
	rawBadThrottle6[0] = byte(protocol.CmdInput)
	rawBadThrottle6[5] = 6
	_, err = protocol.DecodeCmdInput(rawBadThrottle6)
	if !errors.Is(err, protocol.ErrInvalidValue) {
		t.Fatalf("expected ErrInvalidValue for bad throttle decode (6), got %v", err)
	}

	// Malformed: NaN yaw
	rawBadYaw := make([]byte, 16)
	rawBadYaw[0] = byte(protocol.CmdInput)
	rawBadYaw[7] = 0x00
	rawBadYaw[8] = 0x00
	rawBadYaw[9] = 0xC0
	rawBadYaw[10] = 0x7F // NaN float32
	_, err = protocol.DecodeCmdInput(rawBadYaw)
	if !errors.Is(err, protocol.ErrInvalidValue) {
		t.Fatalf("expected ErrInvalidValue for NaN yaw decode, got %v", err)
	}

	// Malformed: Reserved flag bits set
	rawBadFlags := make([]byte, 16)
	rawBadFlags[0] = byte(protocol.CmdInput)
	rawBadFlags[15] = 0x80
	_, err = protocol.DecodeCmdInput(rawBadFlags)
	if !errors.Is(err, protocol.ErrInvalidValue) {
		t.Fatalf("expected ErrInvalidValue for unknown flag bits decode, got %v", err)
	}
}

func TestCmdPortActionCodec(t *testing.T) {
	action := &protocol.CmdPortActionPayload{
		ActionType:       protocol.PortActionBuyCommodity,
		ItemIdOrTargetId: 2,
		QuantityOrAmount: 10,
	}

	packet, err := action.Encode()
	if err != nil {
		t.Fatalf("encode error: %v", err)
	}
	if len(packet) != 10 { // 1 byte opcode + 9 bytes payload
		t.Fatalf("expected 10 bytes, got %d", len(packet))
	}

	decoded, err := protocol.DecodeCmdPortAction(packet)
	if err != nil {
		t.Fatalf("decode error: %v", err)
	}
	if *decoded != *action {
		t.Fatalf("decoded mismatch: got %+v, want %+v", decoded, action)
	}

	// Unknown action type encode
	badAction := *action
	badAction.ActionType = 99
	_, err = badAction.Encode()
	if !errors.Is(err, protocol.ErrInvalidEnum) {
		t.Fatalf("expected ErrInvalidEnum for encode, got %v", err)
	}

	// Unknown action type decode
	rawBadAction := []byte{byte(protocol.CmdPortAction), 99, 0, 0, 0, 0, 0, 0, 0, 0}
	_, err = protocol.DecodeCmdPortAction(rawBadAction)
	if !errors.Is(err, protocol.ErrInvalidEnum) {
		t.Fatalf("expected ErrInvalidEnum for decode, got %v", err)
	}
}

func TestCmdChatCodec(t *testing.T) {
	chat := &protocol.CmdChatPayload{
		Channel: protocol.ChatChannelCrew,
		Message: "All hands on deck!",
	}

	packet, err := chat.Encode()
	if err != nil {
		t.Fatalf("encode error: %v", err)
	}

	decoded, err := protocol.DecodeCmdChat(packet)
	if err != nil {
		t.Fatalf("decode error: %v", err)
	}
	if *decoded != *chat {
		t.Fatalf("decoded mismatch: got %+v, want %+v", decoded, chat)
	}

	// Message > 120 bytes
	longMsg := &protocol.CmdChatPayload{
		Channel: protocol.ChatChannelGlobal,
		Message: string(make([]byte, 121)),
	}
	_, err = longMsg.Encode()
	if !errors.Is(err, protocol.ErrOversize) {
		t.Fatalf("expected ErrOversize, got %v", err)
	}
}

func TestCmdSocialCodec(t *testing.T) {
	var payloadData [8]byte
	payloadData[0] = 1

	social := &protocol.CmdSocialPayload{
		SubType:  protocol.SocialAppointHelmsman,
		TargetId: 42,
		Data:     payloadData,
	}

	packet, err := social.Encode()
	if err != nil {
		t.Fatalf("encode error: %v", err)
	}
	if len(packet) != 14 { // 1 byte opcode + 13 bytes payload
		t.Fatalf("expected 14 bytes, got %d", len(packet))
	}

	decoded, err := protocol.DecodeCmdSocial(packet)
	if err != nil {
		t.Fatalf("decode error: %v", err)
	}
	if *decoded != *social {
		t.Fatalf("decoded mismatch: got %+v, want %+v", decoded, social)
	}

	// Invalid subType encode
	badSocial := *social
	badSocial.SubType = 99
	_, err = badSocial.Encode()
	if !errors.Is(err, protocol.ErrInvalidEnum) {
		t.Fatalf("expected ErrInvalidEnum for encode, got %v", err)
	}

	// Invalid subType decode
	rawBadSocial := make([]byte, 14)
	rawBadSocial[0] = byte(protocol.CmdSocial)
	rawBadSocial[1] = 99
	_, err = protocol.DecodeCmdSocial(rawBadSocial)
	if !errors.Is(err, protocol.ErrInvalidEnum) {
		t.Fatalf("expected ErrInvalidEnum for decode, got %v", err)
	}
}
