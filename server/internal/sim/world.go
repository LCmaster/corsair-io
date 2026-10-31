package sim

import (
	"math"
	"sync"
	"sync/atomic"

	"github.com/LCmaster/corsair-io/server/internal/config"
	"github.com/LCmaster/corsair-io/server/internal/protocol"
)

// EntityType identifies the kind of entity in the simulation world.
type EntityType uint8

const (
	EntityShip EntityType = iota + 1
	EntityProjectile
	EntityCrate
)

// Entity is the common interface implemented by all simulated objects.
type Entity interface {
	ID() uint32
	Type() EntityType
	X() float32
	Z() float32
}

// DeadShipRecord holds the state of a sunk ship so snapshots can continue centering on the wreck.
type DeadShipRecord struct {
	ShipID    uint32
	X, Z      float32
	Heading   float32
	MaxHealth uint16
}

// World holds all live simulation entities and handles ID allocation.
type World struct {
	size        float32
	nextID      atomic.Uint32
	mu          sync.RWMutex
	entities    map[uint32]Entity
	ships       map[uint32]*ShipEntity
	projectiles map[uint32]*ProjectileEntity
	crates      map[uint32]*CrateEntity
	deadShips   map[uint32]*DeadShipRecord
	events      []protocol.MsgCombatEventPayload
	islands     []config.Island
}

// NewWorld constructs a new World instance.
func NewWorld(size float32) *World {
	w := &World{
		size:        size,
		entities:    make(map[uint32]Entity),
		ships:       make(map[uint32]*ShipEntity),
		projectiles: make(map[uint32]*ProjectileEntity),
		crates:      make(map[uint32]*CrateEntity),
		deadShips:   make(map[uint32]*DeadShipRecord),
	}
	w.nextID.Store(1) // reserve 0 as invalid ID
	return w
}

// Size returns the world boundary extent.
func (w *World) Size() float32 {
	return w.size
}

// AllocID returns a unique non-zero entity ID.
func (w *World) AllocID() uint32 {
	return w.nextID.Add(1) - 1
}

// AddEntity registers an entity into the world.
func (w *World) AddEntity(e Entity) {
	w.mu.Lock()
	defer w.mu.Unlock()

	w.entities[e.ID()] = e
	switch v := e.(type) {
	case *ShipEntity:
		w.ships[e.ID()] = v
	case *ProjectileEntity:
		w.projectiles[e.ID()] = v
	case *CrateEntity:
		w.crates[e.ID()] = v
	}
}

// RemoveEntity deletes an entity by ID from the world.
func (w *World) RemoveEntity(id uint32) {
	w.mu.Lock()
	defer w.mu.Unlock()

	delete(w.entities, id)
	delete(w.ships, id)
	delete(w.projectiles, id)
	delete(w.crates, id)
}

// GetEntity returns an entity by ID if present.
func (w *World) GetEntity(id uint32) (Entity, bool) {
	w.mu.RLock()
	defer w.mu.RUnlock()

	e, ok := w.entities[id]
	return e, ok
}

// RecordEvent buffers a combat event to be dispatched in snapshots.
func (w *World) RecordEvent(ev protocol.MsgCombatEventPayload) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.events = append(w.events, ev)
}

// DrainEvents retrieves all buffered events and resets the buffer.
func (w *World) DrainEvents() []protocol.MsgCombatEventPayload {
	w.mu.Lock()
	defer w.mu.Unlock()
	if len(w.events) == 0 {
		return nil
	}
	evs := w.events
	w.events = nil
	return evs
}

// RecordDeadShip saves the final wreck location and stats of a sunk ship.
func (w *World) RecordDeadShip(shipID uint32, x, z, heading float32, maxHealth uint16) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.deadShips[shipID] = &DeadShipRecord{
		ShipID:    shipID,
		X:         x,
		Z:         z,
		Heading:   heading,
		MaxHealth: maxHealth,
	}
}

// GetDeadShip returns a dead ship record if it was recently sunk and not yet respawned.
func (w *World) GetDeadShip(shipID uint32) (*DeadShipRecord, bool) {
	w.mu.RLock()
	defer w.mu.RUnlock()
	rec, ok := w.deadShips[shipID]
	return rec, ok
}

// RemoveDeadShip removes the dead ship record upon respawn or disconnect.
func (w *World) RemoveDeadShip(shipID uint32) {
	w.mu.Lock()
	defer w.mu.Unlock()
	delete(w.deadShips, shipID)
}

// NewShip constructs a new ShipEntity in the world context.
func (w *World) NewShip(id uint32, captain string, x, z float32) *ShipEntity {
	return NewShipEntity(id, captain, x, z)
}

// Ships returns a snapshot slice of all active ships.
func (w *World) Ships() []*ShipEntity {
	w.mu.RLock()
	defer w.mu.RUnlock()

	res := make([]*ShipEntity, 0, len(w.ships))
	for _, s := range w.ships {
		res = append(res, s)
	}
	return res
}

// Projectiles returns a snapshot slice of all active projectiles.
func (w *World) Projectiles() []*ProjectileEntity {
	w.mu.RLock()
	defer w.mu.RUnlock()

	res := make([]*ProjectileEntity, 0, len(w.projectiles))
	for _, p := range w.projectiles {
		res = append(res, p)
	}
	return res
}

// Crates returns a snapshot slice of all active floating crates.
func (w *World) Crates() []*CrateEntity {
	w.mu.RLock()
	defer w.mu.RUnlock()

	res := make([]*CrateEntity, 0, len(w.crates))
	for _, c := range w.crates {
		res = append(res, c)
	}
	return res
}

// SetIslands configures the static islands in the world.
func (w *World) SetIslands(islands []config.Island) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.islands = make([]config.Island, len(islands))
	copy(w.islands, islands)
}

// Islands returns a copy of the static islands in the world.
func (w *World) Islands() []config.Island {
	w.mu.RLock()
	defer w.mu.RUnlock()
	res := make([]config.Island, len(w.islands))
	copy(res, w.islands)
	return res
}

// Hook state constants
const (
	HookStateIdle     uint8 = 0
	HookStateReeling  uint8 = 1
	HookStateCooldown uint8 = 2
)

// ShipEntity represents a sailing vessel.
type ShipEntity struct {
	id                   uint32
	captainName          string
	x                    float32
	z                    float32
	prevX                float32
	prevZ                float32
	heading              float32
	speed                float32
	lateralSpeed         float32
	throttle             int8
	rudder               int8
	radius               float32
	health               uint16
	maxHealth            uint16
	reloadCooldownSec    float32
	hookCooldownSec      float32
	hookState            uint8
	reelingCrateID       uint32
	reelTimerSec         float32
	gold                 uint32
	wood                 uint16
	bankGold             uint32
	cargo                map[uint8]uint16
	shipVariant          uint8
	upgrades             [3]uint8
	isDocked             bool
	dockedIslandId       uint8
	combatLockoutSec     float32
	collisionEscapeTimer float32
	invulnerableSec      float32
	lastAttackerID       uint32
}

// ShipVariant defines specifications for ship hull variants.
type ShipVariant struct {
	ID        uint8
	Name      string
	BaseHP    uint16
	MaxSpeed  float32
	CargoHold uint16
	Cannons   uint8
	BaseCost  uint32
}

var ShipVariants = []ShipVariant{
	{ID: 0, Name: "Standard Sloop", BaseHP: 100, MaxSpeed: 35.0, CargoHold: 16, Cannons: 2, BaseCost: 0},
	{ID: 1, Name: "Reinforced Sloop", BaseHP: 130, MaxSpeed: 30.0, CargoHold: 24, Cannons: 2, BaseCost: 350},
	{ID: 2, Name: "Raider Sloop", BaseHP: 90, MaxSpeed: 40.0, CargoHold: 12, Cannons: 4, BaseCost: 450},
	{ID: 3, Name: "Raider Brig", BaseHP: 220, MaxSpeed: 32.0, CargoHold: 60, Cannons: 4, BaseCost: 1200},
	{ID: 4, Name: "Heavy Brig", BaseHP: 300, MaxSpeed: 28.0, CargoHold: 80, Cannons: 6, BaseCost: 2000},
	{ID: 5, Name: "War Galleon", BaseHP: 450, MaxSpeed: 25.0, CargoHold: 120, Cannons: 8, BaseCost: 4000},
	{ID: 6, Name: "Trade Galleon", BaseHP: 400, MaxSpeed: 23.0, CargoHold: 200, Cannons: 6, BaseCost: 5000},
}

func GetShipVariant(id uint8) ShipVariant {
	if int(id) < len(ShipVariants) {
		return ShipVariants[id]
	}
	return ShipVariants[0]
}

func NewShipEntity(id uint32, captain string, x, z float32) *ShipEntity {
	return &ShipEntity{
		id:          id,
		captainName: captain,
		x:           x,
		z:           z,
		prevX:       x,
		prevZ:       z,
		radius:      12.0, // standard Sloop collision radius
		health:      100,
		maxHealth:   100,
		cargo:       make(map[uint8]uint16),
	}
}

func (s *ShipEntity) ID() uint32                 { return s.id }
func (s *ShipEntity) Type() EntityType           { return EntityShip }
func (s *ShipEntity) X() float32                 { return s.x }
func (s *ShipEntity) Z() float32                 { return s.z }
func (s *ShipEntity) PrevX() float32             { return s.prevX }
func (s *ShipEntity) PrevZ() float32             { return s.prevZ }
func (s *ShipEntity) SetPrevPos(x, z float32)    { s.prevX, s.prevZ = x, z }
func (s *ShipEntity) Heading() float32           { return s.heading }
func (s *ShipEntity) Speed() float32             { return s.speed }
func (s *ShipEntity) LateralSpeed() float32      { return s.lateralSpeed }
func (s *ShipEntity) Radius() float32            { return s.radius }
func (s *ShipEntity) Draft() float32 {
	switch {
	case s.shipVariant >= 5: // Galleons
		return 3.40
	case s.shipVariant >= 3: // Brigs
		return 2.20
	default: // Sloops
		return 1.10
	}
}
func (s *ShipEntity) CaptainName() string        { return s.captainName }
func (s *ShipEntity) SetPos(x, z float32)        { s.x, s.z = x, z }
func (s *ShipEntity) SetHeading(h float32)       { s.heading = h }
func (s *ShipEntity) SetSpeed(sp float32) {
	if sp < 0 {
		sp = 0
	}
	s.speed = sp
}
func (s *ShipEntity) SetLateralSpeed(sp float32) { s.lateralSpeed = sp }
func (s *ShipEntity) Throttle() int8             { return s.throttle }
func (s *ShipEntity) Rudder() int8               { return s.rudder }
func (s *ShipEntity) SetThrottle(t int8) {
	if t < 0 {
		t = 0
	} else if t > 5 {
		t = 5
	}
	s.throttle = t
}
func (s *ShipEntity) SetRudder(r int8)           { s.rudder = r }

func (s *ShipEntity) ReloadCooldownSec() float32      { return s.reloadCooldownSec }
func (s *ShipEntity) SetReloadCooldownSec(cd float32) { s.reloadCooldownSec = cd }
func (s *ShipEntity) Health() uint16                  { return s.health }
func (s *ShipEntity) MaxHealth() uint16               { return s.maxHealth }
func (s *ShipEntity) SetHealth(h uint16)              { s.health = h }
func (s *ShipEntity) SetMaxHealth(h uint16)           { s.maxHealth = h }
func (s *ShipEntity) ApplyDamage(dmg uint16) bool {
	if dmg >= s.health {
		s.health = 0
		return true // sunk
	}
	s.health -= dmg
	return false
}
func (s *ShipEntity) HookCooldownSec() float32        { return s.hookCooldownSec }
func (s *ShipEntity) SetHookCooldownSec(cd float32)   { s.hookCooldownSec = cd }
func (s *ShipEntity) HookState() uint8                { return s.hookState }
func (s *ShipEntity) SetHookState(st uint8)           { s.hookState = st }
func (s *ShipEntity) ReelingCrateID() uint32          { return s.reelingCrateID }
func (s *ShipEntity) SetReelingCrateID(id uint32)     { s.reelingCrateID = id }
func (s *ShipEntity) ReelTimerSec() float32           { return s.reelTimerSec }
func (s *ShipEntity) SetReelTimerSec(t float32)       { s.reelTimerSec = t }
func (s *ShipEntity) Gold() uint32                    { return s.gold }
func (s *ShipEntity) AddGold(amt uint32)              { s.gold += amt }
func (s *ShipEntity) SubGold(amt uint32) bool {
	if s.gold >= amt {
		s.gold -= amt
		return true
	}
	return false
}
func (s *ShipEntity) Wood() uint16                    { return s.wood }
func (s *ShipEntity) AddWood(amt uint16)              { s.wood += amt }
func (s *ShipEntity) SubWood(amt uint16) bool {
	if s.wood >= amt {
		s.wood -= amt
		return true
	}
	return false
}
func (s *ShipEntity) BankGold() uint32                { return s.bankGold }
func (s *ShipEntity) SetBankGold(amt uint32)          { s.bankGold = amt }
func (s *ShipEntity) AddBankGold(amt uint32)          { s.bankGold += amt }
func (s *ShipEntity) SubBankGold(amt uint32) bool {
	if s.bankGold >= amt {
		s.bankGold -= amt
		return true
	}
	return false
}
func (s *ShipEntity) ShipVariant() uint8              { return s.shipVariant }
func (s *ShipEntity) SetShipVariant(v uint8) {
	s.shipVariant = v
	variant := GetShipVariant(v)
	// Update base dimensions/stats
	switch {
	case v >= 5: // Galleons
		s.radius = 20.0
	case v >= 3: // Brigs
		s.radius = 16.0
	default: // Sloops
		s.radius = 12.0
	}
	s.maxHealth = variant.BaseHP + s.hullBonusHP()
	if s.health > s.maxHealth {
		s.health = s.maxHealth
	}
}
func (s *ShipEntity) Upgrades() [3]uint8              { return s.upgrades }
func (s *ShipEntity) UpgradeTier(track uint8) uint8 {
	if track < 3 {
		return s.upgrades[track]
	}
	return 0
}
func (s *ShipEntity) SetUpgradeTier(track, tier uint8) {
	if track < 3 && tier <= 3 {
		s.upgrades[track] = tier
		if track == 0 { // Hull upgrade updates max HP
			variant := GetShipVariant(s.shipVariant)
			s.maxHealth = variant.BaseHP + s.hullBonusHP()
		}
	}
}
func (s *ShipEntity) hullBonusHP() uint16 {
	switch s.upgrades[0] {
	case 1:
		return 20
	case 2:
		return 50
	case 3:
		return 100
	default:
		return 0
	}
}
func (s *ShipEntity) MaxCargoSlots() uint16 {
	return GetShipVariant(s.shipVariant).CargoHold
}
func (s *ShipEntity) MaxSpeed() float32 {
	variant := GetShipVariant(s.shipVariant)
	base := variant.MaxSpeed
	if base <= 0 {
		base = 35.0
	}
	// Rigging/Sail upgrades: Tier 1 (+1.5 kt), Tier 2 (+3.5 kt), Tier 3 (+6.0 kt)
	switch s.upgrades[1] {
	case 1:
		base += 1.5
	case 2:
		base += 3.5
	case 3:
		base += 6.0
	}
	return base
}
func (s *ShipEntity) CargoSlotsUsed() uint16 {
	var total uint16
	for _, q := range s.cargo {
		total += q
	}
	return total
}
func (s *ShipEntity) Cargo() map[uint8]uint16 {
	res := make(map[uint8]uint16, len(s.cargo))
	for k, v := range s.cargo {
		res[k] = v
	}
	return res
}
func (s *ShipEntity) CargoQty(id uint8) uint16 {
	return s.cargo[id]
}
func (s *ShipEntity) AddCargo(id uint8, qty uint16) bool {
	if s.CargoSlotsUsed()+qty > s.MaxCargoSlots() {
		return false
	}
	if s.cargo == nil {
		s.cargo = make(map[uint8]uint16)
	}
	s.cargo[id] += qty
	return true
}
func (s *ShipEntity) RemoveCargo(id uint8, qty uint16) bool {
	cur := s.cargo[id]
	if cur < qty {
		return false
	}
	if cur == qty {
		delete(s.cargo, id)
	} else {
		s.cargo[id] = cur - qty
	}
	return true
}
func (s *ShipEntity) ClearCargo() {
	s.cargo = make(map[uint8]uint16)
}
func (s *ShipEntity) IsDocked() bool                  { return s.isDocked }
func (s *ShipEntity) DockedIslandID() uint8           { return s.dockedIslandId }
func (s *ShipEntity) SetDocked(docked bool, islandID uint8) {
	s.isDocked = docked
	s.dockedIslandId = islandID
	if docked {
		s.throttle = 0
		s.speed = 0
		s.rudder = 0
		s.lateralSpeed = 0
	}
}
func (s *ShipEntity) CombatLockoutSec() float32        { return s.combatLockoutSec }
func (s *ShipEntity) SetCombatLockout(sec float32)     { s.combatLockoutSec = sec }
func (s *ShipEntity) SetCombatLockoutSec(sec float32)  { s.combatLockoutSec = sec }
func (s *ShipEntity) CollisionEscapeTimer() float32    { return s.collisionEscapeTimer }
func (s *ShipEntity) SetCollisionEscapeTimer(sec float32) {
	if sec < 0 {
		sec = 0
	}
	s.collisionEscapeTimer = sec
}
func (s *ShipEntity) InvulnerableSec() float32        { return s.invulnerableSec }
func (s *ShipEntity) SetInvulnerableSec(sec float32)  { s.invulnerableSec = sec }
func (s *ShipEntity) IsInvulnerable() bool            { return s.invulnerableSec > 0 }
func (s *ShipEntity) LastAttackerID() uint32          { return s.lastAttackerID }
func (s *ShipEntity) SetLastAttackerID(id uint32)     { s.lastAttackerID = id }

// ProjectileEntity represents an in-flight cannonball.
type ProjectileEntity struct {
	id            uint32
	sourceID      uint32
	x             float32
	z             float32
	targetX       float32
	targetZ       float32
	speed         float32
	flightTimeSec float32
}

func NewProjectileEntity(id, sourceID uint32, x, z, targetX, targetZ, speed, flightTime float32) *ProjectileEntity {
	return &ProjectileEntity{
		id:            id,
		sourceID:      sourceID,
		x:             x,
		z:             z,
		targetX:       targetX,
		targetZ:       targetZ,
		speed:         speed,
		flightTimeSec: flightTime,
	}
}

func (p *ProjectileEntity) ID() uint32                 { return p.id }
func (p *ProjectileEntity) Type() EntityType           { return EntityProjectile }
func (p *ProjectileEntity) X() float32                 { return p.x }
func (p *ProjectileEntity) Z() float32                 { return p.z }
func (p *ProjectileEntity) TargetX() float32           { return p.targetX }
func (p *ProjectileEntity) TargetZ() float32           { return p.targetZ }
func (p *ProjectileEntity) Speed() float32             { return p.speed }
func (p *ProjectileEntity) FlightTimeSec() float32     { return p.flightTimeSec }
func (p *ProjectileEntity) SetFlightTimeSec(t float32) { p.flightTimeSec = t }
func (p *ProjectileEntity) SetPos(x, z float32)        { p.x, p.z = x, z }
func (p *ProjectileEntity) SourceID() uint32           { return p.sourceID }
func (p *ProjectileEntity) Vx() float32 {
	dx := p.targetX - p.x
	dz := p.targetZ - p.z
	dist := float32(math.Sqrt(float64(dx*dx + dz*dz)))
	if dist <= 0.001 {
		return 0
	}
	return (dx / dist) * p.speed
}
func (p *ProjectileEntity) Vz() float32 {
	dx := p.targetX - p.x
	dz := p.targetZ - p.z
	dist := float32(math.Sqrt(float64(dx*dx + dz*dz)))
	if dist <= 0.001 {
		return 0
	}
	return (dz / dist) * p.speed
}

// CrateEntity represents floating loot.
type CrateEntity struct {
	id          uint32
	x           float32
	z           float32
	gold        uint32
	wood        uint16
	lifetimeSec float32
	isGolden    bool
}

func NewCrateEntity(id uint32, x, z float32, gold uint32, wood uint16) *CrateEntity {
	return &CrateEntity{
		id:          id,
		x:           x,
		z:           z,
		gold:        gold,
		wood:        wood,
		lifetimeSec: 180.0,
		isGolden:    false,
	}
}

// NewGoldenCrateEntity creates an event treasure crate that does not expire on a timer.
func NewGoldenCrateEntity(id uint32, x, z float32, gold uint32) *CrateEntity {
	return &CrateEntity{
		id:          id,
		x:           x,
		z:           z,
		gold:        gold,
		wood:        0,
		lifetimeSec: -1, // Negative lifetime indicates immortality until collected
		isGolden:    true,
	}
}

func (c *CrateEntity) ID() uint32             { return c.id }
func (c *CrateEntity) Type() EntityType       { return EntityCrate }
func (c *CrateEntity) X() float32             { return c.x }
func (c *CrateEntity) Z() float32             { return c.z }
func (c *CrateEntity) Gold() uint32           { return c.gold }
func (c *CrateEntity) Wood() uint16           { return c.wood }
func (c *CrateEntity) LifetimeSec() float32   { return c.lifetimeSec }
func (c *CrateEntity) SetLifetime(lt float32) { c.lifetimeSec = lt }
func (c *CrateEntity) SetPos(x, z float32)    { c.x, c.z = x, z }
func (c *CrateEntity) IsGolden() bool         { return c.isGolden }
func (c *CrateEntity) SetGolden(g bool)       { c.isGolden = g }
