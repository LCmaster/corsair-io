package protocol

import (
	"fmt"
)

// Input flag constants for CmdInput
const (
	InputFlagFirePort     uint8 = 1 << 0
	InputFlagFireStbd     uint8 = 1 << 1
	InputFlagThrowHook    uint8 = 1 << 2
	InputFlagReelHook     uint8 = 1 << 3
	InputFlagToggleDock   uint8 = 1 << 4
	InputFlagToggleRepair uint8 = 1 << 5
	InputFlagRespawn      uint8 = 1 << 6
	inputFlagMaxMask      uint8 = 0x7F
)

// Ship state flag constants for MsgWorldSnapshot
const (
	ShipFlagDocked       uint8 = 1 << 0 // 0x01: Moored in safe harbor, immune to cannon damage
	ShipFlagInCombat     uint8 = 1 << 1 // 0x02: In combat lockout (within 10s of combat action)
	ShipFlagInvulnerable uint8 = 1 << 2 // 0x04: 5s spawn invulnerability
)

// Port action type constants for CmdPortAction
const (
	PortActionDepositGold   uint8 = 1
	PortActionWithdrawGold  uint8 = 2
	PortActionRepairWood    uint8 = 3
	PortActionRepairGold    uint8 = 4
	PortActionBuyCommodity  uint8 = 5
	PortActionSellCommodity uint8 = 6
	PortActionBuyShip       uint8 = 7
	PortActionUpgradeShip   uint8 = 8
)

// Chat channel constants for CmdChat
const (
	ChatChannelGlobal uint8 = 0
	ChatChannelCrew   uint8 = 1
	ChatChannelDirect uint8 = 2
)

// Social subtype constants for CmdSocial
const (
	SocialInviteCrew      uint8 = 1
	SocialAcceptCrew      uint8 = 2
	SocialLeaveCrew       uint8 = 3
	SocialKickCrew        uint8 = 4
	SocialAppointHelmsman uint8 = 5
	SocialRespondHelmsman uint8 = 6
	SocialReclaimHelm     uint8 = 7
)

// CmdAuthPayload represents CmdAuth (0x00).
type CmdAuthPayload struct {
	ProtocolVersion uint16
	Token           string
}

func (p *CmdAuthPayload) Encode() ([]byte, error) {
	if len(p.Token) == 0 {
		return nil, fmt.Errorf("%w: token cannot be empty", ErrInvalidValue)
	}
	if len(p.Token) > 255 {
		return nil, fmt.Errorf("%w: token length exceeds 255", ErrOversize)
	}

	w := NewWriter(1 + 2 + 1 + len(p.Token))
	w.WriteUint8(byte(CmdAuth))
	w.WriteUint16(p.ProtocolVersion)
	w.WriteString8(p.Token)
	return w.Bytes(), nil
}

func DecodeCmdAuth(packet []byte) (*CmdAuthPayload, error) {
	r := NewReader(packet)
	op, err := r.ReadUint8()
	if err != nil {
		return nil, err
	}
	if Opcode(op) != CmdAuth {
		return nil, fmt.Errorf("%w: expected CmdAuth (0x00), got 0x%02x", ErrUnknownOpcode, op)
	}

	ver, err := r.ReadUint16()
	if err != nil {
		return nil, err
	}
	if ver != Version {
		return nil, fmt.Errorf("%w: client version %d, expected %d", ErrBadVersion, ver, Version)
	}

	token, err := r.ReadString8(255)
	if err != nil {
		return nil, err
	}
	if len(token) == 0 {
		return nil, fmt.Errorf("%w: token cannot be empty", ErrInvalidValue)
	}

	if r.Remaining() != 0 {
		return nil, fmt.Errorf("%w: trailing %d bytes", ErrInvalidValue, r.Remaining())
	}

	return &CmdAuthPayload{
		ProtocolVersion: ver,
		Token:           token,
	}, nil
}

// CmdInputPayload represents CmdInput (0x01, exact 15B payload).
type CmdInputPayload struct {
	Seq          uint32
	Throttle     int8
	Rudder       int8
	AimYaw       float32
	AimPitchDist float32
	Flags        uint8
}

func (p *CmdInputPayload) Encode() ([]byte, error) {
	if p.Throttle < 0 || p.Throttle > 5 {
		return nil, fmt.Errorf("%w: throttle out of range [0, 5]", ErrInvalidValue)
	}
	if p.Rudder < -1 || p.Rudder > 1 {
		return nil, fmt.Errorf("%w: rudder out of range [-1, 1]", ErrInvalidValue)
	}
	if p.Flags > inputFlagMaxMask {
		return nil, fmt.Errorf("%w: unknown flag bits set 0x%02x", ErrInvalidValue, p.Flags)
	}

	w := NewWriter(16)
	w.WriteUint8(byte(CmdInput))
	w.WriteUint32(p.Seq)
	w.WriteInt8(p.Throttle)
	w.WriteInt8(p.Rudder)
	w.WriteFloat32(p.AimYaw)
	w.WriteFloat32(p.AimPitchDist)
	w.WriteUint8(p.Flags)
	return w.Bytes(), nil
}

func DecodeCmdInput(packet []byte) (*CmdInputPayload, error) {
	r := NewReader(packet)
	op, err := r.ReadUint8()
	if err != nil {
		return nil, err
	}
	if Opcode(op) != CmdInput {
		return nil, fmt.Errorf("%w: expected CmdInput (0x01), got 0x%02x", ErrUnknownOpcode, op)
	}

	seq, err := r.ReadUint32()
	if err != nil {
		return nil, err
	}

	throttle, err := r.ReadInt8()
	if err != nil {
		return nil, err
	}
	if throttle < 0 || throttle > 5 {
		return nil, fmt.Errorf("%w: throttle %d out of range [0, 5]", ErrInvalidValue, throttle)
	}

	rudder, err := r.ReadInt8()
	if err != nil {
		return nil, err
	}
	if rudder < -1 || rudder > 1 {
		return nil, fmt.Errorf("%w: rudder %d out of range [-1, 1]", ErrInvalidValue, rudder)
	}

	yaw, err := r.ReadFiniteFloat32()
	if err != nil {
		return nil, err
	}

	pitchDist, err := r.ReadFiniteFloat32()
	if err != nil {
		return nil, err
	}

	flags, err := r.ReadUint8()
	if err != nil {
		return nil, err
	}
	if flags > inputFlagMaxMask {
		return nil, fmt.Errorf("%w: invalid flag bits 0x%02x", ErrInvalidValue, flags)
	}

	if r.Remaining() != 0 {
		return nil, fmt.Errorf("%w: trailing %d bytes", ErrInvalidValue, r.Remaining())
	}

	return &CmdInputPayload{
		Seq:          seq,
		Throttle:     throttle,
		Rudder:       rudder,
		AimYaw:       yaw,
		AimPitchDist: pitchDist,
		Flags:        flags,
	}, nil
}

// CmdPortActionPayload represents CmdPortAction (0x02, exact 9B payload).
type CmdPortActionPayload struct {
	ActionType       uint8
	ItemIdOrTargetId uint32
	QuantityOrAmount uint32
}

func (p *CmdPortActionPayload) Encode() ([]byte, error) {
	if p.ActionType < PortActionDepositGold || p.ActionType > PortActionUpgradeShip {
		return nil, fmt.Errorf("%w: invalid port action type %d", ErrInvalidEnum, p.ActionType)
	}

	w := NewWriter(10)
	w.WriteUint8(byte(CmdPortAction))
	w.WriteUint8(p.ActionType)
	w.WriteUint32(p.ItemIdOrTargetId)
	w.WriteUint32(p.QuantityOrAmount)
	return w.Bytes(), nil
}

func DecodeCmdPortAction(packet []byte) (*CmdPortActionPayload, error) {
	r := NewReader(packet)
	op, err := r.ReadUint8()
	if err != nil {
		return nil, err
	}
	if Opcode(op) != CmdPortAction {
		return nil, fmt.Errorf("%w: expected CmdPortAction (0x02), got 0x%02x", ErrUnknownOpcode, op)
	}

	actionType, err := r.ReadUint8()
	if err != nil {
		return nil, err
	}
	if actionType < PortActionDepositGold || actionType > PortActionUpgradeShip {
		return nil, fmt.Errorf("%w: invalid port action type %d", ErrInvalidEnum, actionType)
	}

	itemId, err := r.ReadUint32()
	if err != nil {
		return nil, err
	}

	qty, err := r.ReadUint32()
	if err != nil {
		return nil, err
	}

	if r.Remaining() != 0 {
		return nil, fmt.Errorf("%w: trailing %d bytes", ErrInvalidValue, r.Remaining())
	}

	return &CmdPortActionPayload{
		ActionType:       actionType,
		ItemIdOrTargetId: itemId,
		QuantityOrAmount: qty,
	}, nil
}

// CmdChatPayload represents CmdChat (0x03).
type CmdChatPayload struct {
	Channel uint8
	Message string
}

func (p *CmdChatPayload) Encode() ([]byte, error) {
	if p.Channel > ChatChannelDirect {
		return nil, fmt.Errorf("%w: invalid chat channel %d", ErrInvalidEnum, p.Channel)
	}
	if len(p.Message) > 120 {
		return nil, fmt.Errorf("%w: chat message exceeds 120 bytes", ErrOversize)
	}

	w := NewWriter(1 + 1 + 1 + len(p.Message))
	w.WriteUint8(byte(CmdChat))
	w.WriteUint8(p.Channel)
	w.WriteString8(p.Message)
	return w.Bytes(), nil
}

func DecodeCmdChat(packet []byte) (*CmdChatPayload, error) {
	r := NewReader(packet)
	op, err := r.ReadUint8()
	if err != nil {
		return nil, err
	}
	if Opcode(op) != CmdChat {
		return nil, fmt.Errorf("%w: expected CmdChat (0x03), got 0x%02x", ErrUnknownOpcode, op)
	}

	ch, err := r.ReadUint8()
	if err != nil {
		return nil, err
	}
	if ch > ChatChannelDirect {
		return nil, fmt.Errorf("%w: invalid chat channel %d", ErrInvalidEnum, ch)
	}

	msg, err := r.ReadString8(120)
	if err != nil {
		return nil, err
	}

	if r.Remaining() != 0 {
		return nil, fmt.Errorf("%w: trailing %d bytes", ErrInvalidValue, r.Remaining())
	}

	return &CmdChatPayload{
		Channel: ch,
		Message: msg,
	}, nil
}

// CmdSocialPayload represents CmdSocial (0x04, exact 13B payload).
type CmdSocialPayload struct {
	SubType  uint8
	TargetId uint32
	Data     [8]byte
}

func (p *CmdSocialPayload) Encode() ([]byte, error) {
	if p.SubType < SocialInviteCrew || p.SubType > SocialReclaimHelm {
		return nil, fmt.Errorf("%w: invalid social subtype %d", ErrInvalidEnum, p.SubType)
	}

	w := NewWriter(14)
	w.WriteUint8(byte(CmdSocial))
	w.WriteUint8(p.SubType)
	w.WriteUint32(p.TargetId)
	w.WriteFixedBytes(p.Data[:])
	return w.Bytes(), nil
}

func DecodeCmdSocial(packet []byte) (*CmdSocialPayload, error) {
	r := NewReader(packet)
	op, err := r.ReadUint8()
	if err != nil {
		return nil, err
	}
	if Opcode(op) != CmdSocial {
		return nil, fmt.Errorf("%w: expected CmdSocial (0x04), got 0x%02x", ErrUnknownOpcode, op)
	}

	subType, err := r.ReadUint8()
	if err != nil {
		return nil, err
	}
	if subType < SocialInviteCrew || subType > SocialReclaimHelm {
		return nil, fmt.Errorf("%w: invalid social subtype %d", ErrInvalidEnum, subType)
	}

	targetId, err := r.ReadUint32()
	if err != nil {
		return nil, err
	}

	dataBytes, err := r.ReadFixedBytes(8)
	if err != nil {
		return nil, err
	}

	var data [8]byte
	copy(data[:], dataBytes)

	if r.Remaining() != 0 {
		return nil, fmt.Errorf("%w: trailing %d bytes", ErrInvalidValue, r.Remaining())
	}

	return &CmdSocialPayload{
		SubType:  subType,
		TargetId: targetId,
		Data:     data,
	}, nil
}
