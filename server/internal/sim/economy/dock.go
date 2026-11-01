package economy

import (
	"errors"
	"math"

	"github.com/LCmaster/corsair-io/server/internal/config"
	"github.com/LCmaster/corsair-io/server/internal/sim/entity"
	"github.com/LCmaster/corsair-io/server/internal/sim/spatial"
)

const (
	// CombatLockoutDurationSec is the 10-second Safe Harbor docking lockout after dealing or taking combat damage.
	CombatLockoutDurationSec float32 = 10.0
	// MaxDockingSpeed is the maximum speed permitted to initiate a docking maneuver (knots).
	MaxDockingSpeed float32 = 15.0
)

var (
	ErrDockCombatLockout = errors.New("cannot dock while in combat lockout")
	ErrDockNotNearIsland = errors.New("not within island docking perimeter")
	ErrDockMovingTooFast = errors.New("ship moving too fast to dock safely")
)

// FindNearestIslandForDocking finds an island whose territory boundary (or DockRadius fallback) contains the ship.
func FindNearestIslandForDocking(islands []config.Island, ship *entity.ShipEntity) (config.Island, bool) {
	var nearest config.Island
	minDist := float32(math.MaxFloat32)
	found := false

	for _, isle := range islands {
		dx := ship.X() - isle.X
		dz := ship.Z() - isle.Z
		dist := float32(math.Sqrt(float64(dx*dx + dz*dz)))

		isInside := false
		if len(isle.Boundary) > 0 {
			// Shape-aware territory check: ship can initiate docking anywhere inside island boundary
			isInside = spatial.PointInPolygon(dx, dz, isle.Boundary)
		} else {
			// Legacy fallback circular docking perimeter
			isInside = dist <= isle.DockRadius
		}

		if isInside {
			if dist < minDist {
				minDist = dist
				nearest = isle
				found = true
			}
		}
	}

	return nearest, found
}

// ToggleDock switches a ship's state between moored in safe harbor and active sailing.
func ToggleDock(islands []config.Island, ship *entity.ShipEntity) (bool, error) {
	if ship.IsDocked() {
		// Undock / Cast off: apply gentle outward unmooring impulse away from island center
		dockedIslandId := ship.DockedIslandID()
		var isleCenter config.Island
		found := false
		for _, isle := range islands {
			if uint8(isle.Id) == dockedIslandId {
				isleCenter = isle
				found = true
				break
			}
		}
		if !found {
			isleCenter, found = FindNearestIslandForDocking(islands, ship)
		}

		ship.SetDocked(false, 0)

		if found {
			dx := ship.X() - isleCenter.X
			dz := ship.Z() - isleCenter.Z
			dist := float32(math.Sqrt(float64(dx*dx + dz*dz)))
			if dist > 0.001 {
				dirX := dx / dist
				dirZ := dz / dist
				outwardHeading := float32(math.Atan2(float64(dirX), float64(dirZ)))
				ship.SetHeading(outwardHeading)
				ship.SetSpeed(3.0)
				ship.SetThrottle(1)
			}
		}
		return false, nil
	}

	// Must be within an island's safe harbor dock radius (upon entering the ring, docking is allowed without waiting period)
	island, found := FindNearestIslandForDocking(islands, ship)
	if !found {
		return false, ErrDockNotNearIsland
	}

	// Moor the vessel safely and clear combat lockout
	ship.SetDocked(true, uint8(island.Id))
	ship.SetCombatLockoutSec(0)
	return true, nil
}

// StepDocking handles docked ship constraints (keeping them anchored) and anti-drift boundary checks.
func StepDocking(islands []config.Island, ships []*entity.ShipEntity, dt float32) {
	for _, ship := range ships {
		if !ship.IsDocked() {
			continue
		}

		// Keep moored ship stationary: throttle, speed, rudder are 0
		ship.SetThrottle(0)
		ship.SetSpeed(0)
		ship.SetRudder(0)
		ship.SetLateralSpeed(0)

		// Verify ship hasn't drifted outside docking radius + 15m tolerance
		dockedID := ship.DockedIslandID()
		found := false
		for _, isle := range islands {
			if uint8(isle.Id) == dockedID {
				found = true
				dx := ship.X() - isle.X
				dz := ship.Z() - isle.Z
				dist := float32(math.Sqrt(float64(dx*dx + dz*dz)))

				outside := false
				if len(isle.Boundary) > 0 {
					// Polygon boundary check with 15m safety tolerance
					_, _, _, _, edgeDist, inside := spatial.ClosestPointOnPolygon(dx, dz, isle.Boundary)
					if !inside && edgeDist > 15.0 {
						outside = true
					}
				} else {
					if dist > isle.DockRadius+15.0 {
						outside = true
					}
				}

				if outside {
					// Forced undock if dragged or knocked outside safe harbor
					ship.SetDocked(false, 0)
				}
				break
			}
		}
		if !found && len(islands) > 0 {
			ship.SetDocked(false, 0)
		}
	}
}
