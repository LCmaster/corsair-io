package protocol

import (
	"errors"
	"fmt"
)

// Version is the current binary protocol version.
const Version uint16 = 1

// MaxPacketSize is the absolute upper bound for any incoming packet in bytes.
const MaxPacketSize = 65536

// Opcode represents a binary protocol command or message identifier.
type Opcode uint8

const (
	// Client -> Server commands (0x00 - 0x0F)
	CmdAuth       Opcode = 0x00
	CmdInput      Opcode = 0x01
	CmdPortAction Opcode = 0x02
	CmdChat       Opcode = 0x03
	CmdSocial     Opcode = 0x04
	CmdAdminMod   Opcode = 0x05

	// Server -> Client messages (0x10 - 0x1F)
	MsgWelcome       Opcode = 0x10
	MsgWorldSnapshot Opcode = 0x11
	MsgCombatEvent   Opcode = 0x12
	MsgLeaderboard   Opcode = 0x13
	MsgPortMarket    Opcode = 0x14
	MsgChat          Opcode = 0x15
	MsgSocialEvent   Opcode = 0x16
	MsgAdminModEvent Opcode = 0x17
)

var (
	ErrTruncated      = errors.New("packet truncated")
	ErrUnknownOpcode  = errors.New("unknown opcode")
	ErrInvalidEnum    = errors.New("invalid enum value")
	ErrOversize       = errors.New("packet exceeds max size")
	ErrBadVersion     = errors.New("protocol version mismatch")
	ErrInvalidValue   = errors.New("invalid value in packet")
	ErrNotImplemented = errors.New("protocol message not implemented")
)

type opcodeInfo struct {
	name    string
	maxSize int
}

var opcodeMeta = map[Opcode]opcodeInfo{
	CmdAuth:          {name: "CmdAuth", maxSize: 1024},
	CmdInput:         {name: "CmdInput", maxSize: 16},
	CmdPortAction:    {name: "CmdPortAction", maxSize: 10},
	CmdChat:          {name: "CmdChat", maxSize: 256},
	CmdSocial:        {name: "CmdSocial", maxSize: 32},
	CmdAdminMod:      {name: "CmdAdminMod", maxSize: 512},
	MsgWelcome:       {name: "MsgWelcome", maxSize: 65536},
	MsgWorldSnapshot: {name: "MsgWorldSnapshot", maxSize: 65536},
	MsgCombatEvent:   {name: "MsgCombatEvent", maxSize: 32},
	MsgLeaderboard:   {name: "MsgLeaderboard", maxSize: 4096},
	MsgPortMarket:    {name: "MsgPortMarket", maxSize: 4096},
	MsgChat:          {name: "MsgChat", maxSize: 512},
	MsgSocialEvent:   {name: "MsgSocialEvent", maxSize: 512},
	MsgAdminModEvent: {name: "MsgAdminModEvent", maxSize: 512},
}

// String returns the canonical human name of an Opcode.
func (o Opcode) String() string {
	if meta, ok := opcodeMeta[o]; ok {
		return meta.name
	}
	return fmt.Sprintf("Opcode(0x%02x)", byte(o))
}

// MaxOpcodeSize returns the maximum expected packet size for a given opcode.
func MaxOpcodeSize(o Opcode) int {
	if meta, ok := opcodeMeta[o]; ok {
		return meta.maxSize
	}
	return 0
}
