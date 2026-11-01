package sim

import (
	"github.com/LCmaster/corsair-io/server/internal/sim/bot"
)

// Re-exported bot types
type (
	BotManager   = bot.BotManager
	BotArchetype = bot.BotArchetype
)

// Re-exported bot constants
const (
	BotArchetypeTrader  = bot.BotArchetypeTrader
	BotArchetypePatrol  = bot.BotArchetypePatrol
	BotArchetypeCorsair = bot.BotArchetypeCorsair

	DefaultMaxPlayers  = bot.DefaultMaxPlayers
	DefaultTargetBots  = bot.DefaultTargetBots

	BotDecisionIntervalSec = bot.BotDecisionIntervalSec
	BotCombatAggroRange    = bot.BotCombatAggroRange
	BotPatrolAggroRange    = bot.BotPatrolAggroRange
	BotDeAggroDistance     = bot.BotDeAggroDistance
	BotMaxChaseDurationSec = bot.BotMaxChaseDurationSec
	BotCombatCircleRadius  = bot.BotCombatCircleRadius
)

var (
	NewBotManager          = bot.NewBotManager
	CheckBoundaryAvoidance = bot.CheckBoundaryAvoidance
	CheckIslandAvoidance   = bot.CheckIslandAvoidance
)
