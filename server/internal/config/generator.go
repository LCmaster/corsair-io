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

// Generate procedurally creates a valid Session configuration from a random seed.
func Generate(seed int64) *Session {
	rng := rand.New(rand.NewPCG(uint64(seed), uint64(seed>>32)^0xDEADBEEF))

	worldSize := float32(8000)
	halfWorld := worldSize / 2
	spawnMargin := float32(600) // keep terrain comfortably away from the world edge (frame is [0, worldSize])

	commodities := []Commodity{
		{Id: 0, Name: "Molasses", DefaultPrice: 40},
		{Id: 1, Name: "Rum", DefaultPrice: 120},
		{Id: 2, Name: "Tobacco", DefaultPrice: 70},
	}

	islandCount := 6 + rng.IntN(3) // 6 to 8 islands
	var islands []Island

	for i := 0; i < islandCount; i++ {
		name := pirateLoreNames[i%len(pirateLoreNames)]
		radius := float32(180 + rng.IntN(100))
		dockRadius := radius + float32(150+rng.IntN(100))

		// Rejection sampling for placement
		var x, z float32
		placed := false
		for attempts := 0; attempts < 500; attempts++ {
			candX := spawnMargin + float32(rng.Float64())*(worldSize-2*spawnMargin)
			candZ := spawnMargin + float32(rng.Float64())*(worldSize-2*spawnMargin)

			// Round to clean multiples of 10
			candX = float32(math.Round(float64(candX)/10.0) * 10.0)
			candZ = float32(math.Round(float64(candZ)/10.0) * 10.0)

			// Keep the player spawn zone clear of island docking areas
			overlap := hitsSpawnZone(candX, candZ, dockRadius)
			for _, other := range islands {
				dx := float64(candX - other.X)
				dz := float64(candZ - other.Z)
				dist := float32(math.Sqrt(dx*dx + dz*dz))
				if dist < dockRadius+other.DockRadius+500 { // spacious open-water trade corridor
					overlap = true
					break
				}
			}

			if !overlap {
				x = candX
				z = candZ
				placed = true
				break
			}
		}

		if !placed {
			// Fallback placement in grid circle if rejection limit hit
			angle := float64(i) * 2 * math.Pi / float64(islandCount)
			x = halfWorld + float32(math.Cos(angle)*float64(halfWorld*0.6))
			z = halfWorld + float32(math.Sin(angle)*float64(halfWorld*0.6))
		}

		// Pricing with variance per island
		prices := make(map[uint8]uint16)
		prices[0] = uint16(30 + rng.IntN(25)) // Molasses 30-54
		prices[1] = uint16(90 + rng.IntN(50)) // Rum 90-139
		prices[2] = uint16(55 + rng.IntN(30)) // Tobacco 55-84

		islands = append(islands, Island{
			Id:         uint8(i + 1),
			Name:       name,
			X:          x,
			Z:          z,
			Radius:     radius,
			DockRadius: dockRadius,
			Catalog:    []uint8{0, 1, 2},
			Prices:     prices,
		})
	}

	// Place 3-5 shallow sandbars
	sandbarCount := 3 + rng.IntN(3)
	var sandbars []Sandbar
	for i := 0; i < sandbarCount; i++ {
		radius := float32(120 + rng.IntN(80))
		var x, z float32
		for attempts := 0; attempts < 100; attempts++ {
			candX := spawnMargin + float32(rng.Float64())*(worldSize-2*spawnMargin)
			candZ := spawnMargin + float32(rng.Float64())*(worldSize-2*spawnMargin)
			candX = float32(math.Round(float64(candX)/10.0) * 10.0)
			candZ = float32(math.Round(float64(candZ)/10.0) * 10.0)
			x = candX
			z = candZ
			if !hitsSpawnZone(candX, candZ, radius) {
				break
			}
		}

		sandbars = append(sandbars, Sandbar{
			Id:     uint8(i + 1),
			X:      x,
			Z:      z,
			Radius: radius,
		})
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
