package config

import (
	"math"
	"math/rand/v2"
)

// Players spawn at x in [400,1600), z in [400,1480) (see sim.SessionManager).
// Generated terrain keeps clear of this rectangle, expanded by a safety margin.
const (
	spawnZoneMinX = 300.0
	spawnZoneMaxX = 1700.0
	spawnZoneMinZ = 300.0
	spawnZoneMaxZ = 1600.0
)

// hitsSpawnZone reports whether a circle intersects the player spawn zone.
func hitsSpawnZone(x, z, r float32) bool {
	cx, cz := float64(x), float64(z)
	nx := math.Max(spawnZoneMinX, math.Min(cx, spawnZoneMaxX))
	nz := math.Max(spawnZoneMinZ, math.Min(cz, spawnZoneMaxZ))
	return (cx-nx)*(cx-nx)+(cz-nz)*(cz-nz) < float64(r)*float64(r)
}

// Overrides specifies runtime CLI/environment overrides.
type Overrides struct {
	BankCap             uint32
	ShipwreckMinMinutes int
	ShipwreckMaxMinutes int
}

// ApplyOverrides modifies a Session with non-zero override fields and re-validates.
func ApplyOverrides(s *Session, o Overrides) ValidationResult {
	if o.BankCap > 0 {
		s.BankCap = o.BankCap
	}
	if o.ShipwreckMinMinutes > 0 {
		s.ShipwreckMinMinutes = o.ShipwreckMinMinutes
	}
	if o.ShipwreckMaxMinutes > 0 {
		s.ShipwreckMaxMinutes = o.ShipwreckMaxMinutes
	}
	return Validate(s)
}

// GenerateWithOptions procedurally creates a Session with a configurable target island count (e.g. 7, 8, 9).
func GenerateWithOptions(seed int64, targetIslandCount int) *Session {
	rng := rand.New(rand.NewPCG(uint64(seed), uint64(seed>>32)^0xDEADBEEF))

	worldSize := float32(8000)
	spawnMargin := float32(600) // keep terrain comfortably away from the world edge (frame is [0, worldSize])

	commodities := GetCommodities()

	islands, sandbars := GeneratePoissonArchipelago(rng, worldSize, spawnMargin, targetIslandCount)
	navGraph := BuildNavGraph(islands)
	islands = AssignArchetypesAndCatalogs(rng, islands, navGraph)

	// Synthesize organic heightmap, coastline, and territory boundary polygons for each island
	for i := range islands {
		isle := &islands[i]
		profile := GenerateSpineProfile(isle.Id, isle.Radius, rng)
		extent := isle.Radius * 1.55
		noiseSeed := uint32(seed + int64(isle.Id)*73856093)
		sampler := func(lx, lz float32) float32 {
			return SampleContinuousElevation(profile, noiseSeed, lx, lz)
		}
		isle.Coastline = ExtractCoastlinePolygonFromSampler(sampler, extent, 32)
		bufferDist := isle.DockRadius - isle.Radius
		if bufferDist < 150.0 {
			bufferDist = 180.0
		}
		isle.Boundary = GenerateTerritoryBoundary(isle.Coastline, bufferDist)
	}

	session := &Session{
		WorldSize:           worldSize,
		BankCap:             10000,
		ShipwreckMinMinutes: 15,
		ShipwreckMaxMinutes: 25,
		Commodities:         commodities,
		Islands:             islands,
		Sandbars:            sandbars,
	}

	Validate(session)
	return session
}

// Generate procedurally creates a valid Session configuration from a random seed using Poisson-disc sampling with 8 default islands.
func Generate(seed int64) *Session {
	return GenerateWithOptions(seed, 8)
}
