package testkit

import (
	"context"
	"fmt"
	"math"
	"time"

	"github.com/LCmaster/corsair-io/server/internal/protocol"
	"github.com/LCmaster/corsair-io/server/internal/sim/physics"
)

// Bot represents an autonomous headless player client.
type Bot struct {
	Client       *Client
	PlayerID     uint32
	ShipID       uint32
	Seq          uint32
	X            float32
	Z            float32
	Heading      float32
	Speed        float32
	LastSnapshot *protocol.MsgWorldSnapshotPayload
}

// NewBot connects, authenticates, and initializes a Bot instance.
func NewBot(ctx context.Context, wsURL, token string) (*Bot, error) {
	client, err := Connect(ctx, wsURL)
	if err != nil {
		return nil, fmt.Errorf("bot connect failed: %w", err)
	}

	welcome, err := client.Handshake(token)
	if err != nil {
		_ = client.Close()
		return nil, fmt.Errorf("bot handshake failed: %w", err)
	}

	bot := &Bot{
		Client:   client,
		PlayerID: welcome.PlayerId,
		ShipID:   welcome.ShipId,
		Seq:      1,
	}

	// Read initial snapshot to get initial position
	snap, err := client.RecvSnapshot(2 * time.Second)
	if err != nil {
		_ = client.Close()
		return nil, fmt.Errorf("bot failed to read initial snapshot: %w", err)
	}
	bot.applySnapshot(snap)

	return bot, nil
}

// Close shuts down the bot client.
func (b *Bot) Close() error {
	return b.Client.Close()
}

// SteerTowards calculates controls to steer towards (targetX, targetZ), fires specified flags,
// sends CmdInput, and consumes the resulting snapshot.
func (b *Bot) SteerTowards(targetX, targetZ float32, flags uint8) (*protocol.MsgWorldSnapshotPayload, error) {
	dx := targetX - b.X
	dz := targetZ - b.Z
	dist := float32(math.Hypot(float64(dx), float64(dz)))

	var throttle int8 = 0
	var rudder int8 = 0

	if dist > 10.0 {
		throttle = 1
	}

	desiredHeading := float32(math.Atan2(float64(dx), float64(dz)))
	angleDiff := physics.NormalizeAngle(desiredHeading - b.Heading)

	if angleDiff > 0.08 {
		rudder = 1
	} else if angleDiff < -0.08 {
		rudder = -1
	}

	b.Seq++
	input := &protocol.CmdInputPayload{
		Seq:          b.Seq,
		Throttle:     throttle,
		Rudder:       rudder,
		AimYaw:       desiredHeading,
		AimPitchDist: dist,
		Flags:        flags,
	}

	if err := b.Client.Send(input); err != nil {
		return nil, fmt.Errorf("failed to send bot input: %w", err)
	}

	snap, err := b.Client.RecvSnapshot(500 * time.Millisecond)
	if err != nil {
		return nil, fmt.Errorf("bot failed to receive snapshot: %w", err)
	}

	b.applySnapshot(snap)
	return snap, nil
}

func (b *Bot) applySnapshot(snap *protocol.MsgWorldSnapshotPayload) {
	b.LastSnapshot = snap

	// Update self position
	b.X = snap.Self.X
	b.Z = snap.Self.Z
	b.Heading = snap.Self.Yaw
	b.Speed = snap.Self.Speed
}
