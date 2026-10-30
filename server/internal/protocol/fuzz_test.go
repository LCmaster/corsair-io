package protocol_test

import (
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/protocol"
)

func FuzzDecode(f *testing.F) {
	// Seed 1: valid CmdAuth
	auth := &protocol.CmdAuthPayload{
		ProtocolVersion: protocol.Version,
		Token:           "guest_fuzz_seed_token",
	}
	pkt1, _ := auth.Encode()
	f.Add(pkt1)

	// Seed 2: valid CmdInput
	input := &protocol.CmdInputPayload{
		Seq:          1,
		Throttle:     1,
		Rudder:       0,
		AimYaw:       1.57,
		AimPitchDist: 200,
		Flags:        protocol.InputFlagFirePort,
	}
	pkt2, _ := input.Encode()
	f.Add(pkt2)

	// Seed 3: valid CmdPortAction
	action := &protocol.CmdPortActionPayload{
		ActionType:       protocol.PortActionBuyCommodity,
		ItemIdOrTargetId: 1,
		QuantityOrAmount: 5,
	}
	pkt3, _ := action.Encode()
	f.Add(pkt3)

	// Seed 4: valid CmdChat
	chat := &protocol.CmdChatPayload{
		Channel: protocol.ChatChannelGlobal,
		Message: "Ahoy there, matey!",
	}
	pkt4, _ := chat.Encode()
	f.Add(pkt4)

	// Seed 5: valid CmdSocial
	social := &protocol.CmdSocialPayload{
		SubType:  protocol.SocialAppointHelmsman,
		TargetId: 12,
	}
	pkt5, _ := social.Encode()
	f.Add(pkt5)

	// Seed 6: valid MsgCombatEvent
	combat := &protocol.MsgCombatEventPayload{
		EventType: protocol.CombatEventCannonHit,
		SourceId:  1,
		TargetId:  2,
		X:         100,
		Z:         200,
		Gold:      50,
		Wood:      5,
	}
	pkt6, _ := combat.Encode()
	f.Add(pkt6)

	f.Fuzz(func(t *testing.T, data []byte) {
		// Fuzz target must never panic or crash, only return cleanly or with an error
		msg, err := protocol.Decode(data)
		if err == nil && msg != nil {
			_ = msg.Opcode()
		}
	})
}
