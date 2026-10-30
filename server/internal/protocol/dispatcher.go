package protocol

import (
	"fmt"
)

// Message is the common interface implemented by all decoded protocol messages.
type Message interface {
	Opcode() Opcode
	Encode() ([]byte, error)
}

func (p *CmdAuthPayload) Opcode() Opcode          { return CmdAuth }
func (p *CmdInputPayload) Opcode() Opcode         { return CmdInput }
func (p *CmdPortActionPayload) Opcode() Opcode    { return CmdPortAction }
func (p *CmdChatPayload) Opcode() Opcode          { return CmdChat }
func (p *CmdSocialPayload) Opcode() Opcode        { return CmdSocial }
func (p *MsgWelcomePayload) Opcode() Opcode       { return MsgWelcome }
func (p *MsgCombatEventPayload) Opcode() Opcode   { return MsgCombatEvent }
func (p *MsgWorldSnapshotPayload) Opcode() Opcode { return MsgWorldSnapshot }
func (p *MsgPortMarketPayload) Opcode() Opcode    { return MsgPortMarket }

// Decode parses an arbitrary binary protocol packet into a typed Message.
func Decode(data []byte) (Message, error) {
	if len(data) == 0 {
		return nil, fmt.Errorf("%w: cannot decode empty packet", ErrTruncated)
	}
	if len(data) > MaxPacketSize {
		return nil, fmt.Errorf("%w: packet length %d exceeds max %d", ErrOversize, len(data), MaxPacketSize)
	}

	opcode := Opcode(data[0])
	maxSize := MaxOpcodeSize(opcode)
	if maxSize == 0 {
		return nil, fmt.Errorf("%w: 0x%02x", ErrUnknownOpcode, byte(opcode))
	}
	if len(data) > maxSize {
		return nil, fmt.Errorf("%w: packet size %d exceeds opcode max size %d", ErrOversize, len(data), maxSize)
	}

	switch opcode {
	case CmdAuth:
		return DecodeCmdAuth(data)
	case CmdInput:
		return DecodeCmdInput(data)
	case CmdPortAction:
		return DecodeCmdPortAction(data)
	case CmdChat:
		return DecodeCmdChat(data)
	case CmdSocial:
		return DecodeCmdSocial(data)
	case MsgWelcome:
		return DecodeMsgWelcome(data)
	case MsgCombatEvent:
		return DecodeMsgCombatEvent(data)
	case MsgWorldSnapshot:
		return DecodeMsgWorldSnapshot(data)
	case MsgPortMarket:
		return DecodeMsgPortMarket(data)
	default:
		return nil, fmt.Errorf("%w: opcode %s not yet supported by dispatcher", ErrNotImplemented, opcode)
	}
}
