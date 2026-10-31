package sim

import (
	"math"
	"testing"

	"github.com/LCmaster/corsair-io/server/internal/config"
)

func TestPolygon_PointInPolygon(t *testing.T) {
	// A simple 100x100 square centered at (0, 0)
	square := [][2]float32{
		{-50, -50},
		{50, -50},
		{50, 50},
		{-50, 50},
	}

	// Inside points
	if !PointInPolygon(0, 0, square) {
		t.Errorf("expected (0, 0) inside square")
	}
	if !PointInPolygon(25, 25, square) {
		t.Errorf("expected (25, 25) inside square")
	}

	// Outside points
	if PointInPolygon(60, 0, square) {
		t.Errorf("expected (60, 0) outside square")
	}
	if PointInPolygon(0, -60, square) {
		t.Errorf("expected (0, -60) outside square")
	}

	// Concave L-shaped polygon:
	// (-50, -50) -> (50, -50) -> (50, 0) -> (0, 0) -> (0, 50) -> (-50, 50)
	lShape := [][2]float32{
		{-50, -50},
		{50, -50},
		{50, 0},
		{0, 0},
		{0, 50},
		{-50, 50},
	}

	// (25, 25) is in the missing quadrant of the L-shape -> should be outside!
	if PointInPolygon(25, 25, lShape) {
		t.Errorf("expected (25, 25) outside L-shape notch")
	}
	// (-25, -25) is inside
	if !PointInPolygon(-25, -25, lShape) {
		t.Errorf("expected (-25, -25) inside L-shape")
	}
}

func TestPolygon_ClosestPointAndNormal(t *testing.T) {
	square := [][2]float32{
		{-50, -50},
		{50, -50},
		{50, 50},
		{-50, 50},
	}

	// Point outside at (70, 0)
	qx, qz, nx, nz, dist, inside := ClosestPointOnPolygon(70, 0, square)
	if inside {
		t.Errorf("expected (70, 0) outside square")
	}
	if math.Abs(float64(dist-20.0)) > 1e-3 {
		t.Errorf("expected distance 20.0, got %f", dist)
	}
	if math.Abs(float64(qx-50.0)) > 1e-3 || math.Abs(float64(qz-0.0)) > 1e-3 {
		t.Errorf("expected closest point (50, 0), got (%f, %f)", qx, qz)
	}
	// Normal should point outward along +X: (1, 0)
	if math.Abs(float64(nx-1.0)) > 1e-3 || math.Abs(float64(nz-0.0)) > 1e-3 {
		t.Errorf("expected normal (1, 0), got (%f, %f)", nx, nz)
	}
}

func TestDocking_WithShapeAwareBoundary(t *testing.T) {
	world := NewWorld(8000)

	// An elongated island centered at (1000, 1000)
	// Boundary reaches X: 1000 +- 300, Z: 1000 +- 100
	isle := config.Island{
		Id:         1,
		Name:       "Long Isle",
		X:          1000,
		Z:          1000,
		Radius:     200,
		DockRadius: 250, // Note: circular dockRadius is 250, but elongated tip extends to 300!
		Boundary: [][2]float32{
			{-300, -100},
			{300, -100},
			{300, 100},
			{-300, 100},
		},
	}
	world.SetIslands([]config.Island{isle})

	ship := NewShipEntity(1, "Captain", 1250, 1000) // At (1250, 1000), distance to center is 250m. Local is (250, 0) -> INSIDE boundary!
	world.AddEntity(ship)

	// Test FindNearestIslandForDocking
	nearest, found := FindNearestIslandForDocking(world.Islands(), ship)
	if !found {
		t.Fatalf("expected island to be found via polygon boundary")
	}
	if nearest.Id != 1 {
		t.Errorf("expected island 1, got %d", nearest.Id)
	}

	// Test ToggleDock
	docked, err := ToggleDock(world, ship)
	if err != nil || !docked {
		t.Fatalf("expected docking success, got docked=%v, err=%v", docked, err)
	}
	if !ship.IsDocked() {
		t.Errorf("expected ship to be docked")
	}

	// Move ship outside boundary: (1350, 1000) -> local (350, 0) -> OUTSIDE
	shipOutside := NewShipEntity(2, "Sailor", 1350, 1000)
	world.AddEntity(shipOutside)
	_, foundOutside := FindNearestIslandForDocking(world.Islands(), shipOutside)
	if foundOutside {
		t.Errorf("expected outside ship NOT to find island for docking")
	}
}

func TestCollision_WithShapeAwareCoastline(t *testing.T) {
	// Crescent/Bay island with concave cove where circular collision would have blocked,
	// but polygon collision leaves bay waters open!
	coastline := [][2]float32{
		{-100, -100},
		{100, -100},
		{100, 100},
		{20, 30},
		{-20, 30},
		{-100, 100},
	}

	isle := config.Island{
		Id:        1,
		Name:      "Crescent Cove",
		X:         2000,
		Z:         2000,
		Radius:    120,
		Coastline: coastline,
	}

	// Ship inside the open bay at world (2000, 2060) -> local (0, 60).
	// Distance to center is 60m (< Radius 120m).
	// Under circular collision, the ship would be treated as crashing into the island!
	// But under polygon collision, local (0, 60) is in open water outside the land!
	ship := NewShipEntity(1, "Navigator", 2000, 2060)
	origX, origZ := ship.X(), ship.Z()

	ResolveIslandCollision(ship, isle)

	// Ship should NOT be moved because it is in open water in the bay!
	if ship.X() != origX || ship.Z() != origZ {
		t.Errorf("ship in open bay was displaced from (%f, %f) to (%f, %f)", origX, origZ, ship.X(), ship.Z())
	}

	// Now move ship into solid land at local (0, -50) -> world (2000, 1950)
	shipLand := NewShipEntity(2, "Beached", 2000, 1950)
	ResolveIslandCollision(shipLand, isle)

	// Ship should be firmly pushed out
	localX := shipLand.X() - isle.X
	localZ := shipLand.Z() - isle.Z
	if PointInPolygon(localX, localZ, coastline) {
		t.Errorf("ship remained inside land after collision resolution: (%f, %f)", localX, localZ)
	}
}

func TestPolygon_BoundingBoxAndAABB(t *testing.T) {
	poly := [][2]float32{
		{-40, 10},
		{20, 50},
		{60, -30},
		{-10, -50},
	}
	minX, minZ, maxX, maxZ := PolygonBoundingBox(poly)
	if minX != -40 || maxX != 60 || minZ != -50 || maxZ != 50 {
		t.Errorf("unexpected bounding box: (%f, %f) to (%f, %f)", minX, minZ, maxX, maxZ)
	}

	// AABB vs Circle
	if !AABBIntersectsCircle(minX, minZ, maxX, maxZ, 65, 0, 10) {
		t.Errorf("expected circle at (65, 0) r=10 to intersect bounding box")
	}
	if AABBIntersectsCircle(minX, minZ, maxX, maxZ, 100, 100, 10) {
		t.Errorf("expected far circle at (100, 100) not to intersect bounding box")
	}

	// AABB vs Segment
	seg1 := [2]float32{-100, 0}
	seg2 := [2]float32{100, 0}
	if !AABBIntersectsSegment(minX, minZ, maxX, maxZ, seg1, seg2) {
		t.Errorf("expected crossing segment to intersect bounding box")
	}
	seg3 := [2]float32{200, 200}
	seg4 := [2]float32{300, 300}
	if AABBIntersectsSegment(minX, minZ, maxX, maxZ, seg3, seg4) {
		t.Errorf("expected far segment not to intersect bounding box")
	}
}

func TestPolygon_SegmentIntersection(t *testing.T) {
	// Orthogonal intersection
	p1 := [2]float32{0, -10}
	p2 := [2]float32{0, 10}
	p3 := [2]float32{-10, 0}
	p4 := [2]float32{10, 0}

	hit, contact, param := IntersectSegments(p1, p2, p3, p4)
	if !hit {
		t.Fatalf("expected segments to intersect")
	}
	if math.Abs(float64(contact[0])) > 1e-4 || math.Abs(float64(contact[1])) > 1e-4 {
		t.Errorf("expected intersection at (0, 0), got (%f, %f)", contact[0], contact[1])
	}
	if math.Abs(float64(param-0.5)) > 1e-4 {
		t.Errorf("expected param t=0.5, got %f", param)
	}

	// Parallel non-intersecting
	p5 := [2]float32{5, -10}
	p6 := [2]float32{5, 10}
	hitParallel, _, _ := IntersectSegments(p1, p2, p5, p6)
	if hitParallel {
		t.Errorf("expected parallel segments not to intersect")
	}
}

func TestPolygon_SweptSegmentVsPolygon(t *testing.T) {
	square := [][2]float32{
		{-50, -50},
		{50, -50},
		{50, 50},
		{-50, 50},
	}

	// Swept segment from (-100, 0) to (0, 0) entering through left wall at x = -50
	p1 := [2]float32{-100, 0}
	p2 := [2]float32{0, 0}

	hit, contact, normal, tHit := SegmentIntersectsPolygon(p1, p2, square)
	if !hit {
		t.Fatalf("expected swept segment to hit square")
	}
	if math.Abs(float64(contact[0]-(-50.0))) > 1e-3 || math.Abs(float64(contact[1])) > 1e-3 {
		t.Errorf("expected contact at (-50, 0), got (%f, %f)", contact[0], contact[1])
	}
	if math.Abs(float64(tHit-0.5)) > 1e-3 {
		t.Errorf("expected tHit=0.5, got %f", tHit)
	}
	// Normal should point outward along -X
	if normal[0] > -0.9 {
		t.Errorf("expected outward normal pointing towards ray origin (-1, 0), got (%f, %f)", normal[0], normal[1])
	}

	// Miss entirely
	pMiss1 := [2]float32{-100, -100}
	pMiss2 := [2]float32{-60, -100}
	hitMiss, _, _, _ := SegmentIntersectsPolygon(pMiss1, pMiss2, square)
	if hitMiss {
		t.Errorf("expected segment to miss square entirely")
	}
}

func TestPolygon_ExpandPolygon(t *testing.T) {
	// A CCW 100x100 square centered at (0, 0)
	square := [][2]float32{
		{-50, -50},
		{50, -50},
		{50, 50},
		{-50, 50},
	}

	offset := float32(10.0)
	expanded := ExpandPolygon(square, offset)
	if len(expanded) != len(square) {
		t.Fatalf("expected expanded polygon to have same vertex count")
	}

	// All corners should expand outward
	for _, pt := range expanded {
		if math.Abs(float64(pt[0])) <= 50.0 || math.Abs(float64(pt[1])) <= 50.0 {
			t.Errorf("expected vertex to expand outside original square: (%f, %f)", pt[0], pt[1])
		}
	}

	// Signed area should increase
	areaOrig := PolygonSignedArea(square)
	areaExpanded := PolygonSignedArea(expanded)
	if areaExpanded <= areaOrig {
		t.Errorf("expected expanded area %f > original area %f", areaExpanded, areaOrig)
	}
}
