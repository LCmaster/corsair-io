package sim

import (
	"math"
	"math/rand"
	"sync"

	"github.com/LCmaster/corsair-io/server/internal/config"
)

// CrateDefaultLifetimeSec is the standard 180-second lifespan of floating loot.
const CrateDefaultLifetimeSec float32 = 180.0

// TargetAmbientCrates is the steady-state number of ambient flotsam crates maintained map-wide.
const TargetAmbientCrates = 250

// DefaultGoldenCrateIntervalSec is the default cooldown between golden treasure spawns (15 minutes).
const DefaultGoldenCrateIntervalSec float32 = 900.0

// Crate ocean drift velocities (heading approx 28 degrees, ~0.3 m/s matching primary Gerstner swell).
const (
	CrateDriftVx float32 = 0.26
	CrateDriftVz float32 = 0.14
)

// CrateSpawner coordinates map-wide flotsam replenishment and golden treasure events.
type CrateSpawner struct {
	mu                  sync.Mutex
	targetCount         int
	goldenIntervalSec   float32
	goldenTimerSec      float32
	activeGoldenCrateID uint32
	randSource          *rand.Rand
	onGoldenSpawn       func(crate *CrateEntity)
	onGoldenCollect     func(crate *CrateEntity, ship *ShipEntity)
}

// NewCrateSpawner constructs a spawner. If goldenIntervalSec <= 0, DefaultGoldenCrateIntervalSec is used.
func NewCrateSpawner(targetCount int, goldenIntervalSec float32) *CrateSpawner {
	if targetCount <= 0 {
		targetCount = TargetAmbientCrates
	}
	if goldenIntervalSec <= 0 {
		goldenIntervalSec = DefaultGoldenCrateIntervalSec
	}
	return &CrateSpawner{
		targetCount:       targetCount,
		goldenIntervalSec: goldenIntervalSec,
		goldenTimerSec:    0,
		randSource:        rand.New(rand.NewSource(1337)),
	}
}

// SetCallbacks registers event hooks for golden crate announcements.
func (cs *CrateSpawner) SetCallbacks(
	onSpawn func(crate *CrateEntity),
	onCollect func(crate *CrateEntity, ship *ShipEntity),
) {
	cs.mu.Lock()
	defer cs.mu.Unlock()
	cs.onGoldenSpawn = onSpawn
	cs.onGoldenCollect = onCollect
}

// ActiveGoldenCrateID returns the ID of the current active golden crate, or 0.
func (cs *CrateSpawner) ActiveGoldenCrateID() uint32 {
	cs.mu.Lock()
	defer cs.mu.Unlock()
	return cs.activeGoldenCrateID
}

// SetTimer sets the elapsed timer for golden crate spawning.
func (cs *CrateSpawner) SetTimer(sec float32) {
	cs.mu.Lock()
	defer cs.mu.Unlock()
	cs.goldenTimerSec = sec
}

// TriggerGoldenCollect is invoked when a golden crate is collected by a ship.
func (cs *CrateSpawner) TriggerGoldenCollect(crate *CrateEntity, ship *ShipEntity) {
	cs.mu.Lock()
	defer cs.mu.Unlock()
	if crate.ID() == cs.activeGoldenCrateID {
		cs.activeGoldenCrateID = 0
		cs.goldenTimerSec = 0
		if cs.onGoldenCollect != nil {
			cs.onGoldenCollect(crate, ship)
		}
	}
}

// StepCrates updates crate decay timers, ocean drift kinematics, and island/world bounds collisions.
func StepCrates(world *World, dt float32) {
	worldSize := world.Size()
	islands := world.Islands()

	for _, c := range world.Crates() {
		// Golden crates do not decay by timer
		if !c.IsGolden() {
			newLifetime := c.LifetimeSec() - dt
			if newLifetime <= 0 {
				world.RemoveEntity(c.ID())
				continue
			}
			c.SetLifetime(newLifetime)
		}

		// Ocean swell drift kinematics
		cx := c.X() + CrateDriftVx*dt
		cz := c.Z() + CrateDriftVz*dt

		// Soft repulsion from island shorelines so crates don't wash ashore
		for _, isle := range islands {
			dx := cx - isle.X
			dz := cz - isle.Z
			distSq := dx*dx + dz*dz
			minDist := isle.Radius + 30.0
			if distSq < minDist*minDist && distSq > 0.001 {
				dist := float32(math.Sqrt(float64(distSq)))
				nx := dx / dist
				nz := dz / dist
				cx = isle.X + nx*minDist
				cz = isle.Z + nz*minDist
			}
		}

		// Boundary clamp
		if cx < 20.0 {
			cx = 20.0
		} else if cx > worldSize-20.0 {
			cx = worldSize - 20.0
		}
		if cz < 20.0 {
			cz = 20.0
		} else if cz > worldSize-20.0 {
			cz = worldSize - 20.0
		}

		c.SetPos(cx, cz)
	}
}

// Step advances the spawner, replenishing flotsam and managing golden crate events.
func (cs *CrateSpawner) Step(world *World, dt float32) {
	cs.mu.Lock()
	defer cs.mu.Unlock()

	worldSize := world.Size()
	crates := world.Crates()

	// Check if active golden crate is still alive
	goldenAlive := false
	if cs.activeGoldenCrateID != 0 {
		if e, ok := world.GetEntity(cs.activeGoldenCrateID); ok && e.Type() == EntityCrate {
			goldenAlive = true
		} else {
			cs.activeGoldenCrateID = 0
			cs.goldenTimerSec = 0 // Reset cooldown timer for next event upon collection/despawn
		}
	}

	// Advance golden crate timer if none currently in the world
	if !goldenAlive {
		cs.goldenTimerSec += dt
		if cs.goldenTimerSec >= cs.goldenIntervalSec {
			cs.spawnGoldenCrate(world, worldSize)
		}
	}

	// Count ambient crates
	ambientCount := 0
	for _, c := range crates {
		if !c.IsGolden() {
			ambientCount++
		}
	}

	// Replenish ambient crates up to targetCount (batch limit of 15 per tick for smoothness)
	needed := cs.targetCount - ambientCount
	if needed > 15 {
		needed = 15
	}
	islands := world.Islands()
	for i := 0; i < needed; i++ {
		cs.spawnRandomAmbientCrate(world, worldSize, islands)
	}
}

func (cs *CrateSpawner) spawnGoldenCrate(world *World, worldSize float32) {
	islands := world.Islands()
	var x, z float32
	valid := false

	// Try up to 20 candidate positions in deep water
	for attempt := 0; attempt < 20; attempt++ {
		x = 400.0 + cs.randSource.Float32()*(worldSize-800.0)
		z = 400.0 + cs.randSource.Float32()*(worldSize-800.0)

		tooClose := false
		for _, isle := range islands {
			dx := x - isle.X
			dz := z - isle.Z
			if dx*dx+dz*dz < (isle.DockRadius+250.0)*(isle.DockRadius+250.0) {
				tooClose = true
				break
			}
		}
		if !tooClose {
			valid = true
			break
		}
	}

	if !valid {
		x = worldSize * 0.5
		z = worldSize * 0.5
	}

	// Value between 5,000 and 10,000 gold
	gold := uint32(5000 + cs.randSource.Intn(5001))
	crate := NewGoldenCrateEntity(world.AllocID(), x, z, gold)
	world.AddEntity(crate)
	cs.activeGoldenCrateID = crate.ID()
	cs.goldenTimerSec = 0

	if cs.onGoldenSpawn != nil {
		cs.onGoldenSpawn(crate)
	}
}

func (cs *CrateSpawner) spawnRandomAmbientCrate(world *World, worldSize float32, islands []config.Island) {
	var x, z float32
	valid := false

	for attempt := 0; attempt < 15; attempt++ {
		x = 200.0 + cs.randSource.Float32()*(worldSize-400.0)
		z = 200.0 + cs.randSource.Float32()*(worldSize-400.0)

		tooClose := false
		for _, isle := range islands {
			dx := x - isle.X
			dz := z - isle.Z
			if dx*dx+dz*dz < (isle.Radius+80.0)*(isle.Radius+80.0) {
				tooClose = true
				break
			}
		}
		if !tooClose {
			valid = true
			break
		}
	}

	if !valid {
		return
	}

	// 10 to 60 gold, 2 to 12 wood
	gold := uint32(10 + cs.randSource.Intn(51))
	wood := uint16(2 + cs.randSource.Intn(11))

	crate := NewCrateEntity(world.AllocID(), x, z, gold, wood)
	world.AddEntity(crate)
}

// SpawnCrate places a new floating loot crate in the world (e.g. from combat).
func SpawnCrate(world *World, x, z float32, gold uint32, wood uint16) *CrateEntity {
	crate := NewCrateEntity(world.AllocID(), x, z, gold, wood)
	world.AddEntity(crate)
	return crate
}

// SpawnGoldenCrate places a golden treasure crate directly into the world.
func SpawnGoldenCrate(world *World, x, z float32, gold uint32) *CrateEntity {
	crate := NewGoldenCrateEntity(world.AllocID(), x, z, gold)
	world.AddEntity(crate)
	return crate
}
