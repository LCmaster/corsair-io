package protocol

import (
	"fmt"
)

// Player role constants
const (
	RoleCaptain uint8 = 1
	RoleCrew    uint8 = 2
)

// Combat event type constants
const (
	CombatEventCannonHit      uint8 = 1
	CombatEventShipSunk       uint8 = 2
	CombatEventHookAttached   uint8 = 3
	CombatEventHookDetached   uint8 = 4
	CombatEventRepairTick     uint8 = 5
	CombatEventCannonFire     uint8 = 6
	CombatEventCrateCollected uint8 = 7
)

// IslandSnapshot represents an island sent in MsgWelcome.
type IslandSnapshot struct {
	Id         uint8
	Name       string
	X          float32
	Z          float32
	Radius     float32
	DockRadius float32
}

// SandbarSnapshot represents shallow water hazard sent in MsgWelcome.
type SandbarSnapshot struct {
	Id     uint8
	X      float32
	Z      float32
	Radius float32
}

// MsgWelcomePayload represents MsgWelcome (0x10).
type MsgWelcomePayload struct {
	PlayerId    uint32
	ShipId      uint32
	Role        uint8
	CurrentTick uint32
	WorldSize   uint32
	BankCap     uint32
	Islands     []IslandSnapshot
	Sandbars    []SandbarSnapshot
}

func (p *MsgWelcomePayload) Encode() ([]byte, error) {
	w := NewWriter(1024)
	w.WriteUint8(byte(MsgWelcome))
	w.WriteUint32(p.PlayerId)
	w.WriteUint32(p.ShipId)
	w.WriteUint8(p.Role)
	w.WriteUint32(p.CurrentTick)
	w.WriteUint32(p.WorldSize)
	w.WriteUint32(p.BankCap)

	w.WriteUint8(uint8(len(p.Islands)))
	for _, isle := range p.Islands {
		w.WriteUint8(isle.Id)
		w.WriteString8(isle.Name)
		w.WriteFloat32(isle.X)
		w.WriteFloat32(isle.Z)
		w.WriteFloat32(isle.Radius)
		w.WriteFloat32(isle.DockRadius)
	}

	w.WriteUint8(uint8(len(p.Sandbars)))
	for _, bar := range p.Sandbars {
		w.WriteUint8(bar.Id)
		w.WriteFloat32(bar.X)
		w.WriteFloat32(bar.Z)
		w.WriteFloat32(bar.Radius)
	}

	return w.Bytes(), nil
}

func DecodeMsgWelcome(packet []byte) (*MsgWelcomePayload, error) {
	r := NewReader(packet)
	op, err := r.ReadUint8()
	if err != nil {
		return nil, err
	}
	if Opcode(op) != MsgWelcome {
		return nil, fmt.Errorf("%w: expected MsgWelcome (0x10), got 0x%02x", ErrUnknownOpcode, op)
	}

	playerId, err := r.ReadUint32()
	if err != nil {
		return nil, err
	}
	shipId, err := r.ReadUint32()
	if err != nil {
		return nil, err
	}
	role, err := r.ReadUint8()
	if err != nil {
		return nil, err
	}
	tick, err := r.ReadUint32()
	if err != nil {
		return nil, err
	}
	worldSize, err := r.ReadUint32()
	if err != nil {
		return nil, err
	}
	bankCap, err := r.ReadUint32()
	if err != nil {
		return nil, err
	}

	islandCount, err := r.ReadUint8()
	if err != nil {
		return nil, err
	}
	islands := make([]IslandSnapshot, 0, islandCount)
	for i := 0; i < int(islandCount); i++ {
		id, err := r.ReadUint8()
		if err != nil {
			return nil, err
		}
		name, err := r.ReadString8(24)
		if err != nil {
			return nil, err
		}
		x, err := r.ReadFloat32()
		if err != nil {
			return nil, err
		}
		z, err := r.ReadFloat32()
		if err != nil {
			return nil, err
		}
		radius, err := r.ReadFloat32()
		if err != nil {
			return nil, err
		}
		dockRadius, err := r.ReadFloat32()
		if err != nil {
			return nil, err
		}
		islands = append(islands, IslandSnapshot{
			Id:         id,
			Name:       name,
			X:          x,
			Z:          z,
			Radius:     radius,
			DockRadius: dockRadius,
		})
	}

	sandbarCount, err := r.ReadUint8()
	if err != nil {
		return nil, err
	}
	sandbars := make([]SandbarSnapshot, 0, sandbarCount)
	for i := 0; i < int(sandbarCount); i++ {
		id, err := r.ReadUint8()
		if err != nil {
			return nil, err
		}
		x, err := r.ReadFloat32()
		if err != nil {
			return nil, err
		}
		z, err := r.ReadFloat32()
		if err != nil {
			return nil, err
		}
		radius, err := r.ReadFloat32()
		if err != nil {
			return nil, err
		}
		sandbars = append(sandbars, SandbarSnapshot{
			Id:     id,
			X:      x,
			Z:      z,
			Radius: radius,
		})
	}

	return &MsgWelcomePayload{
		PlayerId:    playerId,
		ShipId:      shipId,
		Role:        role,
		CurrentTick: tick,
		WorldSize:   worldSize,
		BankCap:     bankCap,
		Islands:     islands,
		Sandbars:    sandbars,
	}, nil
}

// MsgCombatEventPayload represents MsgCombatEvent (0x12, exact 24B payload).
type MsgCombatEventPayload struct {
	EventType uint8
	SourceId  uint32
	TargetId  uint32
	X         float32
	Z         float32
	Gold      uint32
	Wood      uint16
}

func (p *MsgCombatEventPayload) Encode() ([]byte, error) {
	if p.EventType < CombatEventCannonHit || p.EventType > CombatEventCrateCollected {
		return nil, fmt.Errorf("%w: invalid combat event type %d", ErrInvalidEnum, p.EventType)
	}

	w := NewWriter(25)
	w.WriteUint8(byte(MsgCombatEvent))
	w.WriteUint8(p.EventType)
	w.WriteUint32(p.SourceId)
	w.WriteUint32(p.TargetId)
	w.WriteFloat32(p.X)
	w.WriteFloat32(p.Z)
	w.WriteUint32(p.Gold)
	w.WriteUint16(p.Wood)
	w.WriteUint8(0) // padding byte to reach exact 24B payload
	return w.Bytes(), nil
}

func DecodeMsgCombatEvent(packet []byte) (*MsgCombatEventPayload, error) {
	r := NewReader(packet)
	op, err := r.ReadUint8()
	if err != nil {
		return nil, err
	}
	if Opcode(op) != MsgCombatEvent {
		return nil, fmt.Errorf("%w: expected MsgCombatEvent (0x12), got 0x%02x", ErrUnknownOpcode, op)
	}

	evtType, err := r.ReadUint8()
	if err != nil {
		return nil, err
	}
	if evtType < CombatEventCannonHit || evtType > CombatEventCrateCollected {
		return nil, fmt.Errorf("%w: invalid combat event type %d", ErrInvalidEnum, evtType)
	}

	sourceId, err := r.ReadUint32()
	if err != nil {
		return nil, err
	}
	targetId, err := r.ReadUint32()
	if err != nil {
		return nil, err
	}
	x, err := r.ReadFloat32()
	if err != nil {
		return nil, err
	}
	z, err := r.ReadFloat32()
	if err != nil {
		return nil, err
	}
	gold, err := r.ReadUint32()
	if err != nil {
		return nil, err
	}
	wood, err := r.ReadUint16()
	if err != nil {
		return nil, err
	}
	_, err = r.ReadUint8() // padding
	if err != nil {
		return nil, err
	}

	if r.Remaining() != 0 {
		return nil, fmt.Errorf("%w: trailing %d bytes", ErrInvalidValue, r.Remaining())
	}

	return &MsgCombatEventPayload{
		EventType: evtType,
		SourceId:  sourceId,
		TargetId:  targetId,
		X:         x,
		Z:         z,
		Gold:      gold,
		Wood:      wood,
	}, nil
}

// SelfStateSnapshot represents player's own ship state in MsgWorldSnapshot.
type SelfStateSnapshot struct {
	ShipId    uint32
	X         float32
	Z         float32
	Yaw       float32
	Speed     float32
	Health    uint16
	MaxHealth uint16
	Wood      uint16
	Gold      uint32
	Flags     uint8
}

// ShipSnapshot represents another ship in MsgWorldSnapshot.
type ShipSnapshot struct {
	Id        uint32
	X         float32
	Z         float32
	Yaw       float32
	Speed     float32
	Health    uint16
	MaxHealth uint16
	Flags     uint8
}

// ProjectileSnapshot represents a cannonball in MsgWorldSnapshot.
type ProjectileSnapshot struct {
	Id      uint32
	X       float32
	Z       float32
	Vx      float32
	Vz      float32
	OwnerId uint32
}

// CrateSnapshot represents a floating loot crate in MsgWorldSnapshot.
type CrateSnapshot struct {
	Id    uint32
	X     float32
	Z     float32
	Value uint32
	Flags uint8 // bit 0: isGolden
}

// MsgWorldSnapshotPayload represents MsgWorldSnapshot (0x11).
type MsgWorldSnapshotPayload struct {
	ServerTick  uint32
	Self        SelfStateSnapshot
	Ships       []ShipSnapshot
	Projectiles []ProjectileSnapshot
	Crates      []CrateSnapshot
}

func (p *MsgWorldSnapshotPayload) Encode() ([]byte, error) {
	w := NewWriter(2048)
	w.WriteUint8(byte(MsgWorldSnapshot))
	w.WriteUint32(p.ServerTick)

	// Self state
	w.WriteUint32(p.Self.ShipId)
	w.WriteFloat32(p.Self.X)
	w.WriteFloat32(p.Self.Z)
	w.WriteFloat32(p.Self.Yaw)
	w.WriteFloat32(p.Self.Speed)
	w.WriteUint16(p.Self.Health)
	w.WriteUint16(p.Self.MaxHealth)
	w.WriteUint16(p.Self.Wood)
	w.WriteUint32(p.Self.Gold)
	w.WriteUint8(p.Self.Flags)

	// Ships
	w.WriteUint16(uint16(len(p.Ships)))
	for _, ship := range p.Ships {
		w.WriteUint32(ship.Id)
		w.WriteFloat32(ship.X)
		w.WriteFloat32(ship.Z)
		w.WriteFloat32(ship.Yaw)
		w.WriteFloat32(ship.Speed)
		w.WriteUint16(ship.Health)
		w.WriteUint16(ship.MaxHealth)
		w.WriteUint8(ship.Flags)
	}

	// Projectiles
	w.WriteUint16(uint16(len(p.Projectiles)))
	for _, proj := range p.Projectiles {
		w.WriteUint32(proj.Id)
		w.WriteFloat32(proj.X)
		w.WriteFloat32(proj.Z)
		w.WriteFloat32(proj.Vx)
		w.WriteFloat32(proj.Vz)
		w.WriteUint32(proj.OwnerId)
	}

	// Crates
	w.WriteUint16(uint16(len(p.Crates)))
	for _, crate := range p.Crates {
		w.WriteUint32(crate.Id)
		w.WriteFloat32(crate.X)
		w.WriteFloat32(crate.Z)
		w.WriteUint32(crate.Value)
		w.WriteUint8(crate.Flags)
	}

	return w.Bytes(), nil
}

func DecodeMsgWorldSnapshot(packet []byte) (*MsgWorldSnapshotPayload, error) {
	r := NewReader(packet)
	op, err := r.ReadUint8()
	if err != nil {
		return nil, err
	}
	if Opcode(op) != MsgWorldSnapshot {
		return nil, fmt.Errorf("%w: expected MsgWorldSnapshot (0x11), got 0x%02x", ErrUnknownOpcode, op)
	}

	tick, err := r.ReadUint32()
	if err != nil {
		return nil, err
	}

	// Self state
	shipId, err := r.ReadUint32()
	if err != nil {
		return nil, err
	}
	x, err := r.ReadFloat32()
	if err != nil {
		return nil, err
	}
	z, err := r.ReadFloat32()
	if err != nil {
		return nil, err
	}
	yaw, err := r.ReadFloat32()
	if err != nil {
		return nil, err
	}
	speed, err := r.ReadFloat32()
	if err != nil {
		return nil, err
	}
	health, err := r.ReadUint16()
	if err != nil {
		return nil, err
	}
	maxHealth, err := r.ReadUint16()
	if err != nil {
		return nil, err
	}
	wood, err := r.ReadUint16()
	if err != nil {
		return nil, err
	}
	gold, err := r.ReadUint32()
	if err != nil {
		return nil, err
	}
	flags, err := r.ReadUint8()
	if err != nil {
		return nil, err
	}

	self := SelfStateSnapshot{
		ShipId:    shipId,
		X:         x,
		Z:         z,
		Yaw:       yaw,
		Speed:     speed,
		Health:    health,
		MaxHealth: maxHealth,
		Wood:      wood,
		Gold:      gold,
		Flags:     flags,
	}

	// Ships
	shipCount, err := r.ReadUint16()
	if err != nil {
		return nil, err
	}
	ships := make([]ShipSnapshot, 0, shipCount)
	for i := 0; i < int(shipCount); i++ {
		sid, err := r.ReadUint32()
		if err != nil {
			return nil, err
		}
		sx, err := r.ReadFloat32()
		if err != nil {
			return nil, err
		}
		sz, err := r.ReadFloat32()
		if err != nil {
			return nil, err
		}
		syaw, err := r.ReadFloat32()
		if err != nil {
			return nil, err
		}
		sspeed, err := r.ReadFloat32()
		if err != nil {
			return nil, err
		}
		sh, err := r.ReadUint16()
		if err != nil {
			return nil, err
		}
		smh, err := r.ReadUint16()
		if err != nil {
			return nil, err
		}
		sfl, err := r.ReadUint8()
		if err != nil {
			return nil, err
		}
		ships = append(ships, ShipSnapshot{
			Id:        sid,
			X:         sx,
			Z:         sz,
			Yaw:       syaw,
			Speed:     sspeed,
			Health:    sh,
			MaxHealth: smh,
			Flags:     sfl,
		})
	}

	// Projectiles
	projCount, err := r.ReadUint16()
	if err != nil {
		return nil, err
	}
	projectiles := make([]ProjectileSnapshot, 0, projCount)
	for i := 0; i < int(projCount); i++ {
		pid, err := r.ReadUint32()
		if err != nil {
			return nil, err
		}
		px, err := r.ReadFloat32()
		if err != nil {
			return nil, err
		}
		pz, err := r.ReadFloat32()
		if err != nil {
			return nil, err
		}
		pvx, err := r.ReadFloat32()
		if err != nil {
			return nil, err
		}
		pvz, err := r.ReadFloat32()
		if err != nil {
			return nil, err
		}
		powner, err := r.ReadUint32()
		if err != nil {
			return nil, err
		}
		projectiles = append(projectiles, ProjectileSnapshot{
			Id:      pid,
			X:       px,
			Z:       pz,
			Vx:      pvx,
			Vz:      pvz,
			OwnerId: powner,
		})
	}

	// Crates
	crateCount, err := r.ReadUint16()
	if err != nil {
		return nil, err
	}
	crates := make([]CrateSnapshot, 0, crateCount)
	for i := 0; i < int(crateCount); i++ {
		cid, err := r.ReadUint32()
		if err != nil {
			return nil, err
		}
		cx, err := r.ReadFloat32()
		if err != nil {
			return nil, err
		}
		cz, err := r.ReadFloat32()
		if err != nil {
			return nil, err
		}
		cval, err := r.ReadUint32()
		if err != nil {
			return nil, err
		}
		cflags, err := r.ReadUint8()
		if err != nil {
			return nil, err
		}
		crates = append(crates, CrateSnapshot{
			Id:    cid,
			X:     cx,
			Z:     cz,
			Value: cval,
			Flags: cflags,
		})
	}

	return &MsgWorldSnapshotPayload{
		ServerTick:  tick,
		Self:        self,
		Ships:       ships,
		Projectiles: projectiles,
		Crates:      crates,
	}, nil
}

// CargoItemSnapshot represents an item in the ship's hold.
type CargoItemSnapshot struct {
	CommodityId uint8
	Quantity    uint16
}

// MarketItemSnapshot represents a trade good listed in the island's market catalog.
type MarketItemSnapshot struct {
	CommodityId uint8
	BuyPrice    uint16
	SellPrice   uint16
}

// MsgPortMarketPayload represents MsgPortMarket (0x14).
type MsgPortMarketPayload struct {
	IslandId       uint8
	BankGold       uint32
	BankCap        uint32
	VariantId      uint8
	HullTier       uint8
	RiggingTier    uint8
	CannonTier     uint8
	CargoSlotsUsed uint16
	MaxCargoSlots  uint16
	Cargo          []CargoItemSnapshot
	Catalog        []MarketItemSnapshot
	WoodBuyPrice   uint16
	WoodSellPrice  uint16
}

func (p *MsgPortMarketPayload) Encode() ([]byte, error) {
	size := 1 + 1 + 4 + 4 + 1 + 1 + 1 + 1 + 2 + 2 + 2 + len(p.Cargo)*3 + 2 + len(p.Catalog)*5 + 2 + 2
	w := NewWriter(size)
	w.WriteUint8(byte(MsgPortMarket))
	w.WriteUint8(p.IslandId)
	w.WriteUint32(p.BankGold)
	w.WriteUint32(p.BankCap)
	w.WriteUint8(p.VariantId)
	w.WriteUint8(p.HullTier)
	w.WriteUint8(p.RiggingTier)
	w.WriteUint8(p.CannonTier)
	w.WriteUint16(p.CargoSlotsUsed)
	w.WriteUint16(p.MaxCargoSlots)

	w.WriteUint16(uint16(len(p.Cargo)))
	for _, c := range p.Cargo {
		w.WriteUint8(c.CommodityId)
		w.WriteUint16(c.Quantity)
	}

	w.WriteUint16(uint16(len(p.Catalog)))
	for _, m := range p.Catalog {
		w.WriteUint8(m.CommodityId)
		w.WriteUint16(m.BuyPrice)
		w.WriteUint16(m.SellPrice)
	}

	w.WriteUint16(p.WoodBuyPrice)
	w.WriteUint16(p.WoodSellPrice)

	return w.Bytes(), nil
}

func DecodeMsgPortMarket(packet []byte) (*MsgPortMarketPayload, error) {
	r := NewReader(packet)
	op, err := r.ReadUint8()
	if err != nil {
		return nil, err
	}
	if Opcode(op) != MsgPortMarket {
		return nil, fmt.Errorf("%w: expected MsgPortMarket (0x14), got 0x%02x", ErrUnknownOpcode, op)
	}

	islandId, err := r.ReadUint8()
	if err != nil {
		return nil, err
	}

	bankGold, err := r.ReadUint32()
	if err != nil {
		return nil, err
	}

	bankCap, err := r.ReadUint32()
	if err != nil {
		return nil, err
	}

	variantId, err := r.ReadUint8()
	if err != nil {
		return nil, err
	}

	hullTier, err := r.ReadUint8()
	if err != nil {
		return nil, err
	}

	riggingTier, err := r.ReadUint8()
	if err != nil {
		return nil, err
	}

	cannonTier, err := r.ReadUint8()
	if err != nil {
		return nil, err
	}

	cargoSlotsUsed, err := r.ReadUint16()
	if err != nil {
		return nil, err
	}

	maxCargoSlots, err := r.ReadUint16()
	if err != nil {
		return nil, err
	}

	cargoCount, err := r.ReadUint16()
	if err != nil {
		return nil, err
	}
	cargo := make([]CargoItemSnapshot, 0, cargoCount)
	for i := 0; i < int(cargoCount); i++ {
		cid, err := r.ReadUint8()
		if err != nil {
			return nil, err
		}
		qty, err := r.ReadUint16()
		if err != nil {
			return nil, err
		}
		cargo = append(cargo, CargoItemSnapshot{
			CommodityId: cid,
			Quantity:    qty,
		})
	}

	catalogCount, err := r.ReadUint16()
	if err != nil {
		return nil, err
	}
	catalog := make([]MarketItemSnapshot, 0, catalogCount)
	for i := 0; i < int(catalogCount); i++ {
		cid, err := r.ReadUint8()
		if err != nil {
			return nil, err
		}
		buyPrice, err := r.ReadUint16()
		if err != nil {
			return nil, err
		}
		sellPrice, err := r.ReadUint16()
		if err != nil {
			return nil, err
		}
		catalog = append(catalog, MarketItemSnapshot{
			CommodityId: cid,
			BuyPrice:    buyPrice,
			SellPrice:   sellPrice,
		})
	}

	woodBuyPrice, err := r.ReadUint16()
	if err != nil {
		return nil, err
	}

	woodSellPrice, err := r.ReadUint16()
	if err != nil {
		return nil, err
	}

	if r.Remaining() != 0 {
		return nil, fmt.Errorf("%w: trailing %d bytes", ErrInvalidValue, r.Remaining())
	}

	return &MsgPortMarketPayload{
		IslandId:       islandId,
		BankGold:       bankGold,
		BankCap:        bankCap,
		VariantId:      variantId,
		HullTier:       hullTier,
		RiggingTier:    riggingTier,
		CannonTier:     cannonTier,
		CargoSlotsUsed: cargoSlotsUsed,
		MaxCargoSlots:  maxCargoSlots,
		Cargo:          cargo,
		Catalog:        catalog,
		WoodBuyPrice:   woodBuyPrice,
		WoodSellPrice:  woodSellPrice,
	}, nil
}
