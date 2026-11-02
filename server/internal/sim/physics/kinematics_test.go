package physics_test

import (
	"math"
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/sim/entity"
	"github.com/LCmaster/corsair-io/server/internal/sim/physics"
)

func TestKinematics_AccelerationAndDrag(t *testing.T) {
	ship := entity.NewShipEntity(1, "TestShip", 0, 0)
	dt := float32(0.05) // 20 Hz

	// Throttle = 1 (Full ahead)
	ship.SetThrottle(1)
	ship.SetRudder(0)

	// Step for 1 second (20 ticks)
	for i := 0; i < 20; i++ {
		physics.StepShipKinematics(ship, dt)
	}

	if ship.Speed() <= 0 {
		t.Fatalf("expected ship to accelerate forward, got speed %f", ship.Speed())
	}
	if ship.Speed() > physics.SloopMaxSpeed {
		t.Fatalf("expected speed not to exceed SloopMaxSpeed (%f), got %f", physics.SloopMaxSpeed, ship.Speed())
	}

	speedAfter1s := ship.Speed()

	// Throttle = 0 (Neutral drag decay)
	ship.SetThrottle(0)
	for i := 0; i < 20; i++ {
		physics.StepShipKinematics(ship, dt)
	}

	if ship.Speed() >= speedAfter1s {
		t.Fatalf("expected speed to decay with 0 throttle, was %f, now %f", speedAfter1s, ship.Speed())
	}
}

func TestKinematics_NoReverse(t *testing.T) {
	ship := entity.NewShipEntity(1, "TestShip", 0, 0)
	dt := float32(0.05)

	// Even if negative throttle or speed is attempted, it clamps to 0
	ship.SetThrottle(-1)
	ship.SetSpeed(-5.0)
	for i := 0; i < 40; i++ {
		physics.StepShipKinematics(ship, dt)
	}

	if ship.Speed() < 0 {
		t.Fatalf("expected speed never to be negative, got %f", ship.Speed())
	}
	if ship.Speed() != 0 {
		t.Fatalf("expected speed to be 0 at throttle <= 0, got %f", ship.Speed())
	}
}

func TestKinematics_SpeedScaledRudder(t *testing.T) {
	shipAtRest := entity.NewShipEntity(1, "RestShip", 0, 0)
	shipMoving := entity.NewShipEntity(2, "MovingShip", 0, 0)
	shipMoving.SetSpeed(20.0)

	dt := float32(0.05)

	// Full starboard rudder
	shipAtRest.SetRudder(1)
	shipMoving.SetRudder(1)

	physics.StepShipKinematics(shipAtRest, dt)
	physics.StepShipKinematics(shipMoving, dt)

	// Stationary ship turns with the 40% floor (1.2 * 0.40 * 0.05 = 0.024 rad)
	expectedRestTurn := float32(physics.SloopMaxTurnRate * physics.SloopMinTurnFloor * 1 * dt)
	if math.Abs(float64(shipAtRest.Heading()-expectedRestTurn)) > 1e-4 {
		t.Fatalf("expected stationary ship to turn at floor %f, got %f", expectedRestTurn, shipAtRest.Heading())
	}

	// Moving ship at 20 knots (speedRatio = 20/40 = 0.50 > 0.40 floor) turns faster
	if shipMoving.Heading() <= shipAtRest.Heading() {
		t.Fatalf("expected moving ship turn (%f) to exceed stationary turn (%f)", shipMoving.Heading(), shipAtRest.Heading())
	}
}

func TestKinematics_StationaryTurning_TurnFloor(t *testing.T) {
	ship := entity.NewShipEntity(1, "IdleShip", 100, 100)
	ship.SetSpeed(0)
	ship.SetThrottle(0)
	ship.SetRudder(1) // Starboard

	dt := float32(1.0) // 1 second
	physics.StepShipKinematics(ship, dt)

	// Expected turn rate at rest = SloopMaxTurnRate * SloopMinTurnFloor * 1 = 1.2 * 0.40 = 0.48 rad
	expectedHeading := float32(physics.SloopMaxTurnRate * physics.SloopMinTurnFloor)
	if math.Abs(float64(ship.Heading()-expectedHeading)) > 1e-4 {
		t.Fatalf("expected 1s stationary turn of %f rad, got %f rad", expectedHeading, ship.Heading())
	}

	// Position must remain unchanged at (100, 100)
	if ship.X() != 100 || ship.Z() != 100 {
		t.Fatalf("expected stationary turn not to displace position, got (%f, %f)", ship.X(), ship.Z())
	}
}

func TestKinematics_StationaryTurning_NoLateralDrift(t *testing.T) {
	ship := entity.NewShipEntity(1, "PivotShip", 50, 50)
	ship.SetSpeed(0)
	ship.SetThrottle(0)
	ship.SetRudder(-1) // Port

	dt := float32(0.05)
	for i := 0; i < 20; i++ {
		physics.StepShipKinematics(ship, dt)
	}

	if ship.LateralSpeed() != 0 {
		t.Fatalf("expected stationary turn to have 0 lateral drift, got %f", ship.LateralSpeed())
	}
	if ship.X() != 50 || ship.Z() != 50 {
		t.Fatalf("expected stationary turn to have 0 positional drift, got (%f, %f)", ship.X(), ship.Z())
	}
}

func TestKinematics_MooredShip_NoTurning(t *testing.T) {
	ship := entity.NewShipEntity(1, "MooredShip", 200, 200)
	ship.SetDocked(true, 1)
	ship.SetRudder(1) // Try steering starboard while moored

	dt := float32(0.05)
	physics.StepShipKinematics(ship, dt)

	if ship.Heading() != 0 {
		t.Fatalf("expected moored ship heading locked at 0, got %f", ship.Heading())
	}
}

func TestKinematics_SpeedScaledTurning_Continuity(t *testing.T) {
	// Below floor speed (e.g. speed = 5 knots, speedRatio = 5/25 = 0.20 < 0.40 floor) -> uses floor 0.40
	shipSlow := entity.NewShipEntity(1, "SlowShip", 0, 0)
	shipSlow.SetSpeed(5.0)
	shipSlow.SetRudder(1)

	// Stationary ship (speed = 0 knots) -> uses floor 0.40
	shipRest := entity.NewShipEntity(2, "RestShip", 0, 0)
	shipRest.SetSpeed(0.0)
	shipRest.SetRudder(1)

	dt := float32(0.05)
	physics.StepShipKinematics(shipSlow, dt)
	physics.StepShipKinematics(shipRest, dt)

	if math.Abs(float64(shipSlow.Heading()-shipRest.Heading())) > 1e-4 {
		t.Fatalf("expected sub-floor speeds to match stationary floor turn rate, got slow=%f rest=%f",
			shipSlow.Heading(), shipRest.Heading())
	}
}

func TestKinematics_Determinism(t *testing.T) {
	ship1 := entity.NewShipEntity(1, "S1", 100, 100)
	ship2 := entity.NewShipEntity(2, "S2", 100, 100)
	dt := float32(0.05)

	ship1.SetThrottle(1)
	ship1.SetRudder(1)

	ship2.SetThrottle(1)
	ship2.SetRudder(1)

	for i := 0; i < 100; i++ {
		physics.StepShipKinematics(ship1, dt)
		physics.StepShipKinematics(ship2, dt)
	}

	if math.Abs(float64(ship1.X()-ship2.X())) > 1e-6 ||
		math.Abs(float64(ship1.Z()-ship2.Z())) > 1e-6 ||
		math.Abs(float64(ship1.Heading()-ship2.Heading())) > 1e-6 ||
		math.Abs(float64(ship1.Speed()-ship2.Speed())) > 1e-6 {
		t.Fatalf("non-deterministic kinematics: ship1=(%f,%f,h=%f,s=%f), ship2=(%f,%f,h=%f,s=%f)",
			ship1.X(), ship1.Z(), ship1.Heading(), ship1.Speed(),
			ship2.X(), ship2.Z(), ship2.Heading(), ship2.Speed())
	}
}

func TestKinematics_SteppedSailNotches(t *testing.T) {
	dt := float32(0.05)

	// Test all 5 stepped forward notches for Raft (40.0 kt): 0.0, 8.0, 16.0, 24.0, 32.0, 40.0 knots
	expectedSpeeds := []float32{0.0, 8.0, 16.0, 24.0, 32.0, 40.0}

	for notch := int8(0); notch <= 5; notch++ {
		ship := entity.NewShipEntity(uint32(notch+1), "NotchShip", 0, 0)
		ship.SetThrottle(notch)
		for i := 0; i < 60; i++ {
			physics.StepShipKinematics(ship, dt)
		}
		expected := expectedSpeeds[notch]
		if math.Abs(float64(ship.Speed()-expected)) > 0.05 {
			t.Fatalf("expected notch %d to reach %f knots, got %f", notch, expected, ship.Speed())
		}
	}
}

func TestKinematics_BattleSailsTurnBonus(t *testing.T) {
	dt := float32(0.05)

	// Ship at Battle Sails (notch 3)
	shipBattle := entity.NewShipEntity(1, "Battle", 0, 0)
	shipBattle.SetSpeed(15.0)
	shipBattle.SetThrottle(3)
	shipBattle.SetRudder(1)

	// Ship at Full Sails (notch 5) at same speed
	shipFull := entity.NewShipEntity(2, "Full", 0, 0)
	shipFull.SetSpeed(15.0)
	shipFull.SetThrottle(5)
	shipFull.SetRudder(1)

	physics.StepShipKinematics(shipBattle, dt)
	physics.StepShipKinematics(shipFull, dt)

	// Battle Sails heading delta should be 1.35x of Full Sails heading delta
	expectedRatio := physics.SloopBattleTurnBonus
	actualRatio := shipBattle.Heading() / shipFull.Heading()
	if math.Abs(float64(actualRatio-expectedRatio)) > 0.05 {
		t.Fatalf("expected Battle Sails turn bonus ratio %f, got %f", expectedRatio, actualRatio)
	}
}

func TestKinematics_KeelSlipLateralDrift(t *testing.T) {
	dt := float32(0.05)

	ship := entity.NewShipEntity(1, "DriftShip", 0, 0)
	ship.SetSpeed(20.0)
	ship.SetThrottle(5)
	ship.SetRudder(1) // hard starboard

	// Turn for 0.5s: lateral slip should accumulate
	for i := 0; i < 10; i++ {
		physics.StepShipKinematics(ship, dt)
	}

	if ship.LateralSpeed() == 0 {
		t.Fatalf("expected non-zero lateral keel slip during sharp turn, got 0")
	}

	// Release rudder: lateral slip should decay towards 0
	ship.SetRudder(0)
	for i := 0; i < 30; i++ {
		physics.StepShipKinematics(ship, dt)
	}

	if math.Abs(float64(ship.LateralSpeed())) > 0.05 {
		t.Fatalf("expected lateral slip to decay after straightening out, got %f", ship.LateralSpeed())
	}
}

func TestKinematics_VariantAndSailUpgradeSpeed(t *testing.T) {
	dt := float32(0.05)

	// Survival Raft (Variant 0): MaxSpeed = 40.0 knots
	raft := entity.NewShipEntity(1, "Raft", 0, 0)
	raft.SetShipVariant(0)
	raft.SetThrottle(5) // Full sails
	for i := 0; i < 100; i++ {
		physics.StepShipKinematics(raft, dt)
	}
	if math.Abs(float64(raft.Speed()-40.0)) > 0.05 {
		t.Fatalf("expected Survival Raft to reach 40.0 kt, got %f", raft.Speed())
	}

	// Raider Sloop (Variant 2): MaxSpeed = 35.0 knots
	raider := entity.NewShipEntity(2, "Raider", 0, 0)
	raider.SetShipVariant(2)
	raider.SetThrottle(5)
	for i := 0; i < 100; i++ {
		physics.StepShipKinematics(raider, dt)
	}
	if math.Abs(float64(raider.Speed()-35.0)) > 0.05 {
		t.Fatalf("expected Raider Sloop to reach 35.0 kt, got %f", raider.Speed())
	}

	// Reinforced Sloop (Variant 1): MaxSpeed = 30.0 knots
	reinforced := entity.NewShipEntity(3, "Reinforced", 0, 0)
	reinforced.SetShipVariant(1)
	reinforced.SetThrottle(5)
	for i := 0; i < 100; i++ {
		physics.StepShipKinematics(reinforced, dt)
	}
	if math.Abs(float64(reinforced.Speed()-30.0)) > 0.05 {
		t.Fatalf("expected Reinforced Sloop to reach 30.0 kt, got %f", reinforced.Speed())
	}

	// Raider Brig (Variant 3): MaxSpeed = 30.0 knots
	brig := entity.NewShipEntity(4, "Brig", 0, 0)
	brig.SetShipVariant(3)
	brig.SetThrottle(5)
	for i := 0; i < 100; i++ {
		physics.StepShipKinematics(brig, dt)
	}
	if math.Abs(float64(brig.Speed()-30.0)) > 0.05 {
		t.Fatalf("expected Raider Brig to reach 30.0 kt, got %f", brig.Speed())
	}

	// War Galleon (Variant 5): MaxSpeed = 25.0 knots
	galleon := entity.NewShipEntity(5, "Galleon", 0, 0)
	galleon.SetShipVariant(5)
	galleon.SetThrottle(5)
	for i := 0; i < 100; i++ {
		physics.StepShipKinematics(galleon, dt)
	}
	if math.Abs(float64(galleon.Speed()-25.0)) > 0.05 {
		t.Fatalf("expected War Galleon to reach 25.0 kt, got %f", galleon.Speed())
	}

	// Sail/Rigging Upgrade on Raider: Tier 3 (+6.0 kt) -> 41.0 knots
	raider.SetUpgradeTier(1, 3)
	for i := 0; i < 100; i++ {
		physics.StepShipKinematics(raider, dt)
	}
	if math.Abs(float64(raider.Speed()-41.0)) > 0.05 {
		t.Fatalf("expected Raider Sloop with Tier 3 Rigging to reach 41.0 kt, got %f", raider.Speed())
	}
}
