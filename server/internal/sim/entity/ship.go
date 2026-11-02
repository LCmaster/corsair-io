package entity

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
	repairCooldownSec    float32
	hookState            uint8
	reelingCrateID       uint32
	reelTimerSec         float32
	gold                 uint32
	wood                 uint16
	bankGold             uint32
	cargo                map[uint8]uint16
	shipVariant          uint8
	upgrades             [3]uint8
	crew                 []string
	crewCooldowns        []float32
	isDocked             bool
	dockedIslandId       uint8
	combatLockoutSec     float32
	collisionEscapeTimer float32
	invulnerableSec      float32
	lastAttackerID       uint32
}

// ShipVariant defines specifications for ship hull variants.
type ShipVariant struct {
	ID           uint8
	Name         string
	BaseHP       uint16
	MaxSpeed     float32
	CargoHold    uint16
	Cannons      uint8
	BaseCost     uint32
	CrewCapacity uint8
}

var ShipVariants = []ShipVariant{
	{ID: 0, Name: "Survival Raft", BaseHP: 100, MaxSpeed: 40.0, CargoHold: 16, Cannons: 2, BaseCost: 0, CrewCapacity: 1},
	{ID: 1, Name: "Reinforced Sloop", BaseHP: 130, MaxSpeed: 30.0, CargoHold: 24, Cannons: 2, BaseCost: 350, CrewCapacity: 2},
	{ID: 2, Name: "Raider Sloop", BaseHP: 90, MaxSpeed: 35.0, CargoHold: 12, Cannons: 4, BaseCost: 450, CrewCapacity: 2},
	{ID: 3, Name: "Raider Brig", BaseHP: 220, MaxSpeed: 30.0, CargoHold: 60, Cannons: 4, BaseCost: 1200, CrewCapacity: 4},
	{ID: 4, Name: "Heavy Brig", BaseHP: 300, MaxSpeed: 26.0, CargoHold: 80, Cannons: 6, BaseCost: 2000, CrewCapacity: 4},
	{ID: 5, Name: "War Galleon", BaseHP: 450, MaxSpeed: 25.0, CargoHold: 120, Cannons: 8, BaseCost: 4000, CrewCapacity: 6},
	{ID: 6, Name: "Trade Galleon", BaseHP: 400, MaxSpeed: 22.0, CargoHold: 200, Cannons: 6, BaseCost: 5000, CrewCapacity: 6},
}

func GetShipVariant(id uint8) ShipVariant {
	if int(id) < len(ShipVariants) {
		return ShipVariants[id]
	}
	return ShipVariants[0]
}

func NewShipEntity(id uint32, captain string, x, z float32) *ShipEntity {
	crew := make([]string, 0, 1)
	if captain != "" {
		crew = append(crew, captain)
	}
	crewCooldowns := make([]float32, len(crew))
	return &ShipEntity{
		id:            id,
		captainName:   captain,
		crew:          crew,
		crewCooldowns: crewCooldowns,
		x:             x,
		z:             z,
		prevX:         x,
		prevZ:         z,
		radius:        12.0, // standard Sloop collision radius
		health:        100,
		maxHealth:     100,
		cargo:         make(map[uint8]uint16),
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
func (s *ShipEntity) Crew() []string {
	res := make([]string, len(s.crew))
	copy(res, s.crew)
	return res
}
func (s *ShipEntity) CrewCount() int {
	return len(s.crew)
}
func (s *ShipEntity) CrewCapacity() uint8 {
	cap := GetShipVariant(s.shipVariant).CrewCapacity
	if cap == 0 {
		return 1
	}
	return cap
}
func (s *ShipEntity) AddCrewMember(name string) bool {
	if len(s.crew) >= int(s.CrewCapacity()) {
		return false
	}
	s.crew = append(s.crew, name)
	s.crewCooldowns = append(s.crewCooldowns, 0)
	return true
}
func (s *ShipEntity) RemoveCrewMember(name string) bool {
	for i, m := range s.crew {
		if m == name {
			s.crew = append(s.crew[:i], s.crew[i+1:]...)
			if i < len(s.crewCooldowns) {
				s.crewCooldowns = append(s.crewCooldowns[:i], s.crewCooldowns[i+1:]...)
			}
			return true
		}
	}
	return false
}
func (s *ShipEntity) RemoveLastCrewMember() (string, bool) {
	if len(s.crew) <= 1 {
		return "", false
	}
	last := s.crew[len(s.crew)-1]
	s.crew = s.crew[:len(s.crew)-1]
	if len(s.crewCooldowns) > len(s.crew) {
		s.crewCooldowns = s.crewCooldowns[:len(s.crew)]
	}
	return last, true
}
func (s *ShipEntity) SetCrew(crew []string) {
	s.crew = make([]string, len(crew))
	copy(s.crew, crew)
	s.crewCooldowns = make([]float32, len(crew))
}
func (s *ShipEntity) CrewCooldowns() []float32 {
	res := make([]float32, len(s.crewCooldowns))
	copy(res, s.crewCooldowns)
	return res
}
func (s *ShipEntity) CrewCooldown(idx int) float32 {
	if idx >= 0 && idx < len(s.crewCooldowns) {
		return s.crewCooldowns[idx]
	}
	return 0
}
func (s *ShipEntity) SetCrewCooldown(idx int, cd float32) {
	if idx >= 0 && idx < len(s.crewCooldowns) {
		if cd < 0 {
			cd = 0
		}
		s.crewCooldowns[idx] = cd
	}
}
func (s *ShipEntity) IsCrewReady(idx int) bool {
	if idx >= 0 && idx < len(s.crewCooldowns) {
		return s.crewCooldowns[idx] <= 0
	}
	return false
}
func (s *ShipEntity) ReadyCrewCount() int {
	count := 0
	for _, cd := range s.crewCooldowns {
		if cd <= 0 {
			count++
		}
	}
	return count
}
func (s *ShipEntity) NextReadyCrewIndex() int {
	for i, cd := range s.crewCooldowns {
		if cd <= 0 {
			return i
		}
	}
	return -1
}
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
func (s *ShipEntity) SetReloadCooldownSec(cd float32) {
	if cd < 0 {
		cd = 0
	}
	s.reloadCooldownSec = cd
	if len(s.crewCooldowns) > 0 {
		s.crewCooldowns[0] = cd
	}
}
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
func (s *ShipEntity) RepairCooldownSec() float32      { return s.repairCooldownSec }
func (s *ShipEntity) SetRepairCooldownSec(cd float32) { s.repairCooldownSec = cd }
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
	cap := int(variant.CrewCapacity)
	if cap > 0 && len(s.crew) > cap {
		s.crew = s.crew[:cap]
		if len(s.crewCooldowns) > cap {
			s.crewCooldowns = s.crewCooldowns[:cap]
		}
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

// StepCooldowns decrements weapon, combat lockout, escape steering, and invulnerability timers.
func (s *ShipEntity) StepCooldowns(dt float32) {
	if s.reloadCooldownSec > 0 {
		s.reloadCooldownSec -= dt
		if s.reloadCooldownSec < 0 {
			s.reloadCooldownSec = 0
		}
	}
	for i := range s.crewCooldowns {
		if s.crewCooldowns[i] > 0 {
			s.crewCooldowns[i] -= dt
			if s.crewCooldowns[i] < 0 {
				s.crewCooldowns[i] = 0
			}
		}
	}
	if s.ReadyCrewCount() > 0 {
		s.reloadCooldownSec = 0
	} else if len(s.crewCooldowns) > 0 {
		minCD := s.crewCooldowns[0]
		for _, cd := range s.crewCooldowns[1:] {
			if cd < minCD {
				minCD = cd
			}
		}
		s.reloadCooldownSec = minCD
	}
	if s.hookCooldownSec > 0 {
		s.hookCooldownSec -= dt
		if s.hookCooldownSec < 0 {
			s.hookCooldownSec = 0
		}
	}
	if s.repairCooldownSec > 0 {
		s.repairCooldownSec -= dt
		if s.repairCooldownSec < 0 {
			s.repairCooldownSec = 0
		}
	}
	if s.combatLockoutSec > 0 {
		s.combatLockoutSec -= dt
		if s.combatLockoutSec < 0 {
			s.combatLockoutSec = 0
		}
	}
	if s.collisionEscapeTimer > 0 {
		s.collisionEscapeTimer -= dt
		if s.collisionEscapeTimer < 0 {
			s.collisionEscapeTimer = 0
		}
	}
	if s.invulnerableSec > 0 {
		s.invulnerableSec -= dt
		if s.invulnerableSec < 0 {
			s.invulnerableSec = 0
		}
	}
}

