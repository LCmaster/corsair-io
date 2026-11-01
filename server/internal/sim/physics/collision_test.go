package physics_test

import (
	"math"
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/config"
	"github.com/LCmaster/corsair-io/server/internal/sim/entity"
	"github.com/LCmaster/corsair-io/server/internal/sim/physics"
)

func TestCollision_ShipShipPassThrough(t *testing.T) {
	shipA := entity.NewShipEntity(1, "ShipA", 100, 100)
	shipB := entity.NewShipEntity(2, "ShipB", 110, 100) // distance = 10 < 2 * 12 (radius 12 each, overlapping)
	shipA.SetSpeed(20.0)
	shipB.SetSpeed(20.0)
	initHpA := shipA.Health()
	initHpB := shipB.Health()

	physics.ResolveShipCollisions([]*entity.ShipEntity{shipA, shipB})

	// Verify ships maintain exact positions (no physical displacement or separation)
	if shipA.X() != 100 || shipA.Z() != 100 {
		t.Fatalf("expected shipA position unchanged at (100, 100), got (%f, %f)", shipA.X(), shipA.Z())
	}
	if shipB.X() != 110 || shipB.Z() != 100 {
		t.Fatalf("expected shipB position unchanged at (110, 100), got (%f, %f)", shipB.X(), shipB.Z())
	}

	// Verify no speed damping (speeds remain at full 20.0)
	if shipA.Speed() != 20.0 || shipB.Speed() != 20.0 {
		t.Fatalf("expected speeds unchanged at 20.0, got A=%f, B=%f", shipA.Speed(), shipB.Speed())
	}

	// Verify no ramming damage
	if shipA.Health() != initHpA || shipB.Health() != initHpB {
		t.Fatalf("expected health unchanged, got A=%d, B=%d", shipA.Health(), shipB.Health())
	}
}

func TestCollision_IslandPushout(t *testing.T) {
	ship := entity.NewShipEntity(1, "Ship", 200, 200)
	ship.SetSpeed(15.0)
	island := config.Island{
		Id:         1,
		Name:       "Skull Rock",
		X:          220,
		Z:          200,
		Radius:     50,
		DockRadius: 100, // collision is halfway between radius (50) and dockRadius (100) = 75
	}

	// Ship is at (200, 200), Island at (220, 200) -> distance is 20, but minDist = 75 + 12 = 87
	physics.ResolveIslandCollision(ship, island)

	dx := ship.X() - island.X
	dz := ship.Z() - island.Z
	dist := float32(math.Sqrt(float64(dx*dx + dz*dz)))

	collRadius := (island.Radius + island.DockRadius) * 0.5
	minDist := collRadius + ship.Radius()
	if dist < minDist-0.01 {
		t.Fatalf("expected ship pushed outside island collision radius (%f), got %f", minDist, dist)
	}

	if ship.Speed() < 5.0 {
		t.Fatalf("expected ship speed to maintain at least 5.0 knot floor, got %f", ship.Speed())
	}
}

func TestCollision_IslandGlancingDeflection(t *testing.T) {
	// Island at (200, 200), radius 50, dockRadius 100 -> collision radius 75
	island := config.Island{
		Id:         1,
		Name:       "Tortuga",
		X:          200,
		Z:          200,
		Radius:     50,
		DockRadius: 100,
	}

	// Ship at (200, 150) -> south of island center (dx=0, dz=-50), penetrating minDist = 75 + 12 = 87
	ship := entity.NewShipEntity(1, "GlancingShip", 200, 150)
	// Heading slightly East of North (e.g. 0.3 rad, pointing into land and towards East)
	initialHeading := float32(0.3)
	ship.SetHeading(initialHeading)
	ship.SetSpeed(10.0)

	physics.ResolveIslandCollision(ship, island)

	// Inward normal is from (200,200) to (200,150) -> nx=0, nz=-1 (pointing South)
	// Normal angle Atan2(0, -1) = Pi (or -Pi)
	// Heading is 0.3 (pointing North/Northeast into island)
	// Heading should be deflected away from normal
	if ship.Heading() == initialHeading {
		t.Fatalf("expected heading deflection away from shore, got unchanged %f", ship.Heading())
	}

	// Ship should be pushed to shore perimeter: island.Z - 87 = 113
	collRadius := (island.Radius + island.DockRadius) * 0.5
	expectedZ := island.Z - (collRadius + ship.Radius())
	if math.Abs(float64(ship.Z()-expectedZ)) > 0.01 {
		t.Fatalf("expected ship pushed to perimeter %f, got %f", expectedZ, ship.Z())
	}
}

func TestCollision_IslandDockPerimeterFreeSailing(t *testing.T) {
	island := config.Island{
		Id:         1,
		Name:       "Safe Harbor",
		X:          500,
		Z:          500,
		Radius:     50,
		DockRadius: 120, // collision is (50+120)/2 = 85m. minDist = 85+12 = 97m.
	}

	// Ship is at (500, 395) -> distance is 105m.
	// 105m > Collision Radius + Ship Radius (97m), but strictly within DockRadius (120m).
	ship := entity.NewShipEntity(1, "HarborSailor", 500, 395)
	ship.SetSpeed(14.0)
	ship.SetHeading(0.0)

	physics.ResolveIslandCollision(ship, island)

	// Ship should NOT be moved or slowed down
	if ship.X() != 500 || ship.Z() != 395 {
		t.Fatalf("expected ship position unchanged in dock ring, got (%f, %f)", ship.X(), ship.Z())
	}
	if ship.Speed() != 14.0 {
		t.Fatalf("expected ship speed untouched in dock ring, got %f", ship.Speed())
	}
}

func TestCollision_ResolveIslandCollisions_SkipsDocked(t *testing.T) {
	island := config.Island{
		Id:         1,
		Name:       "Haven",
		X:          100,
		Z:          100,
		Radius:     50,
		DockRadius: 100, // collision is (50+100)/2 = 75m. minDist = 75+12 = 87m.
	}

	dockedShip := entity.NewShipEntity(1, "DockedVessel", 100, 120)
	dockedShip.SetDocked(true, 1)
	dockedShip.SetSpeed(0)

	undockedShip := entity.NewShipEntity(2, "CrashingVessel", 100, 120)
	undockedShip.SetDocked(false, 0)
	undockedShip.SetHeading(float32(math.Pi)) // sailing South into North shore
	undockedShip.SetSpeed(10.0)

	physics.ResolveIslandCollisions([]*entity.ShipEntity{dockedShip, undockedShip}, []config.Island{island})

	// Docked ship was skipped
	if dockedShip.Z() != 120 {
		t.Fatalf("expected docked ship position unchanged, got %f", dockedShip.Z())
	}

	// Undocked ship was clamped to perimeter (100 + 87 = 187)
	collRadius := (island.Radius + island.DockRadius) * 0.5
	expectedZ := float32(100 + (collRadius + undockedShip.Radius()))
	if math.Abs(float64(undockedShip.Z()-expectedZ)) > 0.01 {
		t.Fatalf("expected undocked ship pushed to perimeter %f, got %f", expectedZ, undockedShip.Z())
	}
	if undockedShip.Speed() != float32(10.0*0.50) {
		t.Fatalf("expected undocked ship speed damped to 50%% on head-on impact, got %f", undockedShip.Speed())
	}
}

func TestCollision_SandbarDraftModifier(t *testing.T) {
	ship := entity.NewShipEntity(1, "Sloop", 300, 300)
	ship.SetSpeed(20.0)

	sandbarCircle := config.Sandbar{
		Id:     1,
		X:      305,
		Z:      300,
		Radius: 40,
	}

	// Sloop draft is 100% shallow water friendly, but let's test draft modifier application
	mod := physics.CalculateSandbarModifier(ship, []config.Sandbar{sandbarCircle})
	if mod <= 0 || mod > 1.0 {
		t.Fatalf("expected valid sandbar modifier in (0, 1], got %f", mod)
	}

	// Test polygon based sandbar collision
	sandbarPoly := config.Sandbar{
		Id:     2,
		X:      300,
		Z:      300,
		Radius: 50,
		Polygon: [][2]float32{
			{-20, -20},
			{20, -20},
			{20, 20},
			{-20, 20},
		},
	}
	// At the center crest (depth -0.75m), a Sloop (draft 1.10m) experiences keel grounding drag (~0.51)
	modInside := physics.CalculateSandbarModifier(ship, []config.Sandbar{sandbarPoly})
	if modInside < 0.35 || modInside > 0.65 {
		t.Fatalf("expected grounding drag ~0.51 for ship grounded at sandbar crest, got %f", modInside)
	}

	outsideShip := entity.NewShipEntity(2, "Sloop", 500, 500)
	modOutside := physics.CalculateSandbarModifier(outsideShip, []config.Sandbar{sandbarPoly})
	if modOutside != 1.0 {
		t.Fatalf("expected 1.0 for ship outside polygon sandbar, got %f", modOutside)
	}
}

func TestCollision_WorldBoundsClamp(t *testing.T) {
	worldSize := float32(2000)
	ship := entity.NewShipEntity(1, "EscapingShip", -50, 2050)
	radius := ship.Radius() // 12.0

	physics.ClampWorldBounds(ship, worldSize)

	if ship.X() != radius {
		t.Fatalf("expected X clamped to ship radius %f, got %f", radius, ship.X())
	}
	expectedZ := worldSize - radius
	if ship.Z() != expectedZ {
		t.Fatalf("expected Z clamped to worldSize - radius %f, got %f", expectedZ, ship.Z())
	}
}

func TestCollision_WorldBoundsSmoothSliding(t *testing.T) {
	worldSize := float32(2000)
	ship := entity.NewShipEntity(1, "SlidingShip", worldSize-12.0, 1000.0) // Against East wall
	ship.SetHeading(0.0)                                                // Heading North along the wall
	ship.SetSpeed(15.0)
	ship.SetThrottle(1)
	ship.SetRudder(0)
	ship.SetLateralSpeed(2.0) // Outward drift pushing into East wall

	// Clamp bounds
	physics.ClampWorldBounds(ship, worldSize)

	// East position stays clamped at worldSize - radius
	if ship.X() != worldSize-ship.Radius() {
		t.Fatalf("expected ship X clamped at %f, got %f", worldSize-ship.Radius(), ship.X())
	}

	// Outward lateral drift towards wall is zeroed to prevent sticking
	if ship.LateralSpeed() != 0 {
		t.Fatalf("expected outward lateral speed zeroed against wall, got %f", ship.LateralSpeed())
	}

	// Step forward kinematics along boundary: vessel slides North smoothly along the perimeter!
	dt := float32(0.05)
	physics.StepShipKinematics(ship, dt)
	physics.ClampWorldBounds(ship, worldSize)

	if ship.Z() <= 1000.0 {
		t.Fatalf("expected ship to slide smoothly North along wall, got Z=%f", ship.Z())
	}
	if ship.X() != worldSize-ship.Radius() {
		t.Fatalf("expected ship X to remain on boundary, got %f", ship.X())
	}
}

func TestCollision_CrateBoundsClamp(t *testing.T) {
	worldSize := float32(2000)
	crate := entity.NewCrateEntity(1, -20.0, 2050.0, 100, 5)

	physics.ClampCrateBounds(crate, worldSize)

	if crate.X() < 4.0 || crate.X() > worldSize-4.0 {
		t.Fatalf("expected crate X clamped within bounds, got %f", crate.X())
	}
	if crate.Z() < 4.0 || crate.Z() > worldSize-4.0 {
		t.Fatalf("expected crate Z clamped within bounds, got %f", crate.Z())
	}
}

func TestCollision_StationaryTurn_UnstuckFromBeach(t *testing.T) {
	// Island at (500, 500), radius 50, dockRadius 100 -> collision radius 75. minDist = 75 + 12 = 87.
	island := config.Island{
		Id:         1,
		Name:       "Rock",
		X:          500,
		Z:          500,
		Radius:     50,
		DockRadius: 100,
	}

	// Ship at (500, 413) -> exactly touching South perimeter (500 - 87 = 413).
	// Ship is pointing North (heading = 0), straight into the island.
	ship := entity.NewShipEntity(1, "StuckShip", 500, 413)
	ship.SetHeading(0.0)
	ship.SetSpeed(0)
	ship.SetThrottle(0)

	// Captain turns rudder full starboard to spin bow around toward open sea (South)
	ship.SetRudder(1)

	dt := float32(0.05)
	// Turn for 3.5 seconds (70 ticks)
	for i := 0; i < 70; i++ {
		physics.StepShipKinematics(ship, dt)
		physics.ResolveIslandCollision(ship, island)
	}

	// Vessel turned significantly away from North (heading > 1.5 rad ~ 86 degrees)
	if ship.Heading() < 1.5 {
		t.Fatalf("expected ship to pivot away from island, got heading %f", ship.Heading())
	}

	// Now hoist sails (throttle 3) to sail away towards open water
	ship.SetRudder(0)
	ship.SetThrottle(3)
	for i := 0; i < 40; i++ { // 2 seconds
		physics.StepShipKinematics(ship, dt)
		physics.ResolveIslandCollision(ship, island)
	}

	// Ship has moved away from island (Z was 413, moving south means Z should decrease or distance from center should increase)
	dx := ship.X() - island.X
	dz := ship.Z() - island.Z
	newDist := float32(math.Sqrt(float64(dx*dx + dz*dz)))
	if newDist <= 87.0 {
		t.Fatalf("expected ship to successfully escape island, got distance %f (<= 87)", newDist)
	}
	if ship.Speed() <= 0 {
		t.Fatalf("expected ship to gain forward speed away from island, got %f", ship.Speed())
	}
}

func TestCollision_StationaryTurn_UnstuckFromWorldLimit(t *testing.T) {
	worldSize := float32(2000)
	// Ship pressed against North world limit (Z = worldSize - radius = 2000 - 12 = 1988)
	// Heading North (0.0 rad) into the boundary, at standstill
	ship := entity.NewShipEntity(1, "WallShip", 1000, worldSize-12.0)
	ship.SetHeading(0.0)
	ship.SetSpeed(0)
	ship.SetThrottle(0)

	// Turn port to rotate bow South (toward open water)
	ship.SetRudder(-1)

	dt := float32(0.05)
	for i := 0; i < 70; i++ { // 3.5s
		physics.StepShipKinematics(ship, dt)
		physics.ClampWorldBounds(ship, worldSize)
	}

	if ship.Heading() > -1.5 {
		t.Fatalf("expected ship to turn South away from world border, got heading %f", ship.Heading())
	}

	// Hoist sails and sail away South
	ship.SetRudder(0)
	ship.SetThrottle(2)
	for i := 0; i < 40; i++ {
		physics.StepShipKinematics(ship, dt)
		physics.ClampWorldBounds(ship, worldSize)
	}

	// Ship position has sailed back into the world (Z < 1988)
	if ship.Z() >= worldSize-12.0 {
		t.Fatalf("expected ship to sail away from world wall into map, got Z=%f", ship.Z())
	}
}

func TestIslandCollision_TangentialReorientation(t *testing.T) {
	// Island at (500, 500), radius 60, dockRadius 100 -> collRadius 80. minDist = 80 + 12 = 92.
	island := config.Island{
		Id:         1,
		Name:       "Escape Isle",
		X:          500,
		Z:          500,
		Radius:     60,
		DockRadius: 100,
	}

	// Ship at (500, 420) sailing North directly into the South shore of the island (heading = 0.0 rad)
	ship := entity.NewShipEntity(1, "EscapingVessel", 500, 420)
	ship.SetHeading(0.0)
	ship.SetSpeed(15.0)
	ship.SetThrottle(3)

	physics.ResolveIslandCollision(ship, island)

	// Inward normal is from (500, 500) to (500, 420) -> nx=0, nz=-1 (pointing South)
	// Tangent CW = (nz, -nx) = (-1, 0) (pointing West, angle = -Pi/2)
	// Tangent CCW = (-nz, nx) = (1, 0) (pointing East, angle = Pi/2)
	// Ship heading 0.0 with dotCW = 0*(-1) - 1*0 = 0 -> dotCW >= 0 picks CW (-Pi/2)
	// Normal angle is Pi (South). Tangent is -Pi/2 (West).
	// With 5 deg outward cant towards South, target angle is tilted towards South.
	if ship.Heading() == 0.0 {
		t.Fatalf("expected heading to slew toward tangent, got unchanged %f", ship.Heading())
	}
	if ship.CollisionEscapeTimer() != 0.50 {
		t.Fatalf("expected collisionEscapeTimer to be 0.50s, got %f", ship.CollisionEscapeTimer())
	}
}

func TestIslandCollision_AngleSpeedRetention(t *testing.T) {
	island := config.Island{
		Id:         1,
		Name:       "Speed Isle",
		X:          500,
		Z:          500,
		Radius:     60,
		DockRadius: 100,
	}

	// 1. Head-on impact (cosAlpha = 1.0 >= 0.8 -> eta = 0.50)
	headOnShip := entity.NewShipEntity(1, "HeadOn", 500, 420)
	headOnShip.SetHeading(0.0) // pointing North into South shore (nx=0, nz=-1)
	headOnShip.SetSpeed(20.0)
	physics.ResolveIslandCollision(headOnShip, island)
	expectedHeadOnSpeed := float32(20.0 * 0.50) // 10.0
	if math.Abs(float64(headOnShip.Speed()-expectedHeadOnSpeed)) > 0.01 {
		t.Fatalf("expected head-on speed %f, got %f", expectedHeadOnSpeed, headOnShip.Speed())
	}

	// 2. Slow ship speed floor test (speed 2.0 -> floor 5.0)
	slowShip := entity.NewShipEntity(2, "SlowShip", 500, 420)
	slowShip.SetHeading(0.0)
	slowShip.SetSpeed(2.0)
	physics.ResolveIslandCollision(slowShip, island)
	if slowShip.Speed() != 5.0 {
		t.Fatalf("expected 5.0 knot floor, got %f", slowShip.Speed())
	}
}

func TestIslandCollision_SteeringLockCountdown(t *testing.T) {
	ship := entity.NewShipEntity(1, "LockShip", 100, 100)
	ship.SetCollisionEscapeTimer(0.50)
	ship.SetRudder(1) // player tries to steer starboard
	ship.SetSpeed(10.0)

	initialHeading := ship.Heading()

	// Stepping kinematics while timer > 0 should ignore rudder (rudder=0, heading unchanged)
	physics.StepShipKinematics(ship, 0.05)
	if ship.Heading() != initialHeading {
		t.Fatalf("expected heading unchanged during steering lock, got %f", ship.Heading())
	}

	// Step cooldowns past 0.5s
	ship.StepCooldowns(0.55)
	if ship.CollisionEscapeTimer() != 0 {
		t.Fatalf("expected timer expired, got %f", ship.CollisionEscapeTimer())
	}

	// Steering resumes
	physics.StepShipKinematics(ship, 0.05)
	if ship.Heading() == initialHeading {
		t.Fatalf("expected rudder to turn ship once escape timer expired")
	}
}

func TestIslandCollision_FullEscapeSequence(t *testing.T) {
	island := config.Island{
		Id:         1,
		Name:       "Tortuga",
		X:          1000,
		Z:          1000,
		Radius:     100,
		DockRadius: 200, // collRadius = 150. minDist = 150 + 12 = 162.
	}

	// Ship sailing North directly towards the island
	ship := entity.NewShipEntity(1, "TortugaCrasher", 1000, 830) // distance = 170 (just outside)
	ship.SetHeading(0.0)
	ship.SetSpeed(15.0)
	ship.SetThrottle(3)
	ship.SetRudder(0)

	dt := float32(0.05)

	// Simulate 40 ticks (2.0 seconds)
	for tick := 0; tick < 40; tick++ {
		physics.StepShipKinematics(ship, dt)
		ship.StepCooldowns(dt)
		physics.ResolveIslandCollision(ship, island)
	}

	// After 2.0 seconds, the ship must have cleanly turned and sailed away from the island
	dx := ship.X() - island.X
	dz := ship.Z() - island.Z
	dist := float32(math.Hypot(float64(dx), float64(dz)))

	minDist := float32(150 + 12)
	if dist < minDist {
		t.Fatalf("expected ship to escape outside minDist %f, but still at %f", minDist, dist)
	}

	// Heading must be angled away from island center (dot product with outward normal > 0)
	nx := dx / dist
	nz := dz / dist
	sinH := float32(math.Sin(float64(ship.Heading())))
	cosH := float32(math.Cos(float64(ship.Heading())))
	outwardDot := sinH*nx + cosH*nz

	if outwardDot <= 0 {
		t.Fatalf("expected ship heading to point outward toward open sea, got dot %f", outwardDot)
	}
}

func TestCollision_SweptAntiTunneling(t *testing.T) {
	// A narrow north-south land spit: 10m wide (from x = -5 to x = +5), 100m long (z = -50 to z = +50)
	spit := config.Island{
		Id:     10,
		Name:   "Narrow Spit",
		X:      1000,
		Z:      1000,
		Radius: 60,
		Coastline: [][2]float32{
			{-5, -50},
			{5, -50},
			{5, 50},
			{-5, 50},
		},
	}

	// Ship moving East at 60 knots (~31 m/s)
	// In a single tick or lag spike, it leaps from x = 970 (local -30) to x = 1030 (local +30).
	// Under a simple point check, the ship would completely tunnel through the 10m spit!
	ship := entity.NewShipEntity(1, "SpeedySloop", 1030, 1000)
	ship.SetPrevPos(970, 1000)
	ship.SetSpeed(30.0)
	ship.SetHeading(float32(math.Pi / 2)) // East

	physics.ResolveIslandCollision(ship, spit)

	// Ship MUST be caught by swept collision on the west approach side (x < 1000)!
	if ship.X() >= 1000 {
		t.Fatalf("swept collision failed to stop vessel from tunneling through land spit: final X = %f (expected X < 1000)", ship.X())
	}
	// Heading should be deflected tangentially
	if ship.Heading() == float32(math.Pi/2) {
		t.Fatalf("expected ship heading to be deflected along the coastline tangent")
	}
}

func TestCollision_DraftGrounding(t *testing.T) {
	sandbar := config.Sandbar{
		Id:     5,
		X:      500,
		Z:      500,
		Radius: 100,
		Polygon: [][2]float32{
			{-80, -30},
			{80, -30},
			{80, 30},
			{-80, 30},
		},
	}

	// Shallow Sloop (draft 1.10m) traversing the outer apron of the sandbar (depth ~-2.2m)
	sloop := entity.NewShipEntity(1, "ShallowSloop", 500, 532)
	sloop.SetShipVariant(0) // Sloop: draft 1.10m
	sloopMod := physics.CalculateSandbarModifier(sloop, []config.Sandbar{sandbar})

	// Sloop clearance > 0.60m => full speed or near full speed (multiplier >= 0.95)
	if sloopMod < 0.95 {
		t.Fatalf("expected shallow Sloop to clear shoal without severe drag, got %f", sloopMod)
	}

	// War Galleon (draft 3.40m) at the exact same location
	galleon := entity.NewShipEntity(2, "HeavyGalleon", 500, 532)
	galleon.SetShipVariant(5) // War Galleon: draft 3.40m
	galleonMod := physics.CalculateSandbarModifier(galleon, []config.Sandbar{sandbar})

	// Galleon clearance <= 0 => keel grinding drag (multiplier <= 0.60)
	if galleonMod > 0.65 {
		t.Fatalf("expected War Galleon with 3.4m draft to suffer heavy grounding drag in 2.2m water, got %f", galleonMod)
	}
}

func TestCollision_ConcaveCornerResolution(t *testing.T) {
	// A sharp 60-degree V-shaped fjord:
	// Ship sails into the vertex without getting trapped or oscillating
	fjord := config.Island{
		Id:     20,
		Name:   "V Fjord",
		X:      2000,
		Z:      2000,
		Radius: 150,
		Coastline: [][2]float32{
			{-100, -100},
			{100, -100},
			{80, 100},
			{0, 0}, // sharp inner notch vertex
			{-80, 100},
		},
	}

	ship := entity.NewShipEntity(1, "FjordExplorer", 2000, 2005)
	ship.SetPrevPos(2000, 2025)
	ship.SetSpeed(20.0)
	ship.SetHeading(float32(math.Pi)) // Sailing South directly into the vertex

	// Resolve collision: should safely clamp at corner without crashing or producing NaNs
	physics.ResolveIslandCollision(ship, fjord)

	if math.IsNaN(float64(ship.X())) || math.IsNaN(float64(ship.Z())) {
		t.Fatalf("collision resolution in concave corner produced NaN position: (%f, %f)", ship.X(), ship.Z())
	}
	if math.IsNaN(float64(ship.Heading())) {
		t.Fatalf("collision resolution in concave corner produced NaN heading: %f", ship.Heading())
	}
}
