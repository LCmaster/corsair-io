package sim_test

import (
	"github.com/LCmaster/corsair-io/server/internal/sim/entity"
	"math"
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/protocol"
	"github.com/LCmaster/corsair-io/server/internal/sim"
)

func TestCannon_ArcValidation(t *testing.T) {
	ship := entity.NewShipEntity(1, "Gunner", 0, 0)
	ship.SetHeading(0) // heading 0 = facing +Z

	// Port beam is -pi/2 (-90 deg), Starboard beam is +pi/2 (+90 deg)
	// Arc is +/- 50 deg (+/- 0.8726 rad) around beam.

	// Target 1: Exact starboard beam (+pi/2) -> Valid
	validStbd, side := sim.ValidateBroadsideShot(ship.Heading(), float32(math.Pi/2))
	if !validStbd || side != sim.SideStarboard {
		t.Fatalf("expected valid starboard shot, got valid=%v, side=%v", validStbd, side)
	}

	// Target 2: Exact port beam (-pi/2) -> Valid
	validPort, side := sim.ValidateBroadsideShot(ship.Heading(), float32(-math.Pi/2))
	if !validPort || side != sim.SidePort {
		t.Fatalf("expected valid port shot, got valid=%v, side=%v", validPort, side)
	}

	// Target 3: 40 deg forward of starboard beam (pi/2 - 40*deg) -> Valid
	degToRad := float32(math.Pi / 180.0)
	validAngle, _ := sim.ValidateBroadsideShot(ship.Heading(), float32(math.Pi/2)-40*degToRad)
	if !validAngle {
		t.Fatal("expected 40 deg forward of beam to be valid")
	}

	// Target 4: Directly ahead (0 rad = bow) -> Valid (360-degree freedom)
	validBow, sideBow := sim.ValidateBroadsideShot(ship.Heading(), 0)
	if !validBow {
		t.Fatal("expected bow shot to be valid in 360 degree combat")
	}
	if sideBow != sim.SideStarboard && sideBow != sim.SidePort {
		t.Fatalf("expected valid side for bow shot, got %v", sideBow)
	}

	// Target 5: Directly behind (pi rad = stern) -> Valid (360-degree freedom)
	validStern, sideStern := sim.ValidateBroadsideShot(ship.Heading(), float32(math.Pi))
	if !validStern {
		t.Fatal("expected stern shot to be valid in 360 degree combat")
	}
	if sideStern != sim.SideStarboard && sideStern != sim.SidePort {
		t.Fatalf("expected valid side for stern shot, got %v", sideStern)
	}
}

func TestCannon_ReloadCooldown(t *testing.T) {
	ship := entity.NewShipEntity(1, "Gunner", 0, 0)
	world := sim.NewWorld(2000)
	world.AddEntity(ship)

	// Fire shot 1 -> succeeds
	proj1, err := sim.FireBroadside(world, ship, float32(math.Pi/2), 100)
	if err != nil || proj1 == nil {
		t.Fatalf("expected first shot to succeed, got err=%v", err)
	}

	// Immediate second shot -> rejected due to cooldown
	proj2, err := sim.FireBroadside(world, ship, float32(math.Pi/2), 100)
	if err == nil || proj2 != nil {
		t.Fatal("expected immediate second shot to be rejected by cooldown")
	}

	// Advance time by 1.5s -> still on 2.0s cooldown
	sim.StepShipCooldowns(ship, 1.5)
	proj2b, err := sim.FireBroadside(world, ship, float32(math.Pi/2), 100)
	if err == nil || proj2b != nil {
		t.Fatal("expected shot at 1.5s to still be on cooldown")
	}

	// Advance time by another 0.6s (total 2.1s) -> cooldown expires -> shot 3 succeeds
	sim.StepShipCooldowns(ship, 0.6)
	proj3, err := sim.FireBroadside(world, ship, float32(math.Pi/2), 100)
	if err != nil || proj3 == nil {
		t.Fatalf("expected shot after 2.0s cooldown to succeed, got err=%v", err)
	}
}

func TestCannon_MultiCrewIndividualCooldowns(t *testing.T) {
	world := sim.NewWorld(2000)
	ship := entity.NewShipEntity(1, "Captain", 0, 0)
	ship.SetShipVariant(1) // Reinforced Sloop (Capacity: 2)
	if !ship.AddCrewMember("Gunner Mate") {
		t.Fatal("failed to add second crew member")
	}
	world.AddEntity(ship)

	if ship.ReadyCrewCount() != 2 {
		t.Fatalf("expected 2 ready crew members, got %d", ship.ReadyCrewCount())
	}

	// Crew member 0 fires -> succeeds
	proj1, err := sim.FireCrewCannon(world, ship, 0, float32(math.Pi/2), 60)
	if err != nil || proj1 == nil {
		t.Fatalf("crew 0 shot failed: %v", err)
	}
	if ship.IsCrewReady(0) {
		t.Fatal("expected crew 0 to be on cooldown")
	}
	if !ship.IsCrewReady(1) {
		t.Fatal("expected crew 1 to still be ready")
	}
	if ship.ReadyCrewCount() != 1 {
		t.Fatalf("expected 1 ready crew member, got %d", ship.ReadyCrewCount())
	}

	// Crew member 1 fires immediately in the exact same tick -> succeeds!
	proj2, err := sim.FireCrewCannon(world, ship, 1, float32(-math.Pi/2), 60)
	if err != nil || proj2 == nil {
		t.Fatalf("crew 1 simultaneous shot failed: %v", err)
	}
	if ship.ReadyCrewCount() != 0 {
		t.Fatalf("expected 0 ready crew members after both fired, got %d", ship.ReadyCrewCount())
	}

	// Attempt third shot when all crew are on cooldown -> rejected
	_, err = sim.FireBroadside(world, ship, float32(math.Pi/2), 60)
	if err != sim.ErrCannonReloading {
		t.Fatalf("expected ErrCannonReloading, got %v", err)
	}

	// Step cooldowns by 2.1s -> both crew ready again
	sim.StepShipCooldowns(ship, 2.1)
	if ship.ReadyCrewCount() != 2 {
		t.Fatalf("expected both crew to be ready after 2.1s, got %d", ship.ReadyCrewCount())
	}
}

func TestCannon_BallisticFlightAndDespawn(t *testing.T) {
	world := sim.NewWorld(2000)
	ship := entity.NewShipEntity(1, "Gunner", 0, 0)
	world.AddEntity(ship)

	proj, err := sim.FireBroadside(world, ship, float32(math.Pi/2), 60)
	if err != nil {
		t.Fatalf("fire failed: %v", err)
	}

	// Cannonball speed is 60 units/s, target distance 60 units -> lifetime is 1.0s
	// Step 0.5s -> projectile still in world
	sim.StepProjectiles(world, 0.5)
	if _, ok := world.GetEntity(proj.ID()); !ok {
		t.Fatal("expected projectile to remain in world during flight")
	}

	// Step another 0.6s -> projectile landed and despawned
	sim.StepProjectiles(world, 0.6)
	if _, ok := world.GetEntity(proj.ID()); ok {
		t.Fatal("expected projectile to despawn upon landing")
	}
}

func TestCannon_MaxRangeClampedTo75m(t *testing.T) {
	world := sim.NewWorld(2000)
	ship := entity.NewShipEntity(1, "Gunner", 0, 0)
	world.AddEntity(ship)

	// Fire shot aimed far away (150m) -> must clamp to CannonMaxRange (75.0m)
	proj, err := sim.FireBroadside(world, ship, float32(math.Pi/2), 150)
	if err != nil || proj == nil {
		t.Fatalf("failed to fire broadside: %v", err)
	}

	dx := proj.TargetX() - ship.X()
	dz := proj.TargetZ() - ship.Z()
	dist := float32(math.Sqrt(float64(dx*dx + dz*dz)))

	if math.Abs(float64(dist-sim.CannonMaxRange)) > 0.01 {
		t.Fatalf("expected target distance clamped to %f, got %f", sim.CannonMaxRange, dist)
	}
	if sim.CannonMaxRange != 75.0 {
		t.Fatalf("expected CannonMaxRange to be 75.0m, got %f", sim.CannonMaxRange)
	}
}

func TestCannon_HitDetectionAndDamage(t *testing.T) {
	world := sim.NewWorld(2000)
	attacker := entity.NewShipEntity(world.AllocID(), "Attacker", 100, 100)
	target := entity.NewShipEntity(world.AllocID(), "Target", 130, 100) // 30m away east (+X)
	world.AddEntity(attacker)
	world.AddEntity(target)

	if target.Health() != 100 {
		t.Fatalf("expected initial target health 100, got %d", target.Health())
	}

	// Attacker fires cannonball towards target: angle = pi/2 (East / +X), distance = 30m
	proj, err := sim.FireBroadside(world, attacker, float32(math.Pi/2), 30)
	if err != nil {
		t.Fatalf("fire failed: %v", err)
	}

	// Step projectiles by 0.6s -> projectile reaches 30m and hits target ship
	sim.StepProjectiles(world, 0.6)

	// Target should have taken 10 base damage -> health is now 90
	if target.Health() != 90 {
		t.Fatalf("expected target health 90 after 1 hit, got %d", target.Health())
	}

	// Projectile should be despawned upon hit
	if _, ok := world.GetEntity(proj.ID()); ok {
		t.Fatal("expected projectile to be removed upon hit")
	}

	// Verify CombatEventCannonHit event was recorded
	events := world.DrainEvents()
	var hitEventFound bool
	for _, ev := range events {
		if ev.EventType == protocol.CombatEventCannonHit && ev.SourceId == attacker.ID() && ev.TargetId == target.ID() {
			hitEventFound = true
			break
		}
	}
	if !hitEventFound {
		t.Fatal("expected CombatEventCannonHit event to be recorded")
	}
}

func TestCannon_TenHitsSinkShipAndSpawnCrate(t *testing.T) {
	world := sim.NewWorld(2000)
	attacker := entity.NewShipEntity(world.AllocID(), "Attacker", 100, 100)
	target := entity.NewShipEntity(world.AllocID(), "Target", 120, 100) // 20m away east (+X)
	target.AddGold(150)
	world.AddEntity(attacker)
	world.AddEntity(target)

	// Fire 10 shots to sink target
	for i := 0; i < 10; i++ {
		attacker.SetReloadCooldownSec(0) // reset cooldown for rapid test
		_, err := sim.FireBroadside(world, attacker, float32(math.Pi/2), 20)
		if err != nil {
			t.Fatalf("shot %d failed: %v", i+1, err)
		}
		sim.StepProjectiles(world, 0.5) // advance and register hit
	}

	// Target ship should be sunk and removed from world
	if _, ok := world.GetEntity(target.ID()); ok {
		t.Fatal("expected target ship to be removed from world after 10 hits")
	}

	// Floating loot crates should be spawned in cluster containing 150 total gold (max 100g per crate)
	crates := world.Crates()
	if len(crates) != 2 {
		t.Fatalf("expected 2 salvage crates to spawn upon sinking, got %d", len(crates))
	}
	var totalCrateGold uint32
	for _, c := range crates {
		if c.Gold() > 100 {
			t.Fatalf("crate gold exceeds 100g limit: got %d", c.Gold())
		}
		totalCrateGold += c.Gold()
	}
	if totalCrateGold != 150 {
		t.Fatalf("expected total crate gold to be 150, got %d", totalCrateGold)
	}
}
