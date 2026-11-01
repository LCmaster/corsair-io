package sim

import (
	"github.com/LCmaster/corsair-io/server/internal/sim/entity"
	"github.com/LCmaster/corsair-io/server/internal/sim/spatial"
	"github.com/LCmaster/corsair-io/server/internal/protocol"
)

// DetectionRadius is the server-side interest radius (world units) around a player's ship.
// Ships, crates and projectiles beyond it are never sent to that client, which is what makes
// the minimap fog of war authoritative. The client mirrors it as DETECTION_RADIUS
// (client/src/lib/game/constants.ts); keep docs/game_mechanics.md in sync when changing it.
const DetectionRadius float32 = 500.0

// SnapshotBuilder constructs per-client MsgWorldSnapshot payloads based on AOI.
type SnapshotBuilder struct {
	grid      *spatial.SpatialGrid
	aoiRadius float32
}

// NewSnapshotBuilder creates a SnapshotBuilder with the given spatial grid and AOI query radius.
func NewSnapshotBuilder(grid *spatial.SpatialGrid, aoiRadius float32) *SnapshotBuilder {
	if aoiRadius <= 0 {
		aoiRadius = DetectionRadius
	}
	return &SnapshotBuilder{
		grid:      grid,
		aoiRadius: aoiRadius,
	}
}

// BuildSnapshot constructs a MsgWorldSnapshotPayload tailored for the given player's ship.
func (b *SnapshotBuilder) BuildSnapshot(world *World, self *entity.ShipEntity, tick uint32) *protocol.MsgWorldSnapshotPayload {
	// Query nearby entity IDs in AOI radius
	nearbyIDs := b.grid.QueryRadius(self.X(), self.Z(), b.aoiRadius)
	idSet := make(map[uint32]struct{}, len(nearbyIDs))
	for _, id := range nearbyIDs {
		idSet[id] = struct{}{}
	}

	selfFlags := uint8(0)
	if self.IsDocked() {
		selfFlags |= protocol.ShipFlagDocked
	}
	if self.CombatLockoutSec() > 0 {
		selfFlags |= protocol.ShipFlagInCombat
	}
	if self.IsInvulnerable() {
		selfFlags |= protocol.ShipFlagInvulnerable
	}

	snap := &protocol.MsgWorldSnapshotPayload{
		ServerTick: tick,
		Self: protocol.SelfStateSnapshot{
			ShipId:    self.ID(),
			X:         self.X(),
			Z:         self.Z(),
			Yaw:       self.Heading(),
			Speed:     self.Speed(),
			Health:    self.Health(),
			MaxHealth: self.MaxHealth(),
			Wood:      self.Wood(),
			Gold:      self.Gold(),
			Flags:     selfFlags,
		},
	}

	// Filter other ships in AOI
	for _, s := range world.Ships() {
		if s.ID() == self.ID() {
			continue // self is in SelfState
		}
		if _, inAOI := idSet[s.ID()]; inAOI {
			sFlags := uint8(0)
			if s.IsDocked() {
				sFlags |= protocol.ShipFlagDocked
			}
			if s.CombatLockoutSec() > 0 {
				sFlags |= protocol.ShipFlagInCombat
			}
			if s.IsInvulnerable() {
				sFlags |= protocol.ShipFlagInvulnerable
			}
			snap.Ships = append(snap.Ships, protocol.ShipSnapshot{
				Id:        s.ID(),
				X:         s.X(),
				Z:         s.Z(),
				Yaw:       s.Heading(),
				Speed:     s.Speed(),
				Health:    s.Health(),
				MaxHealth: s.MaxHealth(),
				Flags:     sFlags,
			})
		}
	}

	// Filter projectiles in AOI
	for _, p := range world.Projectiles() {
		dx := p.X() - self.X()
		dz := p.Z() - self.Z()
		if dx*dx+dz*dz <= b.aoiRadius*b.aoiRadius {
			snap.Projectiles = append(snap.Projectiles, protocol.ProjectileSnapshot{
				Id:      p.ID(),
				X:       p.X(),
				Z:       p.Z(),
				Vx:      p.Vx(),
				Vz:      p.Vz(),
				OwnerId: p.SourceID(),
			})
		}
	}

	// Filter crates in AOI (Golden crates are map-wide events so always included)
	for _, c := range world.Crates() {
		var flags uint8
		if c.IsGolden() {
			flags |= 0x01
		}
		if _, inAOI := idSet[c.ID()]; inAOI || c.IsGolden() {
			snap.Crates = append(snap.Crates, protocol.CrateSnapshot{
				Id:    c.ID(),
				X:     c.X(),
				Z:     c.Z(),
				Value: c.Gold(),
				Flags: flags,
			})
		}
	}

	return snap
}

// BuildDeadSnapshot constructs a MsgWorldSnapshotPayload for a sunk ship,
// centering AOI on the wreck coordinates with 0 health.
func (b *SnapshotBuilder) BuildDeadSnapshot(world *World, shipID uint32, x, z, heading float32, maxHealth uint16, tick uint32) *protocol.MsgWorldSnapshotPayload {
	nearbyIDs := b.grid.QueryRadius(x, z, b.aoiRadius)
	idSet := make(map[uint32]struct{}, len(nearbyIDs))
	for _, id := range nearbyIDs {
		idSet[id] = struct{}{}
	}

	snap := &protocol.MsgWorldSnapshotPayload{
		ServerTick: tick,
		Self: protocol.SelfStateSnapshot{
			ShipId:    shipID,
			X:         x,
			Z:         z,
			Yaw:       heading,
			Speed:     0,
			Health:    0,
			MaxHealth: maxHealth,
			Wood:      0,
			Gold:      0,
			Flags:     0,
		},
	}

	// Filter other ships in AOI
	for _, s := range world.Ships() {
		if s.ID() == shipID {
			continue
		}
		if _, inAOI := idSet[s.ID()]; inAOI {
			sFlags := uint8(0)
			if s.IsDocked() {
				sFlags |= protocol.ShipFlagDocked
			}
			if s.CombatLockoutSec() > 0 {
				sFlags |= protocol.ShipFlagInCombat
			}
			if s.IsInvulnerable() {
				sFlags |= protocol.ShipFlagInvulnerable
			}
			snap.Ships = append(snap.Ships, protocol.ShipSnapshot{
				Id:        s.ID(),
				X:         s.X(),
				Z:         s.Z(),
				Yaw:       s.Heading(),
				Speed:     s.Speed(),
				Health:    s.Health(),
				MaxHealth: s.MaxHealth(),
				Flags:     sFlags,
			})
		}
	}

	// Filter projectiles in AOI
	for _, p := range world.Projectiles() {
		dx := p.X() - x
		dz := p.Z() - z
		if dx*dx+dz*dz <= b.aoiRadius*b.aoiRadius {
			snap.Projectiles = append(snap.Projectiles, protocol.ProjectileSnapshot{
				Id:      p.ID(),
				X:       p.X(),
				Z:       p.Z(),
				Vx:      p.Vx(),
				Vz:      p.Vz(),
				OwnerId: p.SourceID(),
			})
		}
	}

	// Filter crates in AOI (Golden crates are map-wide events so always included)
	for _, c := range world.Crates() {
		var flags uint8
		if c.IsGolden() {
			flags |= 0x01
		}
		if _, inAOI := idSet[c.ID()]; inAOI || c.IsGolden() {
			snap.Crates = append(snap.Crates, protocol.CrateSnapshot{
				Id:    c.ID(),
				X:     c.X(),
				Z:     c.Z(),
				Value: c.Gold(),
				Flags: flags,
			})
		}
	}

	return snap
}
