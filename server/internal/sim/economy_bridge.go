package sim

import (
	"github.com/LCmaster/corsair-io/server/internal/sim/economy"
)

// Re-exported economy constants
const (
	CombatLockoutDurationSec = economy.CombatLockoutDurationSec
	MaxDockingSpeed          = economy.MaxDockingSpeed
	WoodPlankBuyPrice        = economy.WoodPlankBuyPrice
	WoodPlankSellPrice       = economy.WoodPlankSellPrice
	DefaultBankCap           = economy.DefaultBankCap
	UpgradeTier1Cost         = economy.UpgradeTier1Cost
	UpgradeTier2Cost         = economy.UpgradeTier2Cost
	UpgradeTier3Cost         = economy.UpgradeTier3Cost
)

// Re-exported economy errors
var (
	ErrDockCombatLockout    = economy.ErrDockCombatLockout
	ErrDockNotNearIsland    = economy.ErrDockNotNearIsland
	ErrDockMovingTooFast    = economy.ErrDockMovingTooFast
	ErrNotDocked            = economy.ErrNotDocked
	ErrInsufficientGold     = economy.ErrInsufficientGold
	ErrInsufficientBankGold = economy.ErrInsufficientBankGold
	ErrBankCapExceeded      = economy.ErrBankCapExceeded
	ErrInsufficientWood     = economy.ErrInsufficientWood
	ErrCargoHoldFull        = economy.ErrCargoHoldFull
	ErrInsufficientCargo    = economy.ErrInsufficientCargo
	ErrInvalidUpgradeTier   = economy.ErrInvalidUpgradeTier
	ErrInvalidShipVariant   = economy.ErrInvalidShipVariant
	ErrTradeInOverCapacity  = economy.ErrTradeInOverCapacity
	ErrInvalidCommodity     = economy.ErrInvalidCommodity
)

// Re-exported economy types
type PortHandler = economy.PortHandler

// Re-exported economy functions
var (
	NewPortHandler              = economy.NewPortHandler
	FindNearestIslandForDocking = economy.FindNearestIslandForDocking
	UpgradeCost                 = economy.UpgradeCost
	CalculateShipTradeInCredit  = economy.CalculateShipTradeInCredit
)

// ToggleDock switches a ship's state between moored in safe harbor and active sailing.
func ToggleDock(world *World, ship *ShipEntity) (bool, error) {
	return economy.ToggleDock(world.Islands(), ship)
}

// StepDocking handles docked ship constraints (keeping them anchored) and anti-drift boundary checks.
func StepDocking(world *World, dt float32) {
	economy.StepDocking(world.Islands(), world.Ships(), dt)
}
