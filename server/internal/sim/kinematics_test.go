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

func TestKinematics_Reverse(t *testing.T) {
	ship := sim.NewShipEntity(1, "TestShip", 0, 0)
	dt := float32(0.05)

	ship.SetThrottle(-1)
	for i := 0; i < 40; i++ {
		sim.StepShipKinematics(ship, dt)
	}

	if ship.Speed() >= 0 {
		t.Fatalf("expected negative speed in reverse, got %f", ship.Speed())
	}
	maxReverse := -sim.SloopMaxSpeed * sim.SloopReverseRatio
	if ship.Speed() < maxReverse-0.001 {
		t.Fatalf("expected reverse speed not to exceed %f, got %f", maxReverse, ship.Speed())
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
