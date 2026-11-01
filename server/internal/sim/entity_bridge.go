package sim

import (
	"github.com/LCmaster/corsair-io/server/internal/sim/entity"
)

// Re-exported entity types and constants for backwards-compatibility.
type (
	EntityType       = entity.EntityType
	Entity           = entity.Entity
	ShipEntity       = entity.ShipEntity
	ProjectileEntity = entity.ProjectileEntity
	CrateEntity      = entity.CrateEntity
	ShipVariant      = entity.ShipVariant
)

const (
	EntityShip       = entity.EntityShip
	EntityProjectile = entity.EntityProjectile
	EntityCrate      = entity.EntityCrate

	HookStateIdle     = entity.HookStateIdle
	HookStateReeling  = entity.HookStateReeling
	HookStateCooldown = entity.HookStateCooldown
)

var (
	NewShipEntity        = entity.NewShipEntity
	NewProjectileEntity  = entity.NewProjectileEntity
	NewCrateEntity       = entity.NewCrateEntity
	NewGoldenCrateEntity = entity.NewGoldenCrateEntity
	ShipVariants         = entity.ShipVariants
	GetShipVariant       = entity.GetShipVariant
)
