package sim_test

import (
	"math"
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/sim"
)

func TestKinematics_AccelerationAndDrag(t *testing.T) {
	ship := sim.NewShipEntity(1, "TestShip", 0, 0)
	dt := float32(0.05) // 20 Hz

	// Throttle = 1 (Full ahead)
	ship.SetThrottle(1)
	ship.SetRudder(0)

	// Step for 1 second (20 ticks)
	for i := 0; i < 20; i++ {
		sim.StepShipKinematics(ship, dt)
	}

	if ship.Speed() <= 0 {
		t.Fatalf("expected ship to accelerate forward, got speed %f", ship.Speed())
	}
	if ship.Speed() > sim.SloopMaxSpeed {
		t.Fatalf("expected speed not to exceed SloopMaxSpeed (%f), got %f", sim.SloopMaxSpeed, ship.Speed())
	}

	speedAfter1s := ship.Speed()

	// Throttle = 0 (Neutral drag decay)
	ship.SetThrottle(0)
	for i := 0; i < 20; i++ {
		sim.StepShipKinematics(ship, dt)
	}

	if ship.Speed() >= speedAfter1s {
		t.Fatalf("expected speed to decay with 0 throttle, was %f, now %f", speedAfter1s, ship.Speed())
	}
}

func TestKinematics_NoReverse(t *testing.T) {
	ship := sim.NewShipEntity(1, "TestShip", 0, 0)
	dt := float32(0.05)

	// Even if negative throttle or speed is attempted, it clamps to 0
	ship.SetThrottle(-1)
	ship.SetSpeed(-5.0)
	for i := 0; i < 40; i++ {
		sim.StepShipKinematics(ship, dt)
	}

	if ship.Speed() < 0 {
		t.Fatalf("expected speed never to be negative, got %f", ship.Speed())
	}
	if ship.Speed() != 0 {
		t.Fatalf("expected speed to be 0 at throttle <= 0, got %f", ship.Speed())
	}
}

func TestKinematics_SpeedScaledRudder(t *testing.T) {
	shipAtRest := sim.NewShipEntity(1, "RestShip", 0, 0)
	shipMoving := sim.NewShipEntity(2, "MovingShip", 0, 0)
	shipMoving.SetSpeed(15.0)

	dt := float32(0.05)

	// Full starboard rudder
	shipAtRest.SetRudder(1)
	shipMoving.SetRudder(1)

	sim.StepShipKinematics(shipAtRest, dt)
	sim.StepShipKinematics(shipMoving, dt)

	if shipAtRest.Heading() != 0 {
		t.Fatalf("expected stationary ship to have 0 turn rate, got heading %f", shipAtRest.Heading())
	}
	if shipMoving.Heading() == 0 {
		t.Fatalf("expected moving ship to turn with rudder, got heading 0")
	}
}

func TestKinematics_Determinism(t *testing.T) {
	ship1 := sim.NewShipEntity(1, "S1", 100, 100)
	ship2 := sim.NewShipEntity(2, "S2", 100, 100)
	dt := float32(0.05)

	ship1.SetThrottle(1)
	ship1.SetRudder(1)

	ship2.SetThrottle(1)
	ship2.SetRudder(1)

	for i := 0; i < 100; i++ {
		sim.StepShipKinematics(ship1, dt)
		sim.StepShipKinematics(ship2, dt)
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

	// Test all 5 stepped forward notches: 5.0, 10.0, 15.0, 20.0, 25.0 knots
	expectedSpeeds := []float32{0.0, 5.0, 10.0, 15.0, 20.0, 25.0}

	for notch := int8(0); notch <= 5; notch++ {
		ship := sim.NewShipEntity(uint32(notch+1), "NotchShip", 0, 0)
		ship.SetThrottle(notch)
		for i := 0; i < 60; i++ {
			sim.StepShipKinematics(ship, dt)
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
	shipBattle := sim.NewShipEntity(1, "Battle", 0, 0)
	shipBattle.SetSpeed(15.0)
	shipBattle.SetThrottle(3)
	shipBattle.SetRudder(1)

	// Ship at Full Sails (notch 5) at same speed
	shipFull := sim.NewShipEntity(2, "Full", 0, 0)
	shipFull.SetSpeed(15.0)
	shipFull.SetThrottle(5)
	shipFull.SetRudder(1)

	sim.StepShipKinematics(shipBattle, dt)
	sim.StepShipKinematics(shipFull, dt)

	// Battle Sails heading delta should be 1.35x of Full Sails heading delta
	expectedRatio := sim.SloopBattleTurnBonus
	actualRatio := shipBattle.Heading() / shipFull.Heading()
	if math.Abs(float64(actualRatio-expectedRatio)) > 0.05 {
		t.Fatalf("expected Battle Sails turn bonus ratio %f, got %f", expectedRatio, actualRatio)
	}
}

func TestKinematics_KeelSlipLateralDrift(t *testing.T) {
	dt := float32(0.05)

	ship := sim.NewShipEntity(1, "DriftShip", 0, 0)
	ship.SetSpeed(20.0)
	ship.SetThrottle(5)
	ship.SetRudder(1) // hard starboard

	// Turn for 0.5s: lateral slip should accumulate
	for i := 0; i < 10; i++ {
		sim.StepShipKinematics(ship, dt)
	}

	if ship.LateralSpeed() == 0 {
		t.Fatalf("expected non-zero lateral keel slip during sharp turn, got 0")
	}

	// Release rudder: lateral slip should decay towards 0
	ship.SetRudder(0)
	for i := 0; i < 30; i++ {
		sim.StepShipKinematics(ship, dt)
	}

	if math.Abs(float64(ship.LateralSpeed())) > 0.05 {
		t.Fatalf("expected lateral slip to decay after straightening out, got %f", ship.LateralSpeed())
	}
}
