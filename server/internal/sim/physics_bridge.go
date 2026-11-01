package sim

import (
	"github.com/LCmaster/corsair-io/server/internal/sim/physics"
)

// Re-exported physics constants
const (
	SloopMaxSpeed        = physics.SloopMaxSpeed
	SloopBattleSpeed     = physics.SloopBattleSpeed
	SloopAcceleration    = physics.SloopAcceleration
	SloopDragDecay       = physics.SloopDragDecay
	SloopKeelDragDecay   = physics.SloopKeelDragDecay
	SloopMaxTurnRate     = physics.SloopMaxTurnRate
	SloopMinTurnFloor    = physics.SloopMinTurnFloor
	SloopBattleTurnBonus = physics.SloopBattleTurnBonus
)

// Re-exported physics functions
var (
	NormalizeAngle           = physics.NormalizeAngle
	StepShipKinematics       = physics.StepShipKinematics
	ResolveShipCollisions    = physics.ResolveShipCollisions
	ResolveIslandCollisions  = physics.ResolveIslandCollisions
	ResolveIslandCollision   = physics.ResolveIslandCollision
	EvaluateSandbarDepth     = physics.EvaluateSandbarDepth
	CalculateSandbarModifier = physics.CalculateSandbarModifier
	ClampWorldBounds         = physics.ClampWorldBounds
	ClampCrateBounds         = physics.ClampCrateBounds
)
