package config

import (
	"math"
	"math/rand/v2"
)

var pirateLoreNames = []string{
	"Port Royal",
	"Tortuga",
	"Nassau",
	"Dead Man's Cay",
	"Shipwreck Cove",
	"Smuggler's Bay",
	"Kraken's Reach",
	"Isla de Muerta",
	"Cutlass Cay",
	"Blackbeard's Atoll",
	"Siren's Cove",
	"Marauder's Rock",
	"Gallows Point",
	"Fortune Island",
	"Corsair's Haven",
	"Pelican Island",
	"Devil's Anvil",
	"Shark Tooth Reef",
	"Castaway Cay",
	"Skeleton Bay",
}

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

// Generate procedurally creates a valid Session configuration from a random seed using Voronoi sectoring.
func Generate(seed int64) *Session {
	rng := rand.New(rand.NewPCG(uint64(seed), uint64(seed>>32)^0xDEADBEEF))

	worldSize := float32(8000)
	spawnMargin := float32(600) // keep terrain comfortably away from the world edge (frame is [0, worldSize])

	commodities := []Commodity{
		{Id: 0, Name: "Molasses", DefaultPrice: 40},
		{Id: 1, Name: "Rum", DefaultPrice: 120},
		{Id: 2, Name: "Tobacco", DefaultPrice: 70},
	}

	islands, sandbars := GenerateVoronoiSectors(rng, worldSize, spawnMargin)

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
